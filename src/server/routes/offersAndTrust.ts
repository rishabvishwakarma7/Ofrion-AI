import crypto from 'node:crypto';
import type { Express } from 'express';
import {
  createHolderBoundPresentation,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  sha256Hex,
  signCanonicalPayload,
  verifyOfferPresentation,
} from '../../lib/cryptoTrust.ts';
import {
  parseStructuredOfferText,
  runOfferIntegrityComparison,
} from '../../lib/offerIntegrity.ts';
import {
  canTransitionOfferLifecycle,
  isValidEnumValue,
  OFFER_INTEGRITY_STATUSES,
  validateOfferUploadPayload,
} from '../../lib/offerTrustValidation.ts';
import type { SlidingWindowRateLimiter } from '../../lib/rateLimiter';
import {
  applyRateLimit,
  type AuthedRequest,
  computeCompensationBand,
  parsePositiveInt,
  recordAudit,
  requireAuth,
  requireRole,
  verifyHrOrgAccess,
} from '../context.ts';
import { extractOfferFieldsWithGemini } from '../geminiService.ts';
import { buildCanonicalOfferText } from '../seedData.ts';
import { getDb, getVault, persistAll } from '../store.ts';
import type {
  ClaimKey,
  EmploymentOffer,
  OfferIntegrityStatus,
  OfferLifecycleStatus,
} from '../../types/offertrust';

