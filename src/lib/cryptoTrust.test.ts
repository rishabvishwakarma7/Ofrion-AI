import test from 'node:test';
import assert from 'node:assert/strict';
import {
  appendLedgerBlock,
  createHolderBoundPresentation,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  verifyLedgerChain,
  verifyOfferPresentation,
} from './cryptoTrust';

test('OfferProof issues ECDSA credential, reveals only selected claims, and verifies holder binding', () => {
  const issuerKeys = generateEcdsaP256KeyPair();
  const holderKeys = generateEcdsaP256KeyPair();

  const credential = issueSelectiveDisclosureCredential({
    id: 'cred-1',
    offerId: 'offer-1',
    offerCode: 'OFF-2026-ACME-4092',
    issuerOrgId: 'org-acme',
    issuerName: 'Acme FinTech India Pvt. Ltd.',
    issuerKeyId: 'key-acme-1',
    issuerPrivateKeyPem: issuerKeys.privateKeyPem,
    holderUserId: 'user-aarav',
    holderPublicKeyPem: holderKeys.publicKeyPem,
    claims: {
      offerExists: true,
      offerStatus: 'Offered',
      issuerName: 'Acme FinTech India Pvt. Ltd.',
      jobTitle: 'Senior Frontend Engineer',
      issueDate: '2026-11-10',
      compensationBand: '₹20L – ₹25L CTC Band',
      exactCompensation: '₹22,00,000 (Fixed ₹19,00,000 + Variable ₹2,00,000 + Bonus ₹1,00,000)',
    },
  });

  const presentation = createHolderBoundPresentation({
    presentationId: 'pres-1',
    requestId: 'req-1',
    credential,
    selectedClaims: ['offerExists', 'jobTitle', 'compensationBand'],
    holderPrivateKeyPem: holderKeys.privateKeyPem,
    verifierOrgId: 'org-razoredge',
    verifierOrgName: 'RazorEdge Labs',
    challenge: 'chal-987654',
    expiryMinutes: 60,
  });

  // Exact compensation must NOT be in disclosures
  assert.equal(presentation.disclosures.exactCompensation, undefined);
  assert.ok(presentation.hiddenClaimKeys.includes('exactCompensation'));

  const result = verifyOfferPresentation({
    presentation,
    credential,
    issuerPublicKeyPem: issuerKeys.publicKeyPem,
    issuerKeyActive: true,
    expectedChallenge: 'chal-987654',
    expectedVerifierOrgId: 'org-razoredge',
  });

  assert.equal(result.valid, true);
  assert.equal(result.disclosedClaims.compensationBand, '₹20L – ₹25L CTC Band');
  assert.equal(result.disclosedClaims.exactCompensation, undefined);
});

test('OfferProof rejects revoked credential, wrong challenge, or tampered claim', () => {
  const issuerKeys = generateEcdsaP256KeyPair();
  const holderKeys = generateEcdsaP256KeyPair();

  const credential = issueSelectiveDisclosureCredential({
    id: 'cred-2',
    offerId: 'offer-2',
    offerCode: 'OFF-2026-ACME-9999',
    issuerOrgId: 'org-acme',
    issuerName: 'Acme FinTech India Pvt. Ltd.',
    issuerKeyId: 'key-acme-1',
    issuerPrivateKeyPem: issuerKeys.privateKeyPem,
    holderUserId: 'user-aarav',
    holderPublicKeyPem: holderKeys.publicKeyPem,
    claims: {
      offerExists: true,
      offerStatus: 'Offered',
      issuerName: 'Acme FinTech India Pvt. Ltd.',
      jobTitle: 'Backend Engineer',
      issueDate: '2026-11-12',
      compensationBand: '₹18L – ₹22L CTC Band',
      exactCompensation: '₹19,50,000',
    },
  });

  const presentation = createHolderBoundPresentation({
    presentationId: 'pres-2',
    requestId: 'req-2',
    credential,
    selectedClaims: ['offerExists', 'compensationBand'],
    holderPrivateKeyPem: holderKeys.privateKeyPem,
    verifierOrgId: 'org-razoredge',
    verifierOrgName: 'RazorEdge Labs',
    challenge: 'chal-abc',
  });

  // 1. Challenge mismatch
  const wrongChallenge = verifyOfferPresentation({
    presentation,
    credential,
    issuerPublicKeyPem: issuerKeys.publicKeyPem,
    issuerKeyActive: true,
    expectedChallenge: 'chal-different',
    expectedVerifierOrgId: 'org-razoredge',
  });
  assert.equal(wrongChallenge.valid, false);
  assert.equal(wrongChallenge.checks.challengeAndAudienceValid, false);

  // 2. Tampered disclosure value
  const tamperedPresentation = {
    ...presentation,
    disclosures: {
      ...presentation.disclosures,
      compensationBand: {
        ...presentation.disclosures.compensationBand!,
        value: '₹45L – ₹50L CTC Band',
      },
    },
  };
  const tamperedResult = verifyOfferPresentation({
    presentation: tamperedPresentation,
    credential,
    issuerPublicKeyPem: issuerKeys.publicKeyPem,
    issuerKeyActive: true,
    expectedChallenge: 'chal-abc',
    expectedVerifierOrgId: 'org-razoredge',
  });
  assert.equal(tamperedResult.valid, false);
  assert.equal(tamperedResult.checks.claimDigestsValid, false);

  // 3. Revoked credential
  const revokedResult = verifyOfferPresentation({
    presentation,
    credential: { ...credential, status: 'Revoked' },
    issuerPublicKeyPem: issuerKeys.publicKeyPem,
    issuerKeyActive: true,
    expectedChallenge: 'chal-abc',
    expectedVerifierOrgId: 'org-razoredge',
  });
  assert.equal(revokedResult.valid, false);
  assert.equal(revokedResult.checks.credentialStatusActive, false);
});

test('Immutable verification ledger links SHA-256 blocks and detects any tampering', () => {
  const b0 = appendLedgerBlock([], {
    eventType: 'GENESIS',
    summary: 'OFRION root ledger anchored',
    actorName: 'OFRION Governance',
    resourceId: 'ofrion-root',
    payload: { network: 'ofrion-prod-seed' },
    timestamp: '2026-11-01T00:00:00.000Z',
  });
  const b1 = appendLedgerBlock([b0], {
    eventType: 'OFFER_SIGNED',
    summary: 'Signed OFF-2026-ACME-4092',
    actorName: 'Priya Nair',
    resourceId: 'OFF-2026-ACME-4092',
    payload: { ctcInr: 2200000, version: 2 },
    timestamp: '2026-11-10T09:00:00.000Z',
  });
  const chain = [b0, b1];
  const validCheck = verifyLedgerChain(chain);
  assert.equal(validCheck.valid, true);
  assert.equal(validCheck.checkedBlocks, 2);

  const tampered = [b0, { ...b1, summary: 'Signed OFF-2026-ACME-4092 (altered CTC)' }];
  const invalidCheck = verifyLedgerChain(tampered);
  assert.equal(invalidCheck.valid, false);
  assert.equal(invalidCheck.brokenAtIndex, 1);
});

