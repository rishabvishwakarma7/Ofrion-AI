import 'dotenv/config';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { createServer as createViteServer } from 'vite';
import { runDeterministicAtsAnalysis } from './src/lib/atsEngine';
import {
  appendLedgerBlock,
  createHolderBoundPresentation,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  sha256Hex,
  signCanonicalPayload,
  verifyLedgerChain,
  verifyOfferPresentation,
} from './src/lib/cryptoTrust';
import {
  parseStructuredOfferText,
  runOfferIntegrityComparison,
} from './src/lib/offerIntegrity';
import {
  enhanceResumeBulletWithGemini,
  evaluateInterviewAnswerWithGemini,
  extractOfferFieldsWithGemini,
  generateInterviewQuestionWithGemini,
  generateResumeAtsNarrativeWithGemini,
} from './src/server/geminiService';
import { buildCanonicalOfferText } from './src/server/seedData';
import { getDb, getVault, persistAll } from './src/server/store';
import type {
  ApplicationStage,
  ClaimKey,
  EmploymentOffer,
  InterviewEvaluationTurn,
  LedgerBlock,
  OfferIntegrityStatus,
  OfferLifecycleStatus,
  PortalRole,
  RecruitmentTrendMetrics,
  ResumeData,
  ResumeTemplateId,
  UserAccount,
} from './src/types/offertrust';

const PORT = 3000;
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

interface SessionPayload {
  userId: string;
  activeRole: PortalRole;
  exp: number;
}

interface AuthedRequest extends Request {
  authUser?: UserAccount;
  activeRole?: PortalRole;
}

function signSessionToken(payload: SessionPayload): string {
  const encoded = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
  const sig = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  return `${encoded}.${sig}`;
}

