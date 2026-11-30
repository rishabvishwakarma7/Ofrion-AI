import type { Express } from 'express';
import { generateEcdsaP256KeyPair } from '../../lib/cryptoTrust.ts';
import { isValidEnumValue } from '../../lib/offerTrustValidation.ts';
import type { SlidingWindowRateLimiter } from '../../lib/rateLimiter';
import {
  applyRateLimit,
  type AuthedRequest,
  parsePositiveInt,
  recordAudit,
  requireAuth,
  requireRole,
} from '../context.ts';
import { getDb, getVault, persistAll } from '../store.ts';

export function registerAdminAndGovernanceRoutes(
  app: Express,
  deps: { sensitiveActionLimiter: SlidingWindowRateLimiter }
): void {
  const { sensitiveActionLimiter } = deps;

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
    const { status } = req.body as { status?: 'active' | 'revoked' | 'suspended' };
    if (!isValidEnumValue(status, ['active', 'revoked', 'suspended'])) {
      res.status(400).json({ error: 'Issuer status must be active, suspended, or revoked.' });
      return;
    }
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

  app.get('/api/audit-events', requireAuth, (req: AuthedRequest, res) => {
    const db = getDb();
    const page = parsePositiveInt(req.query.page, 1, 1, 1000);
    const pageSize = parsePositiveInt(req.query.pageSize, 20, 1, 50);
    const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
    const action = typeof req.query.action === 'string' ? req.query.action.trim() : '';

    let events = db.auditEvents;
    if (action && action !== 'all') {
      events = events.filter((ev) => ev.action === action);
    }
    if (q) {
      events = events.filter(
        (ev) =>
          ev.action.toLowerCase().includes(q) ||
          ev.detail.toLowerCase().includes(q) ||
          ev.actorName.toLowerCase().includes(q) ||
          ev.resourceId.toLowerCase().includes(q)
      );
    }
    const start = (page - 1) * pageSize;
    res.json({
      items: events.slice(start, start + pageSize),
      total: events.length,
      page,
      pageSize,
    });
  });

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
      status?: 'verified' | 'rejected' | 'suspended';
      reviewReason?: string;
    };
    if (!isValidEnumValue(status, ['verified', 'rejected', 'suspended'])) {
      res.status(400).json({ error: 'Organization review status must be verified, suspended, or rejected.' });
      return;
    }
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

  app.post(
    '/api/fraud-reports',
    requireAuth,
    applyRateLimit(sensitiveActionLimiter, 'fraud_reports'),
    (req: AuthedRequest, res) => {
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
      const resolvedTargetType = targetType || 'offer_document';
      if (
        !isValidEnumValue(resolvedTargetType, [
          'offer_document',
          'organization',
          'candidate',
          'hr_member',
        ])
      ) {
        res.status(400).json({ error: 'Invalid fraud report target category.' });
        return;
      }
      if (!targetLabel?.trim() || !reasonSummary?.trim()) {
        res.status(400).json({ error: 'Target label and reason summary are required.' });
        return;
      }
      const report = {
        id: `fr-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        reporterId: user.id,
        reporterName: user.name,
        targetType: resolvedTargetType,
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
    }
  );

  app.post('/api/admin/fraud-reports/:id/decide', requireAuth, requireRole(['platform_admin']), (req: AuthedRequest, res) => {
    const user = req.authUser!;
    const db = getDb();
    const report = db.fraudReports.find((f) => f.id === req.params.id);
    if (!report) {
      res.status(404).json({ error: 'Fraud report not found.' });
      return;
    }
    const { status, decisionRationale, addToRestrictedBlacklist } = req.body as {
      status?: 'under_investigation' | 'substantiated' | 'dismissed';
      decisionRationale?: string;
      addToRestrictedBlacklist?: boolean;
    };
    if (!isValidEnumValue(status, ['under_investigation', 'substantiated', 'dismissed'])) {
      res.status(400).json({ error: 'Fraud report decision must be under_investigation, substantiated, or dismissed.' });
      return;
    }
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
      const blId = `bl-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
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

    const resolvedAction = action || 'submit';
    if (!isValidEnumValue(resolvedAction, ['submit', 'uphold', 'overturn'])) {
      res.status(400).json({ error: 'Invalid appeal action.' });
      return;
    }

    if (resolvedAction === 'uphold' || resolvedAction === 'overturn') {
      if (req.activeRole !== 'platform_admin') {
        res.status(403).json({ error: 'Only Platform Administrators can resolve appeals.' });
        return;
      }
      const appeal = bl.appeals.find((a) => a.id === appealId);
      if (!appeal) {
        res.status(404).json({ error: 'Appeal entry not found.' });
        return;
      }
      if (appeal.status !== 'pending_review') {
        res.status(409).json({ error: 'This appeal has already been resolved.' });
        return;
      }
      appeal.status = resolvedAction === 'overturn' ? 'overturned' : 'upheld';
      appeal.resolutionNote = resolutionNote?.trim() || `Appeal ${appeal.status} by ${user.name}.`;
      appeal.resolvedAt = new Date().toISOString();
      bl.status = resolvedAction === 'overturn' ? 'lifted_after_appeal' : 'active_restriction';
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

    if (bl.status === 'lifted_after_appeal') {
      res.status(409).json({ error: 'Restriction has already been lifted after appeal.' });
      return;
    }
    if (!explanation?.trim()) {
      res.status(400).json({ error: 'Appeal explanation is required.' });
      return;
    }
    bl.status = 'under_appeal';
    bl.appeals.push({
      id: `app-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      appellantName: user.name,
      explanation: explanation.trim(),
      supportingEvidence: supportingEvidence?.trim() || 'Submitted for review',
      status: 'pending_review',
      submittedAt: new Date().toISOString(),
    });
    persistAll();
    res.json(bl);
  });
}
