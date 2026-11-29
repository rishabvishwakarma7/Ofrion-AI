import crypto from 'node:crypto';
import type {
  ClaimKey,
  LedgerBlock,
  OfferProofPresentation,
  SignedOfferCredential,
} from '../types/offertrust';

export interface EcKeyPair {
  publicKeyPem: string;
  privateKeyPem: string;
  fingerprint: string;
}

export function sha256Hex(input: string | Buffer): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

export function generateEcdsaP256KeyPair(): EcKeyPair {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', {
    namedCurve: 'prime256v1',
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });
  return {
    publicKeyPem: publicKey,
    privateKeyPem: privateKey,
    fingerprint: sha256Hex(publicKey).slice(0, 16),
  };
}

export function signCanonicalPayload(payload: unknown, privateKeyPem: string): string {
  const canonical = JSON.stringify(payload);
  const signer = crypto.createSign('SHA256');
  signer.update(canonical);
  signer.end();
  return signer.sign(privateKeyPem, 'base64');
}

export function verifyCanonicalSignature(
  payload: unknown,
  signatureBase64: string,
  publicKeyPem: string
): boolean {
  try {
    const canonical = JSON.stringify(payload);
    const verifier = crypto.createVerify('SHA256');
    verifier.update(canonical);
    verifier.end();
    return verifier.verify(publicKeyPem, signatureBase64, 'base64');
  } catch {
    return false;
  }
}

export function computeClaimDigest(salt: string, key: ClaimKey, value: string | boolean): string {
  return sha256Hex(JSON.stringify([salt, key, value]));
}

export interface IssueCredentialParams {
  id: string;
  offerId: string;
  offerCode: string;
  issuerOrgId: string;
  issuerName: string;
  issuerKeyId: string;
  issuerPrivateKeyPem: string;
  holderUserId: string;
  holderPublicKeyPem: string;
  claims: Record<ClaimKey, string | boolean>;
  issuedAt?: string;
  expiresAt?: string;
}

export function issueSelectiveDisclosureCredential(
  params: IssueCredentialParams
): SignedOfferCredential {
  const issuedAt = params.issuedAt ?? new Date().toISOString();
  const expiresAt =
    params.expiresAt ??
    new Date(Date.now() + 180 * 24 * 60 * 60 * 1000).toISOString();

  const keys = Object.keys(params.claims) as ClaimKey[];
  const disclosures = {} as Record<ClaimKey, { salt: string; key: ClaimKey; value: string | boolean }>;
  const claimDigests = {} as Record<ClaimKey, string>;

  for (const key of keys) {
    const salt = crypto.randomBytes(12).toString('hex');
    const value = params.claims[key];
    disclosures[key] = { salt, key, value };
    claimDigests[key] = computeClaimDigest(salt, key, value);
  }

  const signedPayload = {
    credentialUrn: `urn:ofrion:vc:${params.offerCode}:${params.id}`,
    offerId: params.offerId,
    offerCode: params.offerCode,
    issuerOrgId: params.issuerOrgId,
    issuerName: params.issuerName,
    issuerKeyId: params.issuerKeyId,
    holderUserId: params.holderUserId,
    holderPublicKeyPem: params.holderPublicKeyPem,
    issuedAt,
    expiresAt,
    claimDigests,
  };

  const payloadDigestHex = sha256Hex(JSON.stringify(signedPayload));
  const issuerSignatureBase64 = signCanonicalPayload(
    signedPayload,
    params.issuerPrivateKeyPem
  );

  return {
    id: params.id,
    credentialUrn: signedPayload.credentialUrn,
    offerId: params.offerId,
    offerCode: params.offerCode,
    issuerOrgId: params.issuerOrgId,
    issuerName: params.issuerName,
    issuerKeyId: params.issuerKeyId,
    holderUserId: params.holderUserId,
    holderPublicKeyPem: params.holderPublicKeyPem,
    status: 'Active',
    issuedAt,
    expiresAt,
    claims: params.claims,
    claimDigests,
    disclosures,
    issuerSignatureBase64,
    payloadDigestHex,
  };
}

export interface CreatePresentationParams {
  presentationId: string;
  requestId: string;
  credential: SignedOfferCredential;
  selectedClaims: ClaimKey[];
  holderPrivateKeyPem: string;
  verifierOrgId: string;
  verifierOrgName: string;
  challenge: string;
  expiryMinutes?: number;
}