function verifySessionToken(token: string): SessionPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto
    .createHmac('sha256', SESSION_SECRET)
    .update(encoded)
    .digest('base64url');
  if (
    sig.length !== expected.length ||
    !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))
  ) {
    return null;
  }
  try {
    const parsed = JSON.parse(
      Buffer.from(encoded, 'base64url').toString('utf8')
    ) as SessionPayload;
    if (!parsed.userId || Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

function mapAuditToLedgerEvent(action: string): LedgerBlock['eventType'] | null {
  if (action.includes('KEY_ROTATED')) return 'KEY_ROTATION';
  if (action.includes('AMEND')) return 'OFFER_AMENDED';
  if (action.includes('OFFER_ISSUED')) return 'OFFER_SIGNED';
  if (action.includes('INTEGRITY')) return 'INTEGRITY_CHECK';
  if (action.includes('VERIF')) return 'PROOF_VERIFIED';
  return null;
}

function recordAudit(params: {
  actor: UserAccount;
  role: PortalRole;
  action: string;
  resourceType: string;
  resourceId: string;
  detail: string;
}): void {
  const db = getDb();
  const timestamp = new Date().toISOString();
  db.auditEvents.unshift({
    id: `aud-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    actorId: params.actor.id,
    actorName: params.actor.name,
    actorRole: params.role,
    action: params.action,
    resourceType: params.resourceType,
    resourceId: params.resourceId,
    detail: params.detail,
    timestamp,
  });

  const ledgerType = mapAuditToLedgerEvent(params.action);
  if (ledgerType) {
    if (!Array.isArray(db.ledgerBlocks)) db.ledgerBlocks = [];
    db.ledgerBlocks.push(
      appendLedgerBlock(db.ledgerBlocks, {
        eventType: ledgerType,
        summary: params.detail,
        actorName: params.actor.name,
        resourceId: params.resourceId,
        payload: {
          action: params.action,
          resourceType: params.resourceType,
          resourceId: params.resourceId,
          actorId: params.actor.id,
        },
        timestamp,
      })
    );
  }
}

function buildRecruitmentTrends(db: ReturnType<typeof getDb>): RecruitmentTrendMetrics {
  const verifiedOffers = db.offers.filter(
    (o) => o.integrityStatus === 'Issuer-confirmed' || o.integrityStatus === 'Record-matched'
  ).length;
  const verifiedOfferRatePct =
    db.offers.length > 0 ? Math.round((verifiedOffers / db.offers.length) * 100) : 100;

  const integrityCleanCount = db.integrityCases.filter(
    (c) => c.recommendedOutcome === 'Record-matched' || c.humanDecision?.decision === 'Record-matched'
  ).length;
  const integrityFlaggedCount = db.integrityCases.filter(
    (c) => c.recommendedOutcome === 'Manual review'
  ).length;
  const duplicateAlertsCount = db.integrityCases.filter((c) => c.duplicateDetected).length;

  const roleMap = new Map<string, number[]>();
  for (const offer of db.offers) {
    const arr = roleMap.get(offer.jobTitle) ?? [];
    arr.push(offer.totalCtcInr);
    roleMap.set(offer.jobTitle, arr);
  }
  const compensationByRole = Array.from(roleMap.entries()).map(([role, ctcs]) => ({
    role,
    avgCtcInr: Math.round(ctcs.reduce((a, b) => a + b, 0) / ctcs.length),
    minCtcInr: Math.min(...ctcs),
    maxCtcInr: Math.max(...ctcs),
    count: ctcs.length,
  }));

  const avgAts =
    db.applications.length > 0
      ? Math.round(
          db.applications.reduce((sum, a) => sum + a.atsMatchScore, 0) / db.applications.length
        )
      : 82;

  return {
    verifiedOfferRatePct,
    integrityCleanCount,
    integrityFlaggedCount,
    duplicateAlertsCount,
    compensationByRole,
    campusPlacementReadinessPct: avgAts,
  };
}

function buildTransparencyMetrics(db: ReturnType<typeof getDb>) {
  return {
    totalOffers: db.offers.length,
    verifiedOrganizations: db.organizations.filter((o) => o.status === 'verified').length,
    pendingOrganizations: db.organizations.filter((o) => o.status === 'pending').length,
    activeCredentials: db.credentials.filter((c) => c.status === 'Active').length,
    offersByCompany: db.organizations
      .filter((o) => o.status === 'verified')
      .map((o) => {
        const orgOffers = db.offers.filter((of) => of.organizationId === o.id);
        const avgCtc =
          orgOffers.length > 0
            ? Math.round(
                orgOffers.reduce((acc, cur) => acc + cur.totalCtcInr, 0) / orgOffers.length
              )
            : 0;
        return {
          organizationName: o.name,
          offersIssued: orgOffers.length,
          avgCtcInr: avgCtc,
        };
      }),
  };
}

function sanitizePresentationForVerifier(p: ReturnType<typeof getDb>['proofPresentations'][number]) {
  return {
    id: p.id,
    requestId: p.requestId,
    credentialId: p.credentialId,
    offerCode: p.offerCode,
    verifierOrgId: p.verifierOrgId,
    verifierOrgName: p.verifierOrgName,
    challenge: p.challenge,
    disclosedKeys: p.disclosedKeys,
    disclosures: p.disclosures,
    hiddenClaimKeys: p.hiddenClaimKeys,
    createdAt: p.createdAt,
    expiresAt: p.expiresAt,
    revoked: p.revoked,
    verificationResult: p.verificationResult,
  };
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction): void {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication token required.' });
    return;
  }
  const token = authHeader.slice(7).trim();
  const payload = verifySessionToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Invalid or expired session token.' });
    return;
  }
  const user = getDb().users.find((u) => u.id === payload.userId);
  if (!user || !user.roles.includes(payload.activeRole)) {
    res.status(403).json({ error: 'User role authorization mismatch.' });
    return;
  }
  req.authUser = user;
  req.activeRole = payload.activeRole;
  next();
}

function requireRole(allowed: PortalRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction): void => {
    if (!req.authUser || !req.activeRole || !allowed.includes(req.activeRole)) {
      res.status(403).json({ error: 'Insufficient portal permissions for this action.' });
      return;
    }
    next();
  };
}

function computeCompensationBand(totalCtcInr: number): string {
  const lakhs = totalCtcInr / 100000;
  const lower = Math.floor(lakhs / 5) * 5;
  const upper = lower + 5;
  return `₹${lower}L – ₹${upper}L CTC Band`;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '12mb' }));

  // ==========================================
  // PUBLIC TRUST ENDPOINTS (Minimal Data Only)
  // ==========================================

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
      publishedJobs: db.jobs.filter((j) => j.status === 'published'),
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

  app.get('/api/public/verify/:offerCode', (req, res) => {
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
    // Privacy Rule: Never expose exact salary, candidate PII, or raw PDF on public lookup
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
  });

  // ==========================================
  // SESSION & ACCOUNT REGISTRATION
  // ==========================================

  app.post('/api/auth/session', (req, res) => {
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
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.json({ token, user, activeRole: targetRole });
  });

  app.post('/api/auth/register-candidate', (req, res) => {
    const { name, email, headline } = req.body as {
      name?: string;
      email?: string;
      headline?: string;
    };
    if (!name?.trim() || !email?.includes('@')) {
      res.status(400).json({ error: 'Valid full name and email address are required.' });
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
    const newUser: UserAccount = {
      id: `user-${Date.now()}`,
      name: name.trim(),
      email: email.trim().toLowerCase(),
      title: headline?.trim() || 'Candidate · OFRION',
      avatarUrl: '/src/assets/images/avatar_candidate_aarav_1795928870988.jpg',
      roles: ['candidate'],
      primaryRole: 'candidate',
      holderPublicKeyPem: holderKeys.publicKeyPem,
    };
    db.users.push(newUser);
    vault.holderPrivateKeys[newUser.id] = holderKeys.privateKeyPem;
    db.resumes.push({
      id: `res-${Date.now()}`,
      candidateId: newUser.id,
      label: 'Primary Resume v1',
      templateId: 'modern-minimal',
      targetRole: headline?.trim() || 'Software Engineer',
      updatedAt: new Date().toISOString(),
      data: {
        fullName: newUser.name,
        email: newUser.email,
        phone: '+91 90000 00000',
        location: 'Bengaluru, India',
        headline: headline?.trim() || 'Software Engineer',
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
    persistAll();
    const token = signSessionToken({
      userId: newUser.id,
      activeRole: 'candidate',
      exp: Date.now() + 24 * 60 * 60 * 1000,
    });
    res.status(201).json({ token, user: newUser, activeRole: 'candidate' });
  });

  // ==========================================
  // ROLE-SCOPED WORKSPACE SNAPSHOT
  // ==========================================

  app.get('/api/workspace', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;

    if (role === 'candidate') {
      const resumes = db.resumes.filter((r) => r.candidateId === user.id);
      const atsReports = db.atsReports.filter((a) => a.candidateId === user.id);
      const interviewSessions = db.interviewSessions.filter((s) => s.candidateId === user.id);
      const applications = db.applications.filter((a) => a.candidateId === user.id);
      const offers = db.offers.filter((o) => o.candidateId === user.id);
      const credentials = db.credentials.filter((c) => c.holderUserId === user.id);
      const proofRequests = db.proofRequests.filter((p) => p.candidateId === user.id);
      const proofPresentations = db.proofPresentations.filter(
        (p) => p.holderUserId === user.id
      );
      const integrityCases = db.integrityCases.filter(
        (c) => c.submittedByUserId === user.id
      );

      res.json({
        role,
        user,
        resumes,
        atsReports,
        interviewSessions,
        jobs: db.jobs.filter((j) => j.status === 'published'),
        applications,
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
      const applications = db.applications.filter((a) => a.organizationId === orgId);
      const offers = db.offers.filter((o) => o.organizationId === orgId);
      const integrityCases = db.integrityCases.filter(
        (c) => c.submittedByUserId === user.id || c.organizationId === orgId
      );
      const proofRequests = db.proofRequests.filter((p) => p.verifierOrgId === orgId);
      // Enforced selective disclosure: verifier only receives disclosed claims, never full credential object
      const incomingPresentations = db.proofPresentations
        .filter((p) => p.verifierOrgId === orgId)
        .map(sanitizePresentationForVerifier);

      const candidateDirectory = db.users
        .filter((u) => u.roles.includes('candidate'))
        .map((u) => ({ id: u.id, name: u.name, email: u.email, title: u.title }));

      const interviewSessions = db.interviewSessions.filter((s) =>
        jobs.some((j) => j.id === s.jobId) || s.mode === 'hr_evaluated'
      );

      res.json({
        role,
        user,
        organization: org,
        jobs,
        applications,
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
      res.json({
        role,
        user,
        organization: org,
        members,
        issuerAuthorizations: db.issuerAuthorizations.filter((a) => a.organizationId === orgId),
        publicSigningKeys: db.publicSigningKeys.filter((k) => k.organizationId === orgId),
        offers: orgOffers,
        integrityCases: db.integrityCases.filter(
          (c) => c.organizationId === orgId || c.submittedByUserId === user.id
        ),
        incomingPresentations: db.proofPresentations
          .filter(
            (p) =>
              p.verifierOrgId === orgId ||
              orgOffers.some((o) => o.offerCode === p.offerCode)
          )
          .map(sanitizePresentationForVerifier),
        fraudReports: db.fraudReports.filter(
          (f) => f.reporterId === user.id || f.targetId === orgId
        ),
        blacklistRecords: db.blacklistRecords,
        verificationEventsCount: db.proofPresentations.filter(
          (p) =>
            p.verificationResult?.valid &&
            orgOffers.some((o) => o.offerCode === p.offerCode)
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

  // ==========================================
  // CANDIDATE CAREER STUDIO, ATS & INTERVIEW
  // ==========================================

  app.post('/api/resumes', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const { id, label, templateId, targetRole, data } = req.body as {
      id?: string;
      label: string;
      templateId: ResumeTemplateId;
      targetRole: string;
      data: ResumeData;
    };
    if (!label?.trim() || !data?.fullName?.trim()) {
      res.status(400).json({ error: 'Resume label and full name are required.' });
      return;
    }
    const db = getDb();
    const user = req.authUser!;
    const existing = id ? db.resumes.find((r) => r.id === id && r.candidateId === user.id) : null;
    if (existing) {
      existing.label = label.trim();
      existing.templateId = templateId;
      existing.targetRole = targetRole.trim();
      existing.data = data;
      existing.updatedAt = new Date().toISOString();
      persistAll();
      res.json(existing);
      return;
    }

    const created = {
      id: `res-${Date.now()}`,
      candidateId: user.id,
      label: label.trim(),
      templateId: templateId || 'modern-minimal',
      targetRole: targetRole?.trim() || 'Software Engineer',
      data,
      updatedAt: new Date().toISOString(),
    };
    db.resumes.unshift(created);
    persistAll();
    res.status(201).json(created);
  });

  app.post('/api/ai/resume-assist', requireAuth, requireRole(['candidate']), async (req, res) => {
    const { bullet, role, targetJd } = req.body as {
      bullet?: string;
      role?: string;
      targetJd?: string;
    };
    if (!bullet?.trim()) {
      res.status(400).json({ error: 'Please provide a bullet point to enhance.' });
      return;
    }
    try {
      const result = await enhanceResumeBulletWithGemini({
        bullet: bullet.trim(),
        role: role?.trim() || 'Software Engineer',
        targetJd,
      });
      res.json(result);
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini AI resume assistant unavailable.',
      });
    }
  });

  app.post('/api/ats/analyze', requireAuth, requireRole(['candidate']), async (req: AuthedRequest, res) => {
    const { resumeVersionId, targetJobTitle, jobDescription, jobId, includeAiNarrative } =
      req.body as {
        resumeVersionId?: string;
        targetJobTitle?: string;
        jobDescription?: string;
        jobId?: string;
        includeAiNarrative?: boolean;
      };
    const db = getDb();
    const user = req.authUser!;
    const resume = db.resumes.find(
      (r) => r.id === resumeVersionId && r.candidateId === user.id
    );
    if (!resume) {
      res.status(404).json({ error: 'Selected resume version not found.' });
      return;
    }
    const job = jobId ? db.jobs.find((j) => j.id === jobId) : undefined;
    const jdText = jobDescription?.trim() || job?.description || '';
    const title = targetJobTitle?.trim() || job?.title || resume.targetRole;
    if (!jdText) {
      res.status(400).json({ error: 'Job description or target opening is required.' });
      return;
    }

    const report = runDeterministicAtsAnalysis({
      resume: resume.data,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      candidateId: user.id,
      targetJobTitle: title,
      jobDescription: jdText,
      requiredSkillsOverride: job?.requiredSkills,
      preferredSkillsOverride: job?.preferredSkills,
    });

    if (includeAiNarrative) {
      try {
        report.aiInsights = await generateResumeAtsNarrativeWithGemini({
          resume: resume.data,
          targetJobTitle: title,
          jobDescription: jdText,
          matchedKeywords: report.matchedKeywords,
          missingRequiredSkills: report.missingRequiredSkills,
        });
      } catch (err) {
        report.aiInsights = `Gemini narrative unavailable (${err instanceof Error ? err.message : 'API error'}); showing transparent deterministic breakdown above.`;
      }
    }

    db.atsReports.unshift(report);
    persistAll();
    res.json(report);
  });

  app.post('/api/interviews/start', requireAuth, async (req: AuthedRequest, res) => {
    const { jobTitle, interviewType, difficulty, mode, jobId, recordingConsentGiven, candidateId } =
      req.body as {
        jobTitle?: string;
        interviewType?: 'Technical' | 'HR' | 'Behavioral' | 'Resume-Based';
        difficulty?: 'Entry' | 'Mid' | 'Senior';
        mode?: 'candidate_practice' | 'hr_evaluated';
        jobId?: string;
        recordingConsentGiven?: boolean;
        candidateId?: string;
      };
    if (!recordingConsentGiven) {
      res.status(400).json({
        error: 'Explicit candidate AI interview notice and consent acknowledgment is required.',
      });
      return;
    }
    const db = getDb();
    const user = req.authUser!;
    const targetCandidate =
      req.activeRole === 'hr' && candidateId
        ? db.users.find((u) => u.id === candidateId)
        : user;
    if (!targetCandidate) {
      res.status(404).json({ error: 'Candidate not found.' });
      return;
    }

    const resume = db.resumes.find((r) => r.candidateId === targetCandidate.id);
    const resolvedTitle = jobTitle?.trim() || 'Senior Frontend Engineer';
    const resolvedType = interviewType || 'Technical';
    const resolvedDifficulty = difficulty || 'Mid';

    let questionPayload: { question: string; rubricFocus: string };
    try {
      questionPayload = await generateInterviewQuestionWithGemini({
        jobTitle: resolvedTitle,
        interviewType: resolvedType,
        difficulty: resolvedDifficulty,
        previousQuestions: [],
        resumeSummary: resume?.data.summary,
      });
    } catch (err) {
      res.status(502).json({
        error:
          err instanceof Error
            ? `Failed to generate interview question via Gemini: ${err.message}`
            : 'Gemini API unavailable.',
      });
      return;
    }

    const session = {
      id: `intv-${Date.now()}`,
      candidateId: targetCandidate.id,
      candidateName: targetCandidate.name,
      mode: mode || (req.activeRole === 'hr' ? 'hr_evaluated' : 'candidate_practice'),
      jobId,
      jobTitle: resolvedTitle,
      interviewType: resolvedType,
      difficulty: resolvedDifficulty,
      recordingConsentGiven: true,
      turns: [],
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    db.interviewSessions.unshift(session);
    persistAll();
    res.status(201).json({ session, nextQuestion: questionPayload });
  });

  app.post('/api/interviews/:id/answer', requireAuth, async (req: AuthedRequest, res) => {
    const db = getDb();
    const session = db.interviewSessions.find((s) => s.id === req.params.id);
    if (!session) {
      res.status(404).json({ error: 'Interview session not found.' });
      return;
    }
    const { question, answer, finishSession } = req.body as {
      question?: string;
      answer?: string;
      finishSession?: boolean;
    };
    if (!question?.trim() || !answer?.trim()) {
      res.status(400).json({ error: 'Both question and candidate answer are required.' });
      return;
    }

    try {
      const category: InterviewEvaluationTurn['category'] =
        session.interviewType === 'HR'
          ? 'HR'
          : session.interviewType === 'Behavioral'
          ? 'Behavioral'
          : session.interviewType === 'Resume-Based'
          ? 'Resume-Deep-Dive'
          : 'Technical';

      const evaluation = await evaluateInterviewAnswerWithGemini({
        jobTitle: session.jobTitle,
        question: question.trim(),
        category,
        candidateAnswer: answer.trim(),
      });
      session.turns.push(evaluation);

      let nextQuestion: { question: string; rubricFocus: string } | null = null;
      if (finishSession) {
        session.status = 'completed';
      } else {
        nextQuestion = await generateInterviewQuestionWithGemini({
          jobTitle: session.jobTitle,
          interviewType: session.interviewType,
          difficulty: session.difficulty,
          previousQuestions: session.turns.map((t) => t.question),
        });
      }
      persistAll();
      res.json({ session, evaluation, nextQuestion });
    } catch (err) {
      res.status(502).json({
        error: err instanceof Error ? err.message : 'Gemini interview evaluation failed.',
      });
    }
  });

  // ==========================================
  // JOBS & APPLICATIONS (CANDIDATE + HR)
  // ==========================================

  app.post('/api/applications', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const { jobId, resumeVersionId } = req.body as { jobId?: string; resumeVersionId?: string };
    const db = getDb();
    const user = req.authUser!;
    const job = db.jobs.find((j) => j.id === jobId && j.status === 'published');
    if (!job) {
      res.status(404).json({ error: 'Published job opening not found.' });
      return;
    }
    const resume = db.resumes.find(
      (r) => r.id === resumeVersionId && r.candidateId === user.id
    );
    if (!resume) {
      res.status(404).json({ error: 'Selected resume version not found.' });
      return;
    }
    const duplicate = db.applications.find(
      (a) => a.jobId === job.id && a.candidateId === user.id && a.stage !== 'Withdrawn'
    );
    if (duplicate) {
      res.status(409).json({ error: 'You have already applied for this role.' });
      return;
    }

    const ats = runDeterministicAtsAnalysis({
      resume: resume.data,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      candidateId: user.id,
      targetJobTitle: job.title,
      jobDescription: job.description,
      requiredSkillsOverride: job.requiredSkills,
      preferredSkillsOverride: job.preferredSkills,
    });

    const application = {
      id: `app-${Date.now()}`,
      jobId: job.id,
      jobTitle: job.title,
      organizationId: job.organizationId,
      organizationName: job.organizationName,
      candidateId: user.id,
      candidateName: user.name,
      candidateEmail: user.email,
      resumeVersionId: resume.id,
      resumeLabel: resume.label,
      stage: 'Applied' as ApplicationStage,
      atsMatchScore: ats.compatibilityScore,
      matchedSkills: ats.matchedKeywords,
      missingSkills: ats.missingRequiredSkills,
      recruiterNotes: '',
      history: [
        {
          stage: 'Applied' as ApplicationStage,
          actorName: user.name,
          note: `Applied using resume "${resume.label}".`,
          timestamp: new Date().toISOString(),
        },
      ],
      createdAt: new Date().toISOString(),
    };
    db.applications.unshift(application);
    persistAll();
    res.status(201).json(application);
  });

  app.post('/api/applications/:id/withdraw', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const appRecord = db.applications.find(
      (a) => a.id === req.params.id && a.candidateId === user.id
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found.' });
      return;
    }
    appRecord.stage = 'Withdrawn';
    appRecord.history.push({
      stage: 'Withdrawn',
      actorName: user.name,
      note: 'Withdrawn by candidate.',
      timestamp: new Date().toISOString(),
    });
    persistAll();
    res.json(appRecord);
  });

  app.post('/api/jobs', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === user.organizationId);
    if (!org || org.status !== 'verified') {
      res.status(403).json({ error: 'Only verified organizations can publish job openings.' });
      return;
    }
    const {
      title,
      department,
      location,
      employmentType,
      experienceMinYears,
      compensationRangeLabel,
      requiredSkills,
      preferredSkills,
      description,
    } = req.body as {
      title?: string;
      department?: string;
      location?: string;
      employmentType?: 'Full-time' | 'Internship' | 'Contract';
      experienceMinYears?: number;
      compensationRangeLabel?: string;
      requiredSkills?: string[];
      preferredSkills?: string[];
      description?: string;
    };
    if (!title?.trim() || !description?.trim()) {
      res.status(400).json({ error: 'Job title and description are required.' });
      return;
    }
    const created = {
      id: `job-${Date.now()}`,
      organizationId: org.id,
      organizationName: org.name,
      title: title.trim(),
      department: department?.trim() || 'Engineering',
      location: location?.trim() || 'Bengaluru (Hybrid)',
      employmentType: employmentType || 'Full-time',
      experienceMinYears: Number(experienceMinYears) || 2,
      compensationRangeLabel: compensationRangeLabel?.trim() || 'Competitive CTC',
      requiredSkills: (requiredSkills || []).filter(Boolean),
      preferredSkills: (preferredSkills || []).filter(Boolean),
      description: description.trim(),
      status: 'published' as const,
      createdAt: new Date().toISOString(),
    };
    db.jobs.unshift(created);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'JOB_PUBLISHED',
      resourceType: 'job',
      resourceId: created.id,
      detail: `Published role "${created.title}" for ${org.name}.`,
    });
    persistAll();
    res.status(201).json(created);
  });

  app.patch('/api/applications/:id/stage', requireAuth, requireRole(['hr']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const appRecord = db.applications.find(
      (a) => a.id === req.params.id && a.organizationId === user.organizationId
    );
    if (!appRecord) {
      res.status(404).json({ error: 'Application not found in your organization.' });
      return;
    }
    const { stage, recruiterNotes } = req.body as {
      stage: ApplicationStage;
      recruiterNotes?: string;
    };
    appRecord.stage = stage;
    if (typeof recruiterNotes === 'string') {
      appRecord.recruiterNotes = recruiterNotes;
    }
    appRecord.history.push({
      stage,
      actorName: user.name,
      note: recruiterNotes?.trim() || `Stage updated to ${stage} after human review.`,
      timestamp: new Date().toISOString(),
    });
    persistAll();
    res.json(appRecord);
  });

  // ==========================================
  // OFFERS & ISSUER DIGITAL SIGNATURES
  // ==========================================

  app.post('/api/offers/issue', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();

    // Server-side Issuer Authorization & Organization Verification Check
    const org = db.organizations.find((o) => o.id === user.organizationId);
    if (!org || org.status !== 'verified') {
      res.status(403).json({ error: 'Organization must be verified to issue signed offers.' });
      return;
    }
    const authRecord = db.issuerAuthorizations.find(
      (a) =>
        a.userId === user.id &&
        a.organizationId === org.id &&
        a.status === 'active'
    );
    if (!authRecord) {
      res.status(403).json({
        error: 'You are not an authorized offer issuer for this organization.',
      });
      return;
    }
    const signingKey = db.publicSigningKeys.find(
      (k) => k.keyId === authRecord.keyId && k.status === 'active'
    );
    const privateKeyPem = signingKey ? vault.issuerPrivateKeys[signingKey.keyId] : undefined;
    if (!signingKey || !privateKeyPem) {
      res.status(500).json({ error: 'Active organization signing key not available in KMS vault.' });
      return;
    }

    const {
      candidateId,
      jobTitle,
      department,
      employmentType,
      fixedSalaryInr,
      variableSalaryInr,
      joiningBonusInr,
      joiningDate,
      validUntil,
      benefitsSummary,
    } = req.body as {
      candidateId?: string;
      jobTitle?: string;
      department?: string;
      employmentType?: 'Full-time' | 'Internship' | 'Contract';
      fixedSalaryInr?: number;
      variableSalaryInr?: number;
      joiningBonusInr?: number;
      joiningDate?: string;
      validUntil?: string;
      benefitsSummary?: string;
    };

    const candidate = db.users.find((u) => u.id === candidateId && u.roles.includes('candidate'));
    if (!candidate || !jobTitle?.trim() || !fixedSalaryInr) {
      res.status(400).json({ error: 'Candidate, job title, and fixed salary are required.' });
      return;
    }

    const fixed = Math.round(Number(fixedSalaryInr));
    const variable = Math.round(Number(variableSalaryInr || 0));
    const bonus = Math.round(Number(joiningBonusInr || 0));
    const totalCtcInr = fixed + variable + bonus;
    const issueDate = new Date().toISOString().slice(0, 10);
    const orgPrefix = org.name.replace(/[^A-Z]/gi, '').slice(0, 4).toUpperCase() || 'CORP';
    const offerCode = `OFF-2026-${orgPrefix}-${Math.floor(1000 + Math.random() * 9000)}`;

    const canonicalText = buildCanonicalOfferText({
      offerCode,
      organizationName: org.name,
      candidateName: candidate.name,
      jobTitle: jobTitle.trim(),
      totalCtcInr,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      issueDate,
      joiningDate: joiningDate || '2027-02-01',
      benefitsSummary: benefitsSummary?.trim() || 'Medical Insurance, ESOPs, Hybrid Work Allowance',
    });
    const docHash = sha256Hex(canonicalText);
    const signatureBase64 = signCanonicalPayload(
      { offerCode, version: 1, hash: docHash },
      privateKeyPem
    );

    const newOffer: EmploymentOffer = {
      id: `offer-${Date.now()}`,
      offerCode,
      organizationId: org.id,
      organizationName: org.name,
      candidateId: candidate.id,
      candidateName: candidate.name,
      candidateEmail: candidate.email,
      jobTitle: jobTitle.trim(),
      department: department?.trim() || 'Engineering',
      employmentType: employmentType || 'Full-time',
      totalCtcInr,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      compensationBand: computeCompensationBand(totalCtcInr),
      issueDate,
      joiningDate: joiningDate || '2027-02-01',
      validUntil: validUntil || '2026-12-31',
      benefitsSummary: benefitsSummary?.trim() || 'Medical Insurance, ESOPs, Hybrid Work Allowance',
      lifecycleStatus: 'Offered',
      integrityStatus: 'Issuer-confirmed',
      issuerId: user.id,
      issuerName: user.name,
      keyId: signingKey.keyId,
      currentVersion: 1,
      documentHashSha256: docHash,
      canonicalSummaryText: canonicalText,
      versions: [
        {
          version: 1,
          totalCtcInr,
          fixedSalaryInr: fixed,
          variableSalaryInr: variable,
          joiningBonusInr: bonus,
          jobTitle: jobTitle.trim(),
          joiningDate: joiningDate || '2027-02-01',
          benefitsSummary: benefitsSummary?.trim() || 'Medical Insurance, ESOPs, Hybrid Work Allowance',
          reason: 'Initial digitally signed offer issuance.',
          issuerId: user.id,
          issuerName: user.name,
          keyId: signingKey.keyId,
          documentHashSha256: docHash,
          signatureBase64,
          timestamp: new Date().toISOString(),
        },
      ],
    };

    db.offers.unshift(newOffer);

    // Mint OfferProof W3C-style Selective Disclosure Credential automatically for Candidate's Offer Passport
    const holderPubKey = candidate.holderPublicKeyPem || generateEcdsaP256KeyPair().publicKeyPem;
    const credential = issueSelectiveDisclosureCredential({
      id: `cred-${Date.now()}`,
      offerId: newOffer.id,
      offerCode: newOffer.offerCode,
      issuerOrgId: org.id,
      issuerName: org.name,
      issuerKeyId: signingKey.keyId,
      issuerPrivateKeyPem: privateKeyPem,
      holderUserId: candidate.id,
      holderPublicKeyPem: holderPubKey,
      claims: {
        offerExists: true,
        offerStatus: 'Offered (Verified Active)',
        issuerName: org.name,
        jobTitle: newOffer.jobTitle,
        issueDate: newOffer.issueDate,
        compensationBand: newOffer.compensationBand,
        exactCompensation: `₹${totalCtcInr.toLocaleString('en-IN')} CTC (Fixed ₹${fixed.toLocaleString('en-IN')} + Variable ₹${variable.toLocaleString('en-IN')} + Bonus ₹${bonus.toLocaleString('en-IN')})`,
      },
    });
    db.credentials.unshift(credential);

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFER_ISSUED_AND_SIGNED',
      resourceType: 'offer',
      resourceId: newOffer.offerCode,
      detail: `Signed offer for ${candidate.name} (${newOffer.jobTitle}) using key ${signingKey.keyId} and minted OfferProof credential ${credential.id}.`,
    });
    persistAll();
    res.status(201).json({ offer: newOffer, credential });
  });

  app.post('/api/offers/:id/amend', requireAuth, requireRole(['hr', 'company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const offer = db.offers.find(
      (o) => o.id === req.params.id && o.organizationId === user.organizationId
    );
    if (!offer) {
      res.status(404).json({ error: 'Offer not found in your organization.' });
      return;
    }
    const authRecord = db.issuerAuthorizations.find(
      (a) => a.userId === user.id && a.organizationId === offer.organizationId && a.status === 'active'
    );
    if (!authRecord) {
      res.status(403).json({ error: 'Issuer authorization required to amend signed offers.' });
      return;
    }
    const privateKeyPem = vault.issuerPrivateKeys[authRecord.keyId];
    if (!privateKeyPem) {
      res.status(500).json({ error: 'Signing key unavailable.' });
      return;
    }

    const { fixedSalaryInr, variableSalaryInr, joiningBonusInr, joiningDate, reason } = req.body as {
      fixedSalaryInr?: number;
      variableSalaryInr?: number;
      joiningBonusInr?: number;
      joiningDate?: string;
      reason?: string;
    };
    if (!reason?.trim()) {
      res.status(400).json({ error: 'An explicit amendment reason is required for OfferChange Radar.' });
      return;
    }

    const fixed = Math.round(Number(fixedSalaryInr ?? offer.fixedSalaryInr));
    const variable = Math.round(Number(variableSalaryInr ?? offer.variableSalaryInr));
    const bonus = Math.round(Number(joiningBonusInr ?? offer.joiningBonusInr));
    const total = fixed + variable + bonus;
    const nextVersion = offer.currentVersion + 1;
    const nextJoining = joiningDate || offer.joiningDate;

    const canonicalText = buildCanonicalOfferText({
      offerCode: offer.offerCode,
      organizationName: offer.organizationName,
      candidateName: offer.candidateName,
      jobTitle: offer.jobTitle,
      totalCtcInr: total,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      issueDate: offer.issueDate,
      joiningDate: nextJoining,
      benefitsSummary: offer.benefitsSummary,
    });
    const docHash = sha256Hex(canonicalText);
    const sig = signCanonicalPayload(
      { offerCode: offer.offerCode, version: nextVersion, hash: docHash },
      privateKeyPem
    );

    offer.fixedSalaryInr = fixed;
    offer.variableSalaryInr = variable;
    offer.joiningBonusInr = bonus;
    offer.totalCtcInr = total;
    offer.compensationBand = computeCompensationBand(total);
    offer.joiningDate = nextJoining;
    offer.currentVersion = nextVersion;
    offer.documentHashSha256 = docHash;
    offer.canonicalSummaryText = canonicalText;
    offer.versions.push({
      version: nextVersion,
      totalCtcInr: total,
      fixedSalaryInr: fixed,
      variableSalaryInr: variable,
      joiningBonusInr: bonus,
      jobTitle: offer.jobTitle,
      joiningDate: nextJoining,
      benefitsSummary: offer.benefitsSummary,
      reason: reason.trim(),
      issuerId: user.id,
      issuerName: user.name,
      keyId: authRecord.keyId,
      documentHashSha256: docHash,
      signatureBase64: sig,
      timestamp: new Date().toISOString(),
    });

    // Supersede old credentials and mint updated active credential
    for (const c of db.credentials) {
      if (c.offerId === offer.id && c.status === 'Active') {
        c.status = 'Superseded';
      }
    }
    const candidate = db.users.find((u) => u.id === offer.candidateId);
    if (candidate?.holderPublicKeyPem) {
      const updatedCred = issueSelectiveDisclosureCredential({
        id: `cred-${Date.now()}`,
        offerId: offer.id,
        offerCode: offer.offerCode,
        issuerOrgId: offer.organizationId,
        issuerName: offer.organizationName,
        issuerKeyId: authRecord.keyId,
        issuerPrivateKeyPem: privateKeyPem,
        holderUserId: candidate.id,
        holderPublicKeyPem: candidate.holderPublicKeyPem,
        claims: {
          offerExists: true,
          offerStatus: `${offer.lifecycleStatus} (v${nextVersion} Amended)`,
          issuerName: offer.organizationName,
          jobTitle: offer.jobTitle,
          issueDate: offer.issueDate,
          compensationBand: offer.compensationBand,
          exactCompensation: `₹${total.toLocaleString('en-IN')} CTC (Fixed ₹${fixed.toLocaleString('en-IN')} + Variable ₹${variable.toLocaleString('en-IN')} + Bonus ₹${bonus.toLocaleString('en-IN')})`,
        },
      });
      db.credentials.unshift(updatedCred);
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFER_AMENDED',
      resourceType: 'offer',
      resourceId: offer.offerCode,
      detail: `Amended to v${nextVersion} (₹${total.toLocaleString('en-IN')} CTC). Reason: ${reason.trim()}`,
    });
    persistAll();
    res.json(offer);
  });

  app.patch('/api/offers/:id/lifecycle', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const offer = db.offers.find((o) => o.id === req.params.id);
    if (!offer) {
      res.status(404).json({ error: 'Offer not found.' });
      return;
    }
    const { status, withdrawalReason } = req.body as {
      status: OfferLifecycleStatus;
      withdrawalReason?: string;
    };
    const isCandidateOwner = req.activeRole === 'candidate' && offer.candidateId === user.id;
    const isOrgHr =
      (req.activeRole === 'hr' || req.activeRole === 'company_admin') &&
      offer.organizationId === user.organizationId;

    if (!isCandidateOwner && !isOrgHr) {
      res.status(403).json({ error: 'Not authorized to update this offer lifecycle.' });
      return;
    }
    if (isCandidateOwner && !['Accepted', 'Declined'].includes(status)) {
      res.status(403).json({ error: 'Candidates can only Accept or Decline an offer.' });
      return;
    }

    offer.lifecycleStatus = status;
    if (status === 'Withdrawn') {
      offer.withdrawalReason = withdrawalReason?.trim() || 'Withdrawn by issuing organization.';
      for (const c of db.credentials) {
        if (c.offerId === offer.id && c.status === 'Active') {
          c.status = 'Revoked';
        }
      }
    }
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFER_LIFECYCLE_UPDATED',
      resourceType: 'offer',
      resourceId: offer.offerCode,
      detail: `Offer lifecycle status changed to ${status}.`,
    });
    persistAll();
    res.json(offer);
  });

  // ==========================================
  // FLAGSHIP ENGINE 1: OFFERINTEGRITY
  // ==========================================

  app.post('/api/offerintegrity/analyze', requireAuth, async (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const { fileName, textContent, pdfBase64, mimeType, useGeminiExtraction } = req.body as {
      fileName?: string;
      textContent?: string;
      pdfBase64?: string;
      mimeType?: string;
      useGeminiExtraction?: boolean;
    };

    if (!textContent?.trim() && !pdfBase64) {
      res.status(400).json({ error: 'Provide offer text or upload a PDF/image offer document.' });
      return;
    }

    const rawInput: string | Buffer = pdfBase64
      ? Buffer.from(pdfBase64, 'base64')
      : textContent!.trim();

    let extracted = textContent
      ? parseStructuredOfferText(textContent, fileName || 'submitted-offer.txt')
      : parseStructuredOfferText('', fileName || 'submitted-offer.pdf');

    if (useGeminiExtraction || pdfBase64) {
      try {
        extracted = await extractOfferFieldsWithGemini({
          textContent,
          pdfBase64,
          mimeType: mimeType || 'application/pdf',
        });
      } catch (err) {
        if (pdfBase64 && !textContent) {
          res.status(502).json({
            error:
              err instanceof Error
                ? `Gemini PDF extraction failed: ${err.message}`
                : 'Gemini PDF extraction failed.',
          });
          return;
        }
      }
    }

    const integrityCase = runOfferIntegrityComparison({
      caseId: `oic-${Date.now()}`,
      submittedByUserId: user.id,
      submittedByName: user.name,
      fileName: fileName || 'offer-document.txt',
      rawBytesOrText: rawInput,
      extractedFields: extracted,
      authoritativeOffers: db.offers,
      existingCases: db.integrityCases,
    });

    db.integrityCases.unshift(integrityCase);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERINTEGRITY_SCAN',
      resourceType: 'integrity_case',
      resourceId: integrityCase.id,
      detail: `Scanned "${integrityCase.fileName}" (${integrityCase.recommendedOutcome}). Hash matched: ${integrityCase.hashMatched}.`,
    });
    persistAll();
    res.status(201).json(integrityCase);
  });

  app.post('/api/offerintegrity/:id/decision', requireAuth, requireRole(['hr', 'company_admin', 'platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const item = db.integrityCases.find((c) => c.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Verification case not found.' });
      return;
    }
    const { decision, rationale } = req.body as {
      decision: OfferIntegrityStatus;
      rationale?: string;
    };
    if (!rationale?.trim()) {
      res.status(400).json({ error: 'Human reviewer rationale is required.' });
      return;
    }
    item.humanDecision = {
      decision,
      reviewerId: user.id,
      reviewerName: user.name,
      rationale: rationale.trim(),
      decidedAt: new Date().toISOString(),
    };
    item.recommendedOutcome = decision;
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERINTEGRITY_HUMAN_DECISION',
      resourceType: 'integrity_case',
      resourceId: item.id,
      detail: `Human decision: ${decision}. Rationale: ${rationale.trim()}`,
    });
    persistAll();
    res.json(item);
  });

  // ==========================================
  // FLAGSHIP ENGINE 2: OFFERPROOF & WALLET
  // ==========================================

  app.post('/api/offerproof/request', requireAuth, requireRole(['hr']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const org = db.organizations.find((o) => o.id === user.organizationId);
    if (!org || org.status !== 'verified') {
      res.status(403).json({ error: 'Verified organization required to request OfferProof.' });
      return;
    }
    const { candidateId, purpose, requestedClaims } = req.body as {
      candidateId?: string;
      purpose?: string;
      requestedClaims?: ClaimKey[];
    };
    const candidate = db.users.find((u) => u.id === candidateId);
    if (!candidate || !purpose?.trim() || !requestedClaims?.length) {
      res.status(400).json({ error: 'Candidate, verification purpose, and at least one claim are required.' });
      return;
    }

    const requestRecord = {
      id: `preq-${Date.now()}`,
      verifierOrgId: org.id,
      verifierOrgName: org.name,
      verifierUserId: user.id,
      verifierUserName: user.name,
      candidateId: candidate.id,
      candidateName: candidate.name,
      purpose: purpose.trim(),
      requestedClaims,
      challenge: `chal-${crypto.randomBytes(6).toString('hex')}`,
      expiresAt: new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString(),
      status: 'pending' as const,
      createdAt: new Date().toISOString(),
    };
    db.proofRequests.unshift(requestRecord);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_REQUEST_CREATED',
      resourceType: 'proof_request',
      resourceId: requestRecord.id,
      detail: `Requested claims [${requestedClaims.join(', ')}] from ${candidate.name} for "${purpose.trim()}".`,
    });
    persistAll();
    res.status(201).json(requestRecord);
  });

  app.post('/api/offerproof/present', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const { requestId, credentialId, selectedClaims, expiryMinutes } = req.body as {
      requestId?: string;
      credentialId?: string;
      selectedClaims?: ClaimKey[];
      expiryMinutes?: number;
    };

    const proofReq = db.proofRequests.find(
      (r) => r.id === requestId && r.candidateId === user.id
    );
    if (!proofReq) {
      res.status(404).json({ error: 'Verification request not found for your account.' });
      return;
    }
    const credential = db.credentials.find(
      (c) => c.id === credentialId && c.holderUserId === user.id
    );
    if (!credential) {
      res.status(404).json({ error: 'Selected OfferProof credential not found in your wallet.' });
      return;
    }
    const holderPrivateKeyPem = vault.holderPrivateKeys[user.id];
    if (!holderPrivateKeyPem) {
      res.status(500).json({ error: 'Holder binding key unavailable.' });
      return;
    }
    if (!selectedClaims || selectedClaims.length === 0) {
      res.status(400).json({ error: 'Select at least one claim to disclose.' });
      return;
    }

    const presentation = createHolderBoundPresentation({
      presentationId: `pres-${Date.now()}`,
      requestId: proofReq.id,
      credential,
      selectedClaims,
      holderPrivateKeyPem,
      verifierOrgId: proofReq.verifierOrgId,
      verifierOrgName: proofReq.verifierOrgName,
      challenge: proofReq.challenge,
      expiryMinutes: expiryMinutes || 1440,
    });

    db.proofPresentations.unshift(presentation);
    proofReq.status = 'presented';
    proofReq.presentationId = presentation.id;
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_PRESENTATION_GENERATED',
      resourceType: 'presentation',
      resourceId: presentation.id,
      detail: `Generated selective disclosure for ${proofReq.verifierOrgName}. Disclosed: [${selectedClaims.join(', ')}]. Hidden: [${presentation.hiddenClaimKeys.join(', ')}].`,
    });
    persistAll();
    res.status(201).json(presentation);
  });

  app.post('/api/offerproof/presentations/:id/revoke', requireAuth, requireRole(['candidate']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const pres = db.proofPresentations.find(
      (p) => p.id === req.params.id && p.holderUserId === user.id
    );
    if (!pres) {
      res.status(404).json({ error: 'Presentation not found.' });
      return;
    }
    pres.revoked = true;
    const reqObj = db.proofRequests.find((r) => r.id === pres.requestId);
    if (reqObj) reqObj.status = 'revoked';
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_PRESENTATION_REVOKED',
      resourceType: 'presentation',
      resourceId: pres.id,
      detail: `Candidate revoked future access to presentation ${pres.id}.`,
    });
    persistAll();
    res.json(pres);
  });

  app.post('/api/offerproof/verify/:presentationId', requireAuth, requireRole(['hr']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const pres = db.proofPresentations.find(
      (p) => p.id === req.params.presentationId && p.verifierOrgId === user.organizationId
    );
    if (!pres) {
      res.status(404).json({ error: 'Presentation not found for your organization.' });
      return;
    }
    const credential = db.credentials.find((c) => c.id === pres.credentialId);
    const proofReq = db.proofRequests.find((r) => r.id === pres.requestId);
    if (!credential || !proofReq) {
      res.status(404).json({ error: 'Linked credential or challenge request not found.' });
      return;
    }
    const issuerKey = db.publicSigningKeys.find((k) => k.keyId === credential.issuerKeyId);
    if (!issuerKey) {
      res.status(404).json({ error: 'Issuer public key not found in trust registry.' });
      return;
    }

    const result = verifyOfferPresentation({
      presentation: pres,
      credential,
      issuerPublicKeyPem: issuerKey.publicKeyPem,
      issuerKeyActive: issuerKey.status === 'active',
      expectedChallenge: proofReq.challenge,
      expectedVerifierOrgId: user.organizationId!,
    });

    pres.verificationResult = {
      valid: result.valid,
      checkedAt: new Date().toISOString(),
      checks: result.checks,
      summary: result.summary,
    };
    proofReq.status = result.valid ? 'verified' : 'revoked';

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'OFFERPROOF_VERIFIED',
      resourceType: 'presentation',
      resourceId: pres.id,
      detail: `Verification outcome: ${result.valid ? 'VALID' : 'FAILED'} — ${result.summary}`,
    });
    persistAll();

    // Never return undisclosed claims!
    res.json({
      presentationId: pres.id,
      verificationResult: pres.verificationResult,
      disclosedClaims: result.disclosedClaims,
      hiddenClaimKeys: pres.hiddenClaimKeys,
    });
  });

  // ==========================================
  // COMPANY ADMIN: KEYS, ISSUERS & TEAM
  // ==========================================

  app.post('/api/company/issuers', requireAuth, requireRole(['company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const { name, email, roleTitle } = req.body as {
      name?: string;
      email?: string;
      roleTitle?: string;
    };
    if (!name?.trim() || !email?.includes('@')) {
      res.status(400).json({ error: 'Valid issuer name and corporate email required.' });
      return;
    }
    const activeKey = db.publicSigningKeys.find(
      (k) => k.organizationId === user.organizationId && k.status === 'active'
    );
    if (!activeKey) {
      res.status(400).json({ error: 'Organization has no active signing key.' });
      return;
    }

    let member = db.users.find((u) => u.email.toLowerCase() === email.trim().toLowerCase());
    if (!member) {
      member = {
        id: `user-${Date.now()}`,
        name: name.trim(),
        email: email.trim().toLowerCase(),
        title: `${roleTitle?.trim() || 'HR Manager'} · ${user.organizationId}`,
        avatarUrl: '/src/assets/images/avatar_hr_priya_1795928869800.jpg',
        roles: ['hr'],
        primaryRole: 'hr',
        organizationId: user.organizationId,
        isAuthorizedIssuer: true,
      };
      db.users.push(member);
    } else {
      member.isAuthorizedIssuer = true;
      if (!member.roles.includes('hr')) member.roles.push('hr');
    }

    const authRecord = {
      id: `auth-${Date.now()}`,
      organizationId: user.organizationId!,
      userId: member.id,
      issuerName: member.name,
      issuerEmail: member.email,
      roleTitle: roleTitle?.trim() || 'Authorized HR Signatory',
      keyId: activeKey.keyId,
      status: 'active' as const,
      authorizedAt: new Date().toISOString(),
    };
    db.issuerAuthorizations.unshift(authRecord);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'ISSUER_AUTHORIZED',
      resourceType: 'issuer_authorization',
      resourceId: authRecord.id,
      detail: `Authorized ${member.name} (${member.email}) to sign offers under key ${activeKey.keyId}.`,
    });
    persistAll();
    res.status(201).json(authRecord);
  });

  app.patch('/api/company/issuers/:id/status', requireAuth, requireRole(['company_admin', 'platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const record = db.issuerAuthorizations.find((a) => a.id === req.params.id);
    if (!record) {
      res.status(404).json({ error: 'Issuer authorization not found.' });
      return;
    }
    if (req.activeRole === 'company_admin' && record.organizationId !== user.organizationId) {
      res.status(403).json({ error: 'Cross-organization authorization change forbidden.' });
      return;
    }
    const { status } = req.body as { status: 'active' | 'revoked' | 'suspended' };
    record.status = status;
    const member = db.users.find((u) => u.id === record.userId);
    if (member) {
      member.isAuthorizedIssuer = status === 'active';
    }
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'ISSUER_STATUS_UPDATED',
      resourceType: 'issuer_authorization',
      resourceId: record.id,
      detail: `Updated issuer ${record.issuerName} status to ${status}.`,
    });
    persistAll();
    res.json(record);
  });

  app.post('/api/company/keys/rotate', requireAuth, requireRole(['company_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const orgId = user.organizationId!;

    for (const k of db.publicSigningKeys) {
      if (k.organizationId === orgId && k.status === 'active') {
        k.status = 'rotated';
      }
    }

    const kp = generateEcdsaP256KeyPair();
    const newKeyId = `key-${orgId.replace('org-', '')}-p256-${Date.now()}`;
    vault.issuerPrivateKeys[newKeyId] = kp.privateKeyPem;
    const publicRecord = {
      keyId: newKeyId,
      organizationId: orgId,
      algorithm: 'ECDSA-P256-SHA256' as const,
      publicKeyPem: kp.publicKeyPem,
      fingerprint: kp.fingerprint,
      status: 'active' as const,
      createdAt: new Date().toISOString(),
    };
    db.publicSigningKeys.unshift(publicRecord);

    // Update active issuer authorizations to sign with new key
    for (const auth of db.issuerAuthorizations) {
      if (auth.organizationId === orgId && auth.status === 'active') {
        auth.keyId = newKeyId;
      }
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'SIGNING_KEY_ROTATED',
      resourceType: 'signing_key',
      resourceId: newKeyId,
      detail: `Rotated ECDSA P-256 signing key to ${newKeyId} (fingerprint ${kp.fingerprint}). Private key retained strictly in server KMS vault.`,
    });
    persistAll();
    res.status(201).json(publicRecord);
  });

  // ==========================================
  // PLATFORM ADMIN: GOVERNANCE, FRAUD & APPEALS
  // ==========================================

  app.post('/api/admin/organizations/:id/review', requireAuth, requireRole(['platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const org = db.organizations.find((o) => o.id === req.params.id);
    if (!org) {
      res.status(404).json({ error: 'Organization not found.' });
      return;
    }
    const { status, reviewReason } = req.body as {
      status: 'verified' | 'rejected' | 'suspended';
      reviewReason?: string;
    };
    if (!reviewReason?.trim()) {
      res.status(400).json({ error: 'Review reason is required for audit compliance.' });
      return;
    }
    org.status = status;
    org.reviewReason = reviewReason.trim();

    if (status === 'verified') {
      const hasKey = db.publicSigningKeys.some(
        (k) => k.organizationId === org.id && k.status === 'active'
      );
      if (!hasKey) {
        const kp = generateEcdsaP256KeyPair();
        const keyId = `key-${org.id.replace('org-', '')}-p256-${Date.now()}`;
        vault.issuerPrivateKeys[keyId] = kp.privateKeyPem;
        db.publicSigningKeys.unshift({
          keyId,
          organizationId: org.id,
          algorithm: 'ECDSA-P256-SHA256',
          publicKeyPem: kp.publicKeyPem,
          fingerprint: kp.fingerprint,
          status: 'active',
          createdAt: new Date().toISOString(),
        });
      }
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'ORGANIZATION_REVIEWED',
      resourceType: 'organization',
      resourceId: org.id,
      detail: `Organization "${org.name}" marked ${status}. Reason: ${reviewReason.trim()}`,
    });
    persistAll();
    res.json(org);
  });

  app.post('/api/fraud-reports', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const { targetType, targetId, targetLabel, relatedOfferCode, integrityCaseId, reasonSummary, evidenceDetails } =
      req.body as {
        targetType?: 'offer_document' | 'organization' | 'candidate' | 'hr_member';
        targetId?: string;
        targetLabel?: string;
        relatedOfferCode?: string;
        integrityCaseId?: string;
        reasonSummary?: string;
        evidenceDetails?: string;
      };
    if (!targetLabel?.trim() || !reasonSummary?.trim()) {
      res.status(400).json({ error: 'Target label and reason summary are required.' });
      return;
    }
    const report = {
      id: `fr-${Date.now()}`,
      reporterId: user.id,
      reporterName: user.name,
      targetType: targetType || 'offer_document',
      targetId: targetId || `ref-${Date.now()}`,
      targetLabel: targetLabel.trim(),
      relatedOfferCode: relatedOfferCode?.trim(),
      integrityCaseId,
      reasonSummary: reasonSummary.trim(),
      evidenceDetails: evidenceDetails?.trim() || 'Submitted via OFRION Portal.',
      status: 'submitted' as const,
      investigationNotes: [
        `${new Date().toISOString().slice(0, 10)}: Report logged by ${user.name}. Pending human investigation.`,
      ],
      createdAt: new Date().toISOString(),
    };
    db.fraudReports.unshift(report);
    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'FRAUD_REPORT_SUBMITTED',
      resourceType: 'fraud_report',
      resourceId: report.id,
      detail: `Submitted report on "${report.targetLabel}": ${report.reasonSummary}`,
    });
    persistAll();
    res.status(201).json(report);
  });

  app.post('/api/admin/fraud-reports/:id/decide', requireAuth, requireRole(['platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const report = db.fraudReports.find((f) => f.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Fraud report not found.' });
      return;
    }
    const { status, decisionRationale, addToRestrictedBlacklist } = req.body as {
      status: 'under_investigation' | 'substantiated' | 'dismissed';
      decisionRationale?: string;
      addToRestrictedBlacklist?: boolean;
    };
    if (!decisionRationale?.trim()) {
      res.status(400).json({ error: 'Decision rationale is required.' });
      return;
    }
    report.status = status;
    report.assignedReviewerName = user.name;
    report.decisionRationale = decisionRationale.trim();
    report.investigationNotes.push(
      `${new Date().toISOString().slice(0, 10)} (${user.name}): Marked ${status} — ${decisionRationale.trim()}`
    );

    if (status === 'substantiated' && addToRestrictedBlacklist) {
      const blId = `bl-${Date.now()}`;
      report.blacklistedRecordId = blId;
      db.blacklistRecords.unshift({
        id: blId,
        entityType: report.targetType === 'organization' ? 'organization' : report.targetType === 'hr_member' ? 'hr_member' : 'candidate',
        entityId: report.targetId,
        entityName: report.targetLabel,
        fraudReportId: report.id,
        authorizedByAdminName: user.name,
        evidenceSummary: report.evidenceDetails,
        decisionExplanation: decisionRationale.trim(),
        status: 'active_restriction',
        appeals: [],
        createdAt: new Date().toISOString(),
        nextReviewDate: '2027-03-01',
      });
    }

    recordAudit({
      actor: user,
      role: req.activeRole!,
      action: 'FRAUD_INVESTIGATION_DECIDED',
      resourceType: 'fraud_report',
      resourceId: report.id,
      detail: `Marked ${status}${addToRestrictedBlacklist ? ' + Restricted Blacklist entry authorized' : ''}.`,
    });
    persistAll();
    res.json(report);
  });

  app.post('/api/admin/blacklist/:id/appeal', requireAuth, (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const bl = db.blacklistRecords.find((b) => b.id === req.params.id);
    if (!bl) {
      res.status(404).json({ error: 'Restricted record not found.' });
      return;
    }
    const { explanation, supportingEvidence, action, appealId, resolutionNote } = req.body as {
      explanation?: string;
      supportingEvidence?: string;
      action?: 'submit' | 'uphold' | 'overturn';
      appealId?: string;
      resolutionNote?: string;
    };

    if (action === 'uphold' || action === 'overturn') {
      if (req.activeRole !== 'platform_admin') {
        res.status(403).json({ error: 'Only Platform Administrators can resolve appeals.' });
        return;
      }
      const appeal = bl.appeals.find((a) => a.id === appealId);
      if (!appeal) {
        res.status(404).json({ error: 'Appeal entry not found.' });
        return;
      }
      appeal.status = action === 'overturn' ? 'overturned' : 'upheld';
      appeal.resolutionNote = resolutionNote?.trim() || `Appeal ${appeal.status} by ${user.name}.`;
      appeal.resolvedAt = new Date().toISOString();
      bl.status = action === 'overturn' ? 'lifted_after_appeal' : 'active_restriction';
      recordAudit({
        actor: user,
        role: req.activeRole!,
        action: 'BLACKLIST_APPEAL_RESOLVED',
        resourceType: 'blacklist',
        resourceId: bl.id,
        detail: `Appeal ${appeal.status} for "${bl.entityName}".`,
      });
      persistAll();
      res.json(bl);
      return;
    }

    if (!explanation?.trim()) {
      res.status(400).json({ error: 'Appeal explanation is required.' });
      return;
    }
    bl.status = 'under_appeal';
    bl.appeals.push({
      id: `app-${Date.now()}`,
      appellantName: user.name,
      explanation: explanation.trim(),
      supportingEvidence: supportingEvidence?.trim() || 'Submitted for review',
      status: 'pending_review',
      submittedAt: new Date().toISOString(),
    });
    persistAll();
    res.json(bl);
  });

  // ==========================================
  // VITE MIDDLEWARE (DEV) OR STATIC DIST (PROD)
  // ==========================================

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OFRION server running at http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start OFRION server:', err);
  process.exit(1);
});
