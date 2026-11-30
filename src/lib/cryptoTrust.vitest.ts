import { describe, it, expect } from 'vitest';
import {
  appendLedgerBlock,
  computeClaimDigest,
  createHolderBoundPresentation,
  generateEcdsaP256KeyPair,
  issueSelectiveDisclosureCredential,
  sha256Hex,
  signCanonicalPayload,
  verifyCanonicalSignature,
  verifyLedgerChain,
  verifyOfferPresentation,
} from './cryptoTrust';
import type { LedgerBlock } from '../types/offertrust';

describe('cryptoTrust ECDSA P-256 selective disclosure & ledger', () => {
  it('generates ECDSA P-256 keys, signs, and verifies canonical JSON payloads', () => {
    const keys = generateEcdsaP256KeyPair();
    expect(keys.fingerprint).toHaveLength(16);

    const payload = { offerCode: 'OFF-1', ctc: 2200000 };
    const sig = signCanonicalPayload(payload, keys.privateKeyPem);
    expect(verifyCanonicalSignature(payload, sig, keys.publicKeyPem)).toBe(true);
    expect(verifyCanonicalSignature({ offerCode: 'OFF-1', ctc: 9900000 }, sig, keys.publicKeyPem)).toBe(
      false
    );
    expect(verifyCanonicalSignature(payload, sig, 'not-a-pem-key')).toBe(false);
  });

  it('issues selective disclosure credentials and verifies holder-bound presentations & failure states', () => {
    const issuerKeys = generateEcdsaP256KeyPair();
    const holderKeys = generateEcdsaP256KeyPair();
    const credential = issueSelectiveDisclosureCredential({
      id: 'cred-1',
      offerId: 'offer-1',
      offerCode: 'OFF-2026-ACME-4092',
      issuerOrgId: 'org-acme',
      issuerName: 'Acme FinTech',
      issuerKeyId: 'key-acme-v1',
      issuerPrivateKeyPem: issuerKeys.privateKeyPem,
      holderUserId: 'user-aarav',
      holderPublicKeyPem: holderKeys.publicKeyPem,
      claims: {
        offerExists: true,
        offerStatus: 'Offered · Issuer-confirmed',
        issuerName: 'Acme FinTech',
        jobTitle: 'Senior Frontend Engineer',
        issueDate: '2026-11-10',
        compensationBand: '₹20L–₹25L',
        exactCompensation: '₹22,00,000',
      },
    });

    const pres = createHolderBoundPresentation({
      presentationId: 'pres-1',
      requestId: 'req-1',
      credential,
      selectedClaims: ['offerExists', 'issuerName', 'compensationBand'],
      holderPrivateKeyPem: holderKeys.privateKeyPem,
      verifierOrgId: 'org-razoredge',
      verifierOrgName: 'RazorEdge Labs',
      challenge: 'nonce-12345',
      expiryMinutes: 60,
    });

    expect(pres.disclosedKeys).toEqual(['offerExists', 'issuerName', 'compensationBand']);
    expect(pres.hiddenClaimKeys).toContain('exactCompensation');

    const okResult = verifyOfferPresentation({
      presentation: pres,
      credential,
      issuerPublicKeyPem: issuerKeys.publicKeyPem,
      issuerKeyActive: true,
      expectedChallenge: 'nonce-12345',
      expectedVerifierOrgId: 'org-razoredge',
    });
    expect(okResult.valid).toBe(true);
    expect(okResult.disclosedClaims.compensationBand).toBe('₹20L–₹25L');

    // Wrong challenge -> challengeAndAudienceValid false
    const badChallenge = verifyOfferPresentation({
      presentation: pres,
      credential,
      issuerPublicKeyPem: issuerKeys.publicKeyPem,
      issuerKeyActive: true,
      expectedChallenge: 'wrong-nonce',
      expectedVerifierOrgId: 'org-razoredge',
    });
    expect(badChallenge.valid).toBe(false);
    expect(badChallenge.checks.challengeAndAudienceValid).toBe(false);

    // Revoked key / inactive issuer key
    const revokedKey = verifyOfferPresentation({
      presentation: pres,
      credential,
      issuerPublicKeyPem: issuerKeys.publicKeyPem,
      issuerKeyActive: false,
      expectedChallenge: 'nonce-12345',
      expectedVerifierOrgId: 'org-razoredge',
    });
    expect(revokedKey.valid).toBe(false);

    // Tampered claim disclosure value
    const tamperedPres = {
      ...pres,
      disclosures: {
        ...pres.disclosures,
        issuerName: {
          ...pres.disclosures.issuerName!,
          value: 'Fake Employer',
        },
      },
    };
    const tamperedCheck = verifyOfferPresentation({
      presentation: tamperedPres,
      credential,
      issuerPublicKeyPem: issuerKeys.publicKeyPem,
      issuerKeyActive: true,
      expectedChallenge: 'nonce-12345',
      expectedVerifierOrgId: 'org-razoredge',
    });
    expect(tamperedCheck.valid).toBe(false);
    expect(tamperedCheck.checks.claimDigestsValid).toBe(false);

    // Expired presentation
    const futureCheck = verifyOfferPresentation({
      presentation: pres,
      credential,
      issuerPublicKeyPem: issuerKeys.publicKeyPem,
      issuerKeyActive: true,
      expectedChallenge: 'nonce-12345',
      expectedVerifierOrgId: 'org-razoredge',
      nowIso: '2099-01-01T00:00:00.000Z',
    });
    expect(futureCheck.valid).toBe(false);
    expect(futureCheck.checks.notExpired).toBe(false);

    // Revoked presentation status
    const revokedPres = verifyOfferPresentation({
      presentation: { ...pres, revoked: true },
      credential,
      issuerPublicKeyPem: issuerKeys.publicKeyPem,
      issuerKeyActive: true,
      expectedChallenge: 'nonce-12345',
      expectedVerifierOrgId: 'org-razoredge',
    });
    expect(revokedPres.valid).toBe(false);
    expect(revokedPres.checks.credentialStatusActive).toBe(false);

    expect(computeClaimDigest('s1', 'offerExists', true)).toBe(
      sha256Hex(JSON.stringify(['s1', 'offerExists', true]))
    );
  });

  it('appends ledger blocks and detects tampered hash chains', () => {
    expect(verifyLedgerChain([])).toEqual({ valid: true, checkedBlocks: 0 });

    const chain: LedgerBlock[] = [];
    chain.push(
      appendLedgerBlock(chain, {
        eventType: 'OFFER_SIGNED',
        summary: 'Issued OFF-1',
        actorName: 'Priya',
        resourceId: 'offer-1',
        payload: { v: 1 },
      })
    );
    chain.push(
      appendLedgerBlock(chain, {
        eventType: 'OFFER_AMENDED',
        summary: 'Amended OFF-1',
        actorName: 'Priya',
        resourceId: 'offer-1',
        payload: { v: 2 },
      })
    );

    expect(verifyLedgerChain(chain)).toEqual({ valid: true, checkedBlocks: 2 });

    const brokenChain: LedgerBlock[] = [{ ...chain[0] }, { ...chain[1], summary: 'Tampered summary' }];
    const check = verifyLedgerChain(brokenChain);
    expect(check.valid).toBe(false);
    expect(check.brokenAtIndex).toBe(1);

    const brokenIndex: LedgerBlock[] = [{ ...chain[0], blockIndex: 9 }];
    expect(verifyLedgerChain(brokenIndex).valid).toBe(false);
  });
});