export function createHolderBoundPresentation(
  params: CreatePresentationParams
): OfferProofPresentation {
  const allClaims = Object.keys(params.credential.claims) as ClaimKey[];
  const uniqueSelected = Array.from(new Set(params.selectedClaims)).filter((k) =>
    allClaims.includes(k)
  );
  const hiddenClaimKeys = allClaims.filter((k) => !uniqueSelected.includes(k));

  const disclosures: Partial<
    Record<ClaimKey, { salt: string; key: ClaimKey; value: string | boolean }>
  > = {};
  for (const key of uniqueSelected) {
    disclosures[key] = params.credential.disclosures[key];
  }

  const createdAt = new Date().toISOString();
  const expiresAt = new Date(
    Date.now() + (params.expiryMinutes ?? 1440) * 60 * 1000
  ).toISOString();

  const holderBindingPayload = {
    presentationId: params.presentationId,
    credentialId: params.credential.id,
    credentialUrn: params.credential.credentialUrn,
    verifierOrgId: params.verifierOrgId,
    challenge: params.challenge,
    disclosedKeys: uniqueSelected,
    createdAt,
    expiresAt,
  };

  const holderBindingSignatureBase64 = signCanonicalPayload(
    holderBindingPayload,
    params.holderPrivateKeyPem
  );

  return {
    id: params.presentationId,
    requestId: params.requestId,
    credentialId: params.credential.id,
    offerCode: params.credential.offerCode,
    holderUserId: params.credential.holderUserId,
    holderPublicKeyPem: params.credential.holderPublicKeyPem,
    verifierOrgId: params.verifierOrgId,
    verifierOrgName: params.verifierOrgName,
    challenge: params.challenge,
    disclosedKeys: uniqueSelected,
    disclosures,
    hiddenClaimKeys,
    holderBindingSignatureBase64,
    createdAt,
    expiresAt,
    revoked: false,
  };
}

export interface VerifyPresentationParams {
  presentation: OfferProofPresentation;
  credential: SignedOfferCredential;
  issuerPublicKeyPem: string;
  issuerKeyActive: boolean;
  expectedChallenge: string;
  expectedVerifierOrgId: string;
  nowIso?: string;
}

export function verifyOfferPresentation(params: VerifyPresentationParams): {
  valid: boolean;
  checks: {
    issuerSignatureValid: boolean;
    issuerKeyActive: boolean;
    claimDigestsValid: boolean;
    holderBindingValid: boolean;
    challengeAndAudienceValid: boolean;
    notExpired: boolean;
    credentialStatusActive: boolean;
  };
  disclosedClaims: Partial<Record<ClaimKey, string | boolean>>;
  summary: string;
} {
  const { presentation, credential } = params;

  const signedPayload = {
    credentialUrn: credential.credentialUrn,
    offerId: credential.offerId,
    offerCode: credential.offerCode,
    issuerOrgId: credential.issuerOrgId,
    issuerName: credential.issuerName,
    issuerKeyId: credential.issuerKeyId,
    holderUserId: credential.holderUserId,
    holderPublicKeyPem: credential.holderPublicKeyPem,
    issuedAt: credential.issuedAt,
    expiresAt: credential.expiresAt,
    claimDigests: credential.claimDigests,
  };

  const issuerSignatureValid = verifyCanonicalSignature(
    signedPayload,
    credential.issuerSignatureBase64,
    params.issuerPublicKeyPem
  );

  let claimDigestsValid = presentation.disclosedKeys.length > 0;
  const disclosedClaims: Partial<Record<ClaimKey, string | boolean>> = {};
  for (const key of presentation.disclosedKeys) {
    const disc = presentation.disclosures[key];
    if (!disc || disc.key !== key) {
      claimDigestsValid = false;
      continue;
    }
    const recomputed = computeClaimDigest(disc.salt, disc.key, disc.value);
    if (recomputed !== credential.claimDigests[key]) {
      claimDigestsValid = false;
    } else {
      disclosedClaims[key] = disc.value;
    }
  }

  const holderBindingPayload = {
    presentationId: presentation.id,
    credentialId: credential.id,
    credentialUrn: credential.credentialUrn,
    verifierOrgId: presentation.verifierOrgId,
    challenge: presentation.challenge,
    disclosedKeys: presentation.disclosedKeys,
    createdAt: presentation.createdAt,
    expiresAt: presentation.expiresAt,
  };

  const holderBindingValid = verifyCanonicalSignature(
    holderBindingPayload,
    presentation.holderBindingSignatureBase64,
    credential.holderPublicKeyPem
  );

  const challengeAndAudienceValid =
    presentation.challenge === params.expectedChallenge &&
    presentation.verifierOrgId === params.expectedVerifierOrgId;

  const nowMs = Date.parse(params.nowIso ?? new Date().toISOString());
  const notExpired =
    Date.parse(presentation.expiresAt) > nowMs &&
    Date.parse(credential.expiresAt) > nowMs;

  const credentialStatusActive =
    credential.status === 'Active' && !presentation.revoked;

  const valid =
    issuerSignatureValid &&
    params.issuerKeyActive &&
    claimDigestsValid &&
    holderBindingValid &&
    challengeAndAudienceValid &&
    notExpired &&
    credentialStatusActive;

  let summary = 'All cryptographic issuer, selective-disclosure, and holder-binding checks passed.';
  if (!valid) {
    if (!credentialStatusActive) {
      summary = `Credential or presentation is no longer active (credential status: ${credential.status}${presentation.revoked ? ', presentation revoked' : ''}).`;
    } else if (!issuerSignatureValid || !params.issuerKeyActive) {
      summary = 'Issuer ECDSA signature or public key validity check failed.';
    } else if (!claimDigestsValid) {
      summary = 'One or more disclosed claim salts did not match signed credential digests.';
    } else if (!holderBindingValid) {
      summary = 'Candidate holder key-binding signature verification failed.';
    } else if (!challengeAndAudienceValid) {
      summary = 'Verifier challenge or audience organization mismatch detected.';
    } else if (!notExpired) {
      summary = 'Presentation or credential has expired.';
    }
  }

  return {
    valid,
    checks: {
      issuerSignatureValid,
      issuerKeyActive: params.issuerKeyActive,
      claimDigestsValid,
      holderBindingValid,
      challengeAndAudienceValid,
      notExpired,
      credentialStatusActive,
    },
    disclosedClaims,
    summary,
  };
}