export function registerOffersAndTrustRoutes(
  app: Express,
  deps: { sensitiveActionLimiter: SlidingWindowRateLimiter }
): void {
  const { sensitiveActionLimiter } = deps;

  app.post(
    '/api/offers/issue',
    requireAuth,
    requireRole(['hr', 'company_admin']),
    applyRateLimit(sensitiveActionLimiter, 'offer_issue'),
    (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();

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

  app.post(
    '/api/offers/:id/amend',
    requireAuth,
    requireRole(['hr', 'company_admin']),
    applyRateLimit(sensitiveActionLimiter, 'offer_amend'),
    (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const vault = getVault();
    const access = verifyHrOrgAccess(db, user);
    if (!access.ok) {
      res.status(access.status).json({ error: access.error });
      return;
    }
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

  app.get('/api/offers', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const page = parsePositiveInt(req.query.page, 1, 1, 1000);
    const pageSize = parsePositiveInt(req.query.pageSize, 20, 1, 50);
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let scoped = db.offers;
    if (role === 'candidate') {
      scoped = scoped.filter((o) => o.candidateId === user.id);
    } else if (role === 'hr' || role === 'company_admin') {
      scoped = scoped.filter((o) => o.organizationId === user.organizationId);
    }
    if (statusFilter && statusFilter !== 'all') {
      scoped = scoped.filter(
        (o) => o.lifecycleStatus === statusFilter || o.integrityStatus === statusFilter
      );
    }
    if (q) {
      scoped = scoped.filter(
        (o) =>
          o.offerCode.toLowerCase().includes(q) ||
          o.candidateName.toLowerCase().includes(q) ||
          o.jobTitle.toLowerCase().includes(q) ||
          o.organizationName.toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: scoped.slice(start, start + pageSize),
      total: scoped.length,
      page,
      pageSize,
    });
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

    const transition = canTransitionOfferLifecycle(
      offer.lifecycleStatus,
      status,
      req.activeRole!,
      offer.validUntil
    );
    if (!transition.allowed) {
      res.status(transition.statusCode).json({ error: transition.reason });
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

  app.get('/api/integrity-cases', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const user = req.authUser!;
    const role = req.activeRole!;
    const page = parsePositiveInt(req.query.page, 1, 1, 1000);
    const pageSize = parsePositiveInt(req.query.pageSize, 20, 1, 50);
    const statusFilter = typeof req.query.status === 'string' ? req.query.status.trim() : '';
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';

    let scoped = db.integrityCases;
    if (role === 'candidate') {
      scoped = scoped.filter((c) => c.submittedByUserId === user.id);
    } else if (role === 'hr' || role === 'company_admin') {
      scoped = scoped.filter(
        (c) => c.submittedByUserId === user.id || c.organizationId === user.organizationId
      );
    }
    if (statusFilter && statusFilter !== 'all') {
      scoped = scoped.filter((c) => c.recommendedOutcome === statusFilter);
    }
    if (q) {
      scoped = scoped.filter(
        (c) =>
          c.fileName.toLowerCase().includes(q) ||
          (c.matchedOfferCode || '').toLowerCase().includes(q) ||
          c.extractedFields.companyName.toLowerCase().includes(q) ||
          c.extractedFields.candidateName.toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: scoped.slice(start, start + pageSize),
      total: scoped.length,
      page,
      pageSize,
    });
  });

  app.post(
    '/api/offerintegrity/analyze',
    requireAuth,
    applyRateLimit(sensitiveActionLimiter, 'offerintegrity'),
    async (req: AuthedRequest, res) => {
      const user = req.authUser!;
      const db = getDb();
      const { fileName, textContent, pdfBase64, mimeType, useGeminiExtraction } = req.body as {
        fileName?: string;
        textContent?: string;
        pdfBase64?: string;
        mimeType?: string;
        useGeminiExtraction?: boolean;
      };

      const uploadCheck = validateOfferUploadPayload({
        fileName,
        textContent,
        pdfBase64,
        mimeType,
      });
      if (!uploadCheck.ok) {
        res.status(uploadCheck.statusCode).json({ error: uploadCheck.error });
        return;
      }

      let extracted = textContent?.trim()
        ? parseStructuredOfferText(textContent.trim(), uploadCheck.sanitizedFileName)
        : parseStructuredOfferText('', uploadCheck.sanitizedFileName);

      if (useGeminiExtraction || pdfBase64) {
        try {
          extracted = await extractOfferFieldsWithGemini({
            textContent: textContent?.trim(),
            pdfBase64: pdfBase64?.trim(),
            mimeType: uploadCheck.resolvedMimeType,
          });
        } catch {
          if (pdfBase64 && !textContent?.trim()) {
            res.status(502).json({
              error:
                'Gemini document extraction is temporarily unavailable. Paste the offer text or retry shortly.',
            });
            return;
          }
        }
      }

      const integrityCase = runOfferIntegrityComparison({
        caseId: `oic-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        submittedByUserId: user.id,
        submittedByName: user.name,
        fileName: uploadCheck.sanitizedFileName,
        rawBytesOrText: uploadCheck.rawBytesOrText,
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
    }
  );

  app.post('/api/offerintegrity/:id/decision', requireAuth, requireRole(['hr', 'company_admin', 'platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const item = db.integrityCases.find((c) => c.id === req.params.id);
    if (!item) {
      res.status(404).json({ error: 'Verification case not found.' });
      return;
    }
    if (
      req.activeRole !== 'platform_admin' &&
      item.organizationId &&
      item.organizationId !== user.organizationId &&
      item.submittedByUserId !== user.id
    ) {
      res.status(403).json({
        error: 'Access denied: you can only review integrity cases scoped to your organization.',
      });
      return;
    }
    const { decision, rationale } = req.body as {
      decision: OfferIntegrityStatus;
      rationale?: string;
    };
    if (!isValidEnumValue(decision, OFFER_INTEGRITY_STATUSES)) {
      res.status(400).json({ error: 'Invalid verification decision status.' });
      return;
    }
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

  app.post(
    '/api/offerproof/present',
    requireAuth,
    requireRole(['candidate']),
    applyRateLimit(sensitiveActionLimiter, 'offerproof_present'),
    (req: AuthedRequest, res) => {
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

  app.post(
    '/api/offerproof/verify/:presentationId',
    requireAuth,
    requireRole(['hr']),
    applyRateLimit(sensitiveActionLimiter, 'offerproof_verify'),
    (req: AuthedRequest, res) => {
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
      issuerKeyActive: issuerKey.status === 'active' || issuerKey.status === 'rotated',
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

    res.json({
      presentationId: pres.id,
      verificationResult: pres.verificationResult,
      disclosedClaims: result.disclosedClaims,
      hiddenClaimKeys: pres.hiddenClaimKeys,
    });
  });
}
