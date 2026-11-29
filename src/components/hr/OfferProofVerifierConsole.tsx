import React, { useState } from 'react';
import { CheckCircle2, Lock, Send, ShieldCheck, XCircle } from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  ClaimKey,
  OfferProofPresentation,
  OfferProofRequest,
} from '../../types/offertrust';

interface OfferProofVerifierConsoleProps {
  candidateDirectory: { id: string; name: string; email: string; title: string }[];
  proofRequests: OfferProofRequest[];
  incomingPresentations: OfferProofPresentation[];
  onRequestCreated: (req: OfferProofRequest) => void;
  onPresentationVerified: (presId: string, result: OfferProofPresentation['verificationResult']) => void;
}

const ALL_CLAIMS: { key: ClaimKey; label: string }[] = [
  { key: 'offerExists', label: 'Offer Exists' },
  { key: 'offerStatus', label: 'Offer Status' },
  { key: 'issuerName', label: 'Issuer Organization' },
  { key: 'jobTitle', label: 'Job Title' },
  { key: 'issueDate', label: 'Issue Date' },
  { key: 'compensationBand', label: 'Compensation Band' },
  { key: 'exactCompensation', label: 'Exact Compensation' },
];

export const OfferProofVerifierConsole: React.FC<OfferProofVerifierConsoleProps> = ({
  candidateDirectory,
  proofRequests,
  incomingPresentations,
  onRequestCreated,
  onPresentationVerified,
}) => {
  const [candidateId, setCandidateId] = useState(candidateDirectory[0]?.id || '');
  const [purpose, setPurpose] = useState(
    'Verify active offer status and compensation band without requesting confidential PDF.'
  );
  const [requestedClaims, setRequestedClaims] = useState<ClaimKey[]>([
    'offerExists',
    'offerStatus',
    'issuerName',
    'jobTitle',
    'compensationBand',
  ]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [verifiedMap, setVerifiedMap] = useState<
    Record<string, Partial<Record<ClaimKey, string | boolean>>>
  >({});

  const toggleClaim = (key: ClaimKey) => {
    setRequestedClaims((prev) =>
      prev.includes(key) ? prev.filter((c) => c !== key) : [...prev, key]
    );
  };

  const handleCreateRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const created = await apiRequest<OfferProofRequest>('/api/offerproof/request', {
        method: 'POST',
        body: JSON.stringify({ candidateId, purpose, requestedClaims }),
      });
      onRequestCreated(created);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create verification request.');
    } finally {
      setBusy(false);
    }
  };

  const handleVerifyPresentation = async (presId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await apiRequest<{
        presentationId: string;
        verificationResult: OfferProofPresentation['verificationResult'];
        disclosedClaims: Partial<Record<ClaimKey, string | boolean>>;
      }>(`/api/offerproof/verify/${presId}`, {
        method: 'POST',
      });
      setVerifiedMap((prev) => ({ ...prev, [presId]: res.disclosedClaims }));
      onPresentationVerified(presId, res.verificationResult);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Cryptographic verification failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Request Selective Disclosure */}
        <form
          onSubmit={handleCreateRequest}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div>
            <h1 className="text-base font-bold text-slate-900">OfferProof Verifier Console</h1>
            <p className="mt-1 text-xs text-slate-600">
              Send a cryptographic challenge to a candidate requesting selective offer claims—no raw
              PDF transfer required.
            </p>
          </div>

          <div>
            <label htmlFor="vp-cand" className="block text-xs font-medium text-slate-700">
              Candidate
            </label>
            <select
              id="vp-cand"
              value={candidateId}
              onChange={(e) => setCandidateId(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
            >
              {candidateDirectory.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.email})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="vp-purpose" className="block text-xs font-medium text-slate-700">
              Verification Purpose
            </label>
            <textarea
              id="vp-purpose"
              rows={2}
              required
              value={purpose}
              onChange={(e) => setPurpose(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
            />
          </div>

          <div className="space-y-2">
            <p className="text-xs font-medium text-slate-700">Requested Credential Claims</p>
            <div className="grid grid-cols-2 gap-2">
              {ALL_CLAIMS.map((c) => (
                <label
                  key={c.key}
                  className="flex items-center gap-2 rounded-lg border border-slate-200 p-2 text-xs cursor-pointer"
                >
                  <input
                    type="checkbox"
                    checked={requestedClaims.includes(c.key)}
                    onChange={() => toggleClaim(c.key)}
                    className="rounded border-slate-300"
                  />
                  <span>{c.label}</span>
                </label>
              ))}
            </div>
          </div>

          <button
            type="submit"
            disabled={busy || requestedClaims.length === 0}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
          >
            <Send className="h-4 w-4" aria-hidden="true" />
            Send Challenge Request
          </button>

          <div className="border-t border-slate-100 pt-4 space-y-2">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              Outgoing Requests ({proofRequests.length})
            </p>
            {proofRequests.map((r) => (
              <div key={r.id} className="rounded-lg border border-slate-200 p-3 text-xs space-y-1">
                <div className="flex justify-between font-semibold">
                  <span>{r.candidateName}</span>
                  <span className="text-blue-700">{r.status}</span>
                </div>
                <p className="font-mono text-[11px] text-slate-500">Challenge: {r.challenge}</p>
              </div>
            ))}
          </div>
        </form>

        {/* Incoming Presentations & Cryptographic Verification */}
        <div className="lg:col-span-7 space-y-4">
          <h2 className="text-sm font-semibold text-slate-900">
            Incoming Candidate OfferProof Presentations ({incomingPresentations.length})
          </h2>

          {incomingPresentations.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              No presentations received yet. Switch to Candidate Portal (Aarav Mehta → Offer Passport
              & Proof) to disclose selected claims against a pending challenge.
            </div>
          ) : (
            incomingPresentations.map((pres) => {
              const vr = pres.verificationResult;
              const disclosed = verifiedMap[pres.id] || {};
              return (
                <div key={pres.id} className="rounded-xl border border-slate-200 bg-white p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                    <div>
                      <p className="font-mono text-xs text-slate-500">
                        {pres.offerCode} · Challenge: {pres.challenge}
                      </p>
                      <h3 className="mt-0.5 text-base font-bold text-slate-900">
                        Presentation {pres.id}
                      </h3>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleVerifyPresentation(pres.id)}
                      disabled={busy}
                      className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-4 py-2 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
                    >
                      <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                      Verify Cryptographic Proof
                    </button>
                  </div>

                  {/* Disclosed Claims */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 text-xs">
                    {pres.disclosedKeys.map((key) => (
                      <div key={key} className="rounded-lg border border-slate-200 bg-slate-50 p-3">
                        <p className="text-slate-500 font-medium">{key}</p>
                        <p className="mt-0.5 font-semibold text-slate-900">
                          {String(
                            disclosed[key] ?? pres.disclosures[key]?.value ?? 'Verified'
                          )}
                        </p>
                      </div>
                    ))}
                  </div>

                  {/* Hidden Claims Enforcement */}
                  {pres.hiddenClaimKeys.length > 0 && (
                    <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-600">
                      <Lock className="h-4 w-4 text-slate-500 shrink-0 mt-0.5" aria-hidden="true" />
                      <div>
                        <strong className="text-slate-800">Undisclosed Claims Redacted:</strong>{' '}
                        {pres.hiddenClaimKeys.join(', ')} — Cryptographic disclosures not shared by
                        candidate and cannot be inferred by verifier.
                      </div>
                    </div>
                  )}

                  {/* Cryptographic Verification Result */}
                  {vr && (
                    <div
                      className={`rounded-lg border p-4 text-xs space-y-2 ${
                        vr.valid
                          ? 'border-emerald-200 bg-emerald-50 text-emerald-900'
                          : 'border-red-200 bg-red-50 text-red-900'
                      }`}
                    >
                      <div className="flex items-center gap-2 font-bold">
                        {vr.valid ? (
                          <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
                        ) : (
                          <XCircle className="h-4 w-4" aria-hidden="true" />
                        )}
                        <span>{vr.valid ? 'CRYPTOGRAPHICALLY VERIFIED' : 'VERIFICATION FAILED'}</span>
                      </div>
                      <p>{vr.summary}</p>
                      <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 pt-2 text-[11px]">
                        <span>Issuer ECDSA: {vr.checks.issuerSignatureValid ? 'Pass' : 'Fail'}</span>
                        <span>Issuer Key Active: {vr.checks.issuerKeyActive ? 'Pass' : 'Fail'}</span>
                        <span>Claim Digests: {vr.checks.claimDigestsValid ? 'Pass' : 'Fail'}</span>
                        <span>Holder Binding: {vr.checks.holderBindingValid ? 'Pass' : 'Fail'}</span>
                        <span>Challenge/Aud: {vr.checks.challengeAndAudienceValid ? 'Pass' : 'Fail'}</span>
                        <span>Status Active: {vr.checks.credentialStatusActive ? 'Pass' : 'Fail'}</span>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
};