export const GENESIS_PREVIOUS_HASH = '0'.repeat(64);

export function computeLedgerBlockHash(input: {
  blockIndex: number;
  timestamp: string;
  eventType: LedgerBlock['eventType'];
  summary: string;
  actorName: string;
  resourceId: string;
  payloadHash: string;
  previousHash: string;
}): string {
  return sha256Hex(
    JSON.stringify([
      input.blockIndex,
      input.timestamp,
      input.eventType,
      input.summary,
      input.actorName,
      input.resourceId,
      input.payloadHash,
      input.previousHash,
    ])
  );
}

export function appendLedgerBlock(
  chain: LedgerBlock[],
  params: {
    eventType: LedgerBlock['eventType'];
    summary: string;
    actorName: string;
    resourceId: string;
    payload: unknown;
    timestamp?: string;
  }
): LedgerBlock {
  const prev = chain[chain.length - 1];
  const blockIndex = prev ? prev.blockIndex + 1 : 0;
  const previousHash = prev ? prev.blockHash : GENESIS_PREVIOUS_HASH;
  const timestamp = params.timestamp ?? new Date().toISOString();
  const payloadHash = sha256Hex(JSON.stringify(params.payload));
  const blockHash = computeLedgerBlockHash({
    blockIndex,
    timestamp,
    eventType: params.eventType,
    summary: params.summary,
    actorName: params.actorName,
    resourceId: params.resourceId,
    payloadHash,
    previousHash,
  });

  return {
    blockIndex,
    timestamp,
    eventType: params.eventType,
    summary: params.summary,
    actorName: params.actorName,
    resourceId: params.resourceId,
    payloadHash,
    previousHash,
    blockHash,
  };
}

export function verifyLedgerChain(chain: LedgerBlock[]): {
  valid: boolean;
  checkedBlocks: number;
  brokenAtIndex?: number;
} {
  if (chain.length === 0) {
    return { valid: true, checkedBlocks: 0 };
  }
  for (let i = 0; i < chain.length; i++) {
    const block = chain[i];
    const expectedPrev = i === 0 ? GENESIS_PREVIOUS_HASH : chain[i - 1].blockHash;
    if (block.blockIndex !== i || block.previousHash !== expectedPrev) {
      return { valid: false, checkedBlocks: i + 1, brokenAtIndex: i };
    }
    const recomputed = computeLedgerBlockHash({
      blockIndex: block.blockIndex,
      timestamp: block.timestamp,
      eventType: block.eventType,
      summary: block.summary,
      actorName: block.actorName,
      resourceId: block.resourceId,
      payloadHash: block.payloadHash,
      previousHash: block.previousHash,
    });
    if (recomputed !== block.blockHash) {
      return { valid: false, checkedBlocks: i + 1, brokenAtIndex: i };
    }
  }
  return { valid: true, checkedBlocks: chain.length };
}

