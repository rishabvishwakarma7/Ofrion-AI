import type { Express } from 'express';
import { generateEcdsaP256KeyPair } from '../../lib/cryptoTrust.ts';
import { sanitizeHrFeedbackForCandidate } from '../../lib/hrFeedback.ts';
import { sanitizeApplicationForCandidate } from '../../lib/jobManager.ts';
import { sanitizeProcessFeedbackForHr } from '../../lib/hrFeedback.ts';
import type { SlidingWindowRateLimiter } from '../../lib/rateLimiter';
import {
  applyRateLimit,
  type AuthedRequest,
  buildAllPublicJobs,
  buildRecruitmentTrends,
  buildTransparencyMetrics,
  ensureCandidateProfileForUser,
  hashPassword,
  hydrateHrApplication,
  requireAuth,
  sanitizePresentationForVerifier,
  signSessionToken,
  summarizeSnapshot,
  verifyLedgerChain,
  verifyPassword,
} from '../context.ts';
import { getDb, getVault, persistAll } from '../store.ts';
import type {
  HrEvaluationFeedback,
  PortalRole,
  UserAccount,
} from '../../types/offertrust';

export function registerAuthAndWorkspaceRoutes(
  app: Express,
  deps: {
    authLimiter: SlidingWindowRateLimiter;
    sensitiveActionLimiter: SlidingWindowRateLimiter;
  }
): void {
  const { authLimiter, sensitiveActionLimiter } = deps;

  app.get('/api/bootstrap', (_req, res) => {
    const db = getDb();
    res.json({
      personas: db.users.map((u) => ({
        id: u.id,
        name: u.name,
        email: u.email,
        title: u.title,
        avatarUrl: u.avatarUrl,
        roles: u.roles,
        primaryRole: u.primaryRole,
        organizationId: u.organizationId,
        isAuthorizedIssuer: u.isAuthorizedIssuer,
      })),
      verifiedOrganizations: db.organizations
        .filter((o) => o.status === 'verified')
        .map((o) => ({
          id: o.id,
          name: o.name,
          domain: o.domain,
          city: o.city,
          status: o.status,
        })),
      publishedJobs: buildAllPublicJobs(db).filter((j) => j.status === 'published'),
      publicKeysCount: db.publicSigningKeys.filter((k) => k.status === 'active').length,
      stats: {
        verifiedOffersCount: db.offers.filter(
          (o) => o.integrityStatus === 'Issuer-confirmed' || o.integrityStatus === 'Record-matched'
        ).length,
        verifiedOrgsCount: db.organizations.filter((o) => o.status === 'verified').length,
        proofsVerifiedCount: db.proofPresentations.filter((p) => p.verificationResult?.valid).length,
        ledgerBlocksCount: db.ledgerBlocks?.length ?? 0,
        ledgerValid: verifyLedgerChain(db.ledgerBlocks || []).valid,
      },
      recruitmentTrends: buildRecruitmentTrends(db),
    });
  });

  app.get(
    '/api/public/verify/:offerCode',
    applyRateLimit(sensitiveActionLimiter, 'pub_verify'),
    (req, res) => {
      const code = String(req.params.offerCode || '').trim().toUpperCase();
      if (!code) {
        res.status(400).json({ error: 'Offer code is required.' });
        return;
      }
      const db = getDb();
      const offer = db.offers.find((o) => o.offerCode.toUpperCase() === code);
      if (!offer) {
        res.status(404).json({
          found: false,
          offerCode: code,
          message: 'No authoritative offer record found for this identifier.',
        });
        return;
      }
      const key = db.publicSigningKeys.find((k) => k.keyId === offer.keyId);
      res.json({
        found: true,
        offerCode: offer.offerCode,
        issuerOrganization: offer.organizationName,
        jobTitle: offer.jobTitle,
        issueDate: offer.issueDate,
        validUntil: offer.validUntil,
        integrityStatus: offer.integrityStatus,
        lifecycleStatus: offer.lifecycleStatus,
        currentVersion: offer.currentVersion,
        keyId: offer.keyId,
        keyStatus: key?.status ?? 'unknown',
        documentSha256Prefix: offer.documentHashSha256.slice(0, 16) + '…',
        privacyNotice:
          'Candidate identity, exact compensation, and full document remain protected. Request an OfferProof presentation from the candidate for selective claim verification.',
      });
    }
  );

  // Demo Persona Switcher — non-production convenience only; never authenticates real access control
  app.post('/api/auth/session', applyRateLimit(authLimiter, 'auth'), (req, res) => {
    const { userId, role } = req.body as { userId?: string; role?: PortalRole };
    const db = getDb();
    const user = db.users.find((u) => u.id === userId);
    if (!user) {
      res.status(404).json({ error: 'User account not found.' });
      return;
    }
    const targetRole = role && user.roles.includes(role) ? role : user.primaryRole;
    const token = signSessionToken({
      userId: user.id,
      activeRole: targetRole,
      isDemoSession: true,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.json({ token, user, activeRole: targetRole, isDemoSession: true });
  });

  app.post('/api/auth/login', applyRateLimit(authLimiter, 'auth'), (req, res) => {
    const { email, password } = req.body as { email?: string; password?: string };
    const cleanEmail = String(email || '').trim().toLowerCase();
    const rawPassword = String(password || '');
    if (!cleanEmail.includes('@') || !rawPassword) {
      res.status(400).json({ error: 'Valid email address and password are required.' });
      return;
    }

    const db = getDb();
    const vault = getVault();
    const user = db.users.find((u) => u.email.toLowerCase() === cleanEmail);
    if (!user) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }
    const storedHash = vault.userPasswords?.[user.id];
    if (!storedHash) {
      res.status(401).json({
        error:
          'This seeded preview account does not use a password. Use Quick Demo Access below or create a new account.',
      });
      return;
    }
    if (!verifyPassword(rawPassword, storedHash)) {
      res.status(401).json({ error: 'Invalid email or password.' });
      return;
    }

    const token = signSessionToken({
      userId: user.id,
      activeRole: user.primaryRole,
      isDemoSession: false,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.json({ token, user, activeRole: user.primaryRole, isDemoSession: false });
  });

  app.post('/api/auth/register-candidate', applyRateLimit(authLimiter, 'auth'), (req, res) => {
    const { name, email, headline, password, location } = req.body as {
      name?: string;
      email?: string;
      headline?: string;
      password?: string;
      location?: string;
    };
    if (!name?.trim() || !email?.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email address are required.' });
      return;
    }
    if (typeof password === 'string' && password.length > 0 && password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters long.' });
      return;
    }
    const db = getDb();
    const vault = getVault();
    const existing = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (existing) {
      res.status(409).json({ error: 'An account with this email already exists.' });
      return;
    }
    const holderKeys = generateEcdsaP256KeyPair();
    const cleanHeadline = headline?.trim() || 'Software Engineer';
    const cleanLocation = location?.trim() || 'Bengaluru, India';
    const newUser: UserAccount = {
      id: `user-${Date.now()}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      title: cleanHeadline,
      avatarUrl: '/src/assets/images/avatar_candidate_aarav_1795928870988.jpg',
      roles: ['candidate'],
      primaryRole: 'candidate',
      holderPublicKeyPem: holderKeys.publicKeyPem,
      preferredTimeZone: 'Asia/Kolkata',
    };
    db.users.push(newUser);
    vault.holderPrivateKeys[newUser.id] = holderKeys.privateKeyPem;
    if (password && password.length >= 6) {
      if (!vault.userPasswords) vault.userPasswords = {};
      vault.userPasswords[newUser.id] = hashPassword(password);
    }
    db.resumes.push({
      id: `res-${Date.now()}`,
      candidateId: newUser.id,
      label: 'Primary Resume v1',
      templateId: 'modern-minimal',
      targetRole: cleanHeadline,
      updatedAt: new Date().toISOString(),
      data: {
        fullName: newUser.name,
        email: newUser.email,
        phone: '',
        location: cleanLocation,
        headline: cleanHeadline,
        summary: 'Detail-oriented engineer building reliable web and backend systems.',
        skills: ['TypeScript', 'React', 'Node.js'],
        experience: [],
        internships: [],
        education: [],
        projects: [],
        certifications: [],
        achievements: [],
      },
    });
    if (!Array.isArray(db.candidateProfiles)) db.candidateProfiles = [];
    db.candidateProfiles.push({
      userId: newUser.id,
      fullName: newUser.name,
      email: newUser.email,
      phone: '',
      location: cleanLocation,
      headline: cleanHeadline,
      bio: '',
      currentRole: '',
      currentCompany: '',
      totalExperienceYears: 0,
      noticePeriod: '30 Days',
      currentCtcLabel: '',
      expectedCtcLabel: '',
      workAuthorization: 'India Citizen',
      preferredLocations: [cleanLocation],
      preferredWorkplaceTypes: ['Hybrid', 'Remote'],
      preferredEmploymentTypes: ['Full-time'],
      skills: ['TypeScript', 'React', 'Node.js'],
      educationSummary: '',
      highestDegree: '',
      graduationYear: '',
      certifications: [],
      languages: ['English'],
      portfolioUrl: '',
      linkedinUrl: '',
      githubUrl: '',
      openToWork: true,
      visibleToVerifiedHr: true,
      updatedAt: new Date().toISOString(),
    });
    persistAll();
    const token = signSessionToken({
      userId: newUser.id,
      activeRole: 'candidate',
      isDemoSession: false,
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.status(201).json({ token, user: newUser, activeRole: 'candidate', isDemoSession: false });
  });

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;

    if (role === 'candidate') {
      const resumes = db.resumes.filter((r) => r.candidateId === user.id);
      const atsReports = db.atsReports.filter((a) => a.candidateId === user.id);
      const interviewSessions = db.interviewSessions.filter((s) => s.candidateId === user.id);
      const applications = db.applications
        .filter((a) => a.candidateId === user.id)
        .map(sanitizeApplicationForCandidate);
      const savedJobs = (db.savedJobs || []).filter((s) => s.candidateId === user.id);
      const savedJobIds = new Set(savedJobs.map((s) => s.jobId));
      const allPublic = buildAllPublicJobs(db);
      const publicJobs = allPublic.filter(
        (j) => j.status === 'published' || savedJobIds.has(j.id)
      );
      const applicationEvents = (db.applicationEvents || []).filter(
        (e) => e.candidateId === user.id
      );
      const interviewInvites = (db.interviewInvites || []).filter(
        (i) => i.candidateId === user.id
      );
      const candidateAppIds = new Set(applications.map((a) => a.id));
      const applicationMessages = (db.applicationMessages || []).filter((m) =>
        candidateAppIds.has(m.applicationId)
      );
      const notifications = (db.notifications || []).filter((n) => n.recipientId === user.id);
      const resumeSnapshots = (db.resumeSnapshots || [])
        .filter((s) => s.candidateId === user.id)
        .map(summarizeSnapshot);
      const offers = db.offers.filter((o) => o.candidateId === user.id);
      const credentials = db.credentials.filter((c) => c.holderUserId === user.id);
      const proofRequests = db.proofRequests.filter((p) => p.candidateId === user.id);
      const proofPresentations = db.proofPresentations.filter(
        (p) => p.holderUserId === user.id
      );
      const integrityCases = db.integrityCases.filter(
        (c) => c.submittedByUserId === user.id
      );

      const candidateProfile = ensureCandidateProfileForUser(db, user);
      const hrFeedbacks = (db.hrFeedbacks || [])
        .filter((fb) => fb.candidateId === user.id)
        .map(sanitizeHrFeedbackForCandidate)
        .filter((fb): fb is HrEvaluationFeedback => fb !== null);
      const candidateProcessFeedbacks = (db.candidateProcessFeedbacks || []).filter(
        (fb) => fb.candidateId === user.id
      );

      res.json({
        role,
        user,
        isDemoSession: Boolean(req.isDemoSession),
        candidateProfile,
        resumes,
        resumeSnapshots,
        atsReports,
        interviewSessions,
        jobs: publicJobs,
        applications,
        applicationEvents,
        savedJobs,
        interviewInvites,
        applicationMessages,
        notifications,
        hrFeedbacks,
        candidateProcessFeedbacks,
        offers,
        credentials,
        proofRequests,
        proofPresentations,
        integrityCases,
        verifiedOrganizations: db.organizations.filter((o) => o.status === 'verified'),
        fraudReports: db.fraudReports.filter((f) => f.reporterId === user.id),
        blacklistRecords: db.blacklistRecords,
        ledgerBlocks: (db.ledgerBlocks || []).slice(-12).reverse(),
        ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
        recruitmentTrends: buildRecruitmentTrends(db),
        transparencyMetrics: buildTransparencyMetrics(db),
        auditEvents: db.auditEvents.slice(0, 25),
      });
      return;
    }

    if (role === 'hr') {
      const orgId = user.organizationId;
      const org = db.organizations.find((o) => o.id === orgId);
      const jobs = db.jobs.filter((j) => j.organizationId === orgId);
      const privateByAppId = new Map(
        (db.applicationPrivate || []).map((p) => [p.applicationId, p])
      );
      const applications = db.applications
        .filter((a) => a.organizationId === orgId)
        .map((a) => hydrateHrApplication(db, a, privateByAppId));
      const applicationEvents = (db.applicationEvents || []).filter(
        (e) => e.organizationId === orgId
      );
      const applicationPrivate = (db.applicationPrivate || []).filter(
        (p) => p.organizationId === orgId
      );
      const interviewInvites = (db.interviewInvites || []).filter(
        (i) => i.organizationId === orgId
      );
      const orgAppIds = new Set(applications.map((a) => a.id));
      const appliedCandidateIds = new Set(applications.map((a) => a.candidateId));
      const profileByUserId = new Map(
        (db.candidateProfiles || []).map((p) => [p.userId, p])
      );
      const applicationMessages = (db.applicationMessages || []).filter((m) =>
        orgAppIds.has(m.applicationId)
      );
      const notifications = (db.notifications || []).filter((n) => n.recipientId === user.id);
      const resumeSnapshots = (db.resumeSnapshots || [])
        .filter((s) => orgAppIds.has(s.applicationId))
        .map(summarizeSnapshot);
      const offers = db.offers.filter((o) => o.organizationId === orgId);
      const integrityCases = db.integrityCases.filter(
        (c) => c.submittedByUserId === user.id || c.organizationId === orgId
      );
      const proofRequests = db.proofRequests.filter((p) => p.verifierOrgId === orgId);
      const incomingPresentations = db.proofPresentations
        .filter((p) => p.verifierOrgId === orgId)
        .map(sanitizePresentationForVerifier);

      const candidateDirectory = db.users
        .filter((u) => u.roles.includes('candidate'))
        .map((u) => {
          const prof = profileByUserId.get(u.id) || ensureCandidateProfileForUser(db, u);
          const appliedToOrg = appliedCandidateIds.has(u.id);
          if (!appliedToOrg && (!prof.visibleToVerifiedHr || org?.status !== 'verified')) {
            return null;
          }
          return {
            id: u.id,
            name: prof.fullName || u.name,
            email: prof.email || u.email,
            title: prof.headline || u.title,
            location: prof.location,
            totalExperienceYears: prof.totalExperienceYears,
            noticePeriod: prof.noticePeriod,
            skills: prof.skills,
            openToWork: prof.openToWork,
            appliedToOrg,
          };
        })
        .filter(Boolean);

      const orgJobIds = new Set(jobs.map((j) => j.id));
      const interviewSessions = db.interviewSessions.filter(
        (s) => (s.jobId ? orgJobIds.has(s.jobId) : false) || s.mode === 'hr_evaluated'
      );
      const hrFeedbacks = (db.hrFeedbacks || []).filter((fb) => fb.organizationId === orgId);
      const candidateProcessFeedbacks = (db.candidateProcessFeedbacks || [])
        .filter((fb) => fb.organizationId === orgId)
        .map(sanitizeProcessFeedbackForHr);

      res.json({
        role,
        user,
        isDemoSession: Boolean(req.isDemoSession),
        organization: org,
        jobs,
        applications,
        applicationEvents,
        applicationPrivate,
        interviewInvites,
        applicationMessages,
        notifications,
        hrFeedbacks,
        candidateProcessFeedbacks,
        resumeSnapshots,
        offers,
        integrityCases,
        proofRequests,
        incomingPresentations,
        candidateDirectory,
        interviewSessions,
        authorizations: db.issuerAuthorizations.filter((a) => a.organizationId === orgId),
        fraudReports: db.fraudReports.filter(
          (f) => f.reporterId === user.id || f.targetId === orgId
        ),
        blacklistRecords: db.blacklistRecords,
        recruitmentTrends: buildRecruitmentTrends(db),
        transparencyMetrics: buildTransparencyMetrics(db),
        auditEvents: db.auditEvents.slice(0, 25),
        ledgerBlocks: (db.ledgerBlocks || []).slice(-12).reverse(),
        ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
      });
      return;
    }

    if (role === 'company_admin') {
      const orgId = user.organizationId;
      const org = db.organizations.find((o) => o.id === orgId);
      const members = db.users
        .filter((u) => u.organizationId === orgId)
        .map((u) => ({
          id: u.id,
          name: u.name,
          email: u.email,
          title: u.title,
          roles: u.roles,
          isAuthorizedIssuer: u.isAuthorizedIssuer,
        }));
      const orgOffers = db.offers.filter((o) => o.organizationId === orgId);
      const orgOfferCodes = new Set(orgOffers.map((o) => o.offerCode));
      res.json({
        role,
        user,
        isDemoSession: Boolean(req.isDemoSession),
        organization: org,
        members,
        issuerAuthorizations: db.issuerAuthorizations.filter((a) => a.organizationId === orgId),
        publicSigningKeys: db.publicSigningKeys.filter((k) => k.organizationId === orgId),
        offers: orgOffers,
        integrityCases: db.integrityCases.filter(
          (c) => c.organizationId === orgId || c.submittedByUserId === user.id
        ),
        incomingPresentations: db.proofPresentations
          .filter((p) => p.verifierOrgId === orgId || orgOfferCodes.has(p.offerCode))
          .map(sanitizePresentationForVerifier),
        fraudReports: db.fraudReports.filter(
          (f) => f.reporterId === user.id || f.targetId === orgId
        ),
        blacklistRecords: db.blacklistRecords,
        verificationEventsCount: db.proofPresentations.filter(
          (p) => p.verificationResult?.valid && orgOfferCodes.has(p.offerCode)
        ).length,
        recruitmentTrends: buildRecruitmentTrends(db),
        transparencyMetrics: buildTransparencyMetrics(db),
        auditEvents: db.auditEvents.slice(0, 25),
        ledgerBlocks: (db.ledgerBlocks || []).slice(-12).reverse(),
        ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
      });
      return;
    }

    // platform_admin
    res.json({
      role,
      user,
      isDemoSession: Boolean(req.isDemoSession),
      organizations: db.organizations,
      issuerAuthorizations: db.issuerAuthorizations,
      publicSigningKeys: db.publicSigningKeys,
      fraudReports: db.fraudReports,
      blacklistRecords: db.blacklistRecords,
      auditEvents: db.auditEvents.slice(0, 60),
      integrityCases: db.integrityCases,
      incomingPresentations: db.proofPresentations.map(sanitizePresentationForVerifier),
      ledgerBlocks: (db.ledgerBlocks || []).slice(-20).reverse(),
      ledgerVerification: verifyLedgerChain(db.ledgerBlocks || []),
      recruitmentTrends: buildRecruitmentTrends(db),
      transparencyMetrics: buildTransparencyMetrics(db),
    });
  });
}
