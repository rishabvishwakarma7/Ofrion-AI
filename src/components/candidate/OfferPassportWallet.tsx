import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  FileCheck2,
  GitCompare,
  KeyRound,
  Lock,
  ShieldAlert,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import {
  isOfferExpired,
  MAX_OFFER_UPLOAD_BYTES,
  toVerificationDisplayStatus,
} from '../../lib/offerTrustValidation';
import type {
  ClaimKey,
  EmploymentOffer,
  OfferIntegrityCase,
  OfferLifecycleStatus,
  OfferProofPresentation,
  OfferProofRequest,
  SignedOfferCredential,
} from '../../types/offertrust';

interface OfferPassportWalletProps {
  focusSection?: 'all' | 'integrity' | 'consent';
  offers: EmploymentOffer[];
  credentials: SignedOfferCredential[];
  proofRequests: OfferProofRequest[];
  proofPresentations: OfferProofPresentation[];
  integrityCases: OfferIntegrityCase[];
  onOfferUpdated: (offer: EmploymentOffer) => void;
  onIntegrityCaseAdded: (ic: OfferIntegrityCase) => void;
  onPresentationCreated: (pres: OfferProofPresentation, reqId: string) => void;
  onPresentationRevoked: (pres: OfferProofPresentation) => void;
}

const CLAIM_LABELS: Record<ClaimKey, string> = {
  offerExists: 'Offer Exists (Boolean Attestation)',
  offerStatus: 'Offer Lifecycle Status',
  issuerName: 'Issuing Organization Name',
  jobTitle: 'Job Title',
  issueDate: 'Offer Issue Date',
  compensationBand: 'Verified Compensation Band (₹5L Bracket)',
  exactCompensation: 'Exact CTC & Fixed/Variable Breakdown (Sensitive)',
};

export const OfferPassportWallet: React.FC<OfferPassportWalletProps> = ({
  focusSection = 'all',
  offers,
  credentials,
  proofRequests,
  proofPresentations,
  integrityCases,
  onOfferUpdated,
  onIntegrityCaseAdded,
  onPresentationCreated,
  onPresentationRevoked,
}) => {
  const [selectedOfferId, setSelectedOfferId] = useState(offers[0]?.id || '');
  const activeOffer = offers.find((o) => o.id === selectedOfferId) || offers[0];

  // OfferProof Selective Disclosure state
  const [activeRequestId, setActiveRequestId] = useState(
    proofRequests.find((r) => r.status === 'pending')?.id || proofRequests[0]?.id || ''
  );
  const activeRequest = proofRequests.find((r) => r.id === activeRequestId);
  const [selectedCredId, setSelectedCredId] = useState(
    credentials.find((c) => c.status === 'Active')?.id || credentials[0]?.id || ''
  );
  const [selectedClaims, setSelectedClaims] = useState<ClaimKey[]>([
    'offerExists',
    'offerStatus',
    'issuerName',
    'jobTitle',
    'compensationBand',
  ]);
  const [expiryMinutes, setExpiryMinutes] = useState(1440);
  const [proofBusy, setProofBusy] = useState(false);

  // External offer upload / OfferIntegrity self-check
  const [externalFileName, setExternalFileName] = useState('external-offer.txt');
  const [externalText, setExternalText] = useState('');
  const [scanBusy, setScanBusy] = useState(false);
  const [confirmRevokeId, setConfirmRevokeId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleLifecycle = async (offerId: string, status: OfferLifecycleStatus) => {
    setError(null);
    try {
      const updated = await apiRequest<EmploymentOffer>(`/api/offers/${offerId}/lifecycle`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
      });
      onOfferUpdated(updated);
      setSuccessMsg(`Updated offer lifecycle status to ${status}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update offer status.');
    }
  };

  const toggleClaim = (claim: ClaimKey) => {
    setSelectedClaims((prev) =>
      prev.includes(claim) ? prev.filter((c) => c !== claim) : [...prev, claim]
    );
  };

  const handleGenerateProof = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeRequestId || !selectedCredId) return;
    setProofBusy(true);
    setError(null);
    setSuccessMsg(null);
    try {
      const pres = await apiRequest<OfferProofPresentation>('/api/offerproof/present', {
        method: 'POST',
        body: JSON.stringify({
          requestId: activeRequestId,
          credentialId: selectedCredId,
          selectedClaims,
          expiryMinutes,
        }),
      });
      onPresentationCreated(pres, activeRequestId);
      setSuccessMsg(
        `Generated holder-bound OfferProof presentation (${pres.disclosedKeys.length} claims disclosed, ${pres.hiddenClaimKeys.length} kept private).`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to generate OfferProof.');
    } finally {
      setProofBusy(false);
    }
  };

  const handleRevokePresentation = async (presId: string) => {
    setError(null);
    try {
      const updated = await apiRequest<OfferProofPresentation>(
        `/api/offerproof/presentations/${presId}/revoke`,
        { method: 'POST' }
      );
      onPresentationRevoked(updated);
      setSuccessMsg('Revoked future access to this presentation.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to revoke presentation.');
    }
  };

  const handleExternalScan = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!externalText.trim()) return;
    setScanBusy(true);
    setError(null);
    try {
      const ic = await apiRequest<OfferIntegrityCase>('/api/offerintegrity/analyze', {
        method: 'POST',
        body: JSON.stringify({
          fileName: externalFileName,
          textContent: externalText,
          useGeminiExtraction: false,
        }),
      });
      onIntegrityCaseAdded(ic);
      setSuccessMsg(`OfferIntegrity completed scan: ${ic.recommendedOutcome}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offer scan failed.');
    } finally {
      setScanBusy(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (file.size > MAX_OFFER_UPLOAD_BYTES) {
      setError('Uploaded file exceeds the 5 MB maximum size limit.');
      e.target.value = '';
      return;
    }
    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isTxt = file.type === 'text/plain' || lowerName.endsWith('.txt');
    if (!isPdf && !isTxt) {
      setError('Unsupported file format. Please upload a .pdf or .txt document.');
      e.target.value = '';
      return;
    }
    setExternalFileName(file.name);
    try {
      if (isPdf) {
        const buf = await file.arrayBuffer();
        const bytes = new Uint8Array(buf);
        let binary = '';
        for (let i = 0; i < bytes.byteLength; i += 1) {
          binary += String.fromCharCode(bytes[i]);
        }
        const base64 = btoa(binary);
        setScanBusy(true);
        const ic = await apiRequest<OfferIntegrityCase>('/api/offerintegrity/analyze', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            pdfBase64: base64,
            mimeType: 'application/pdf',
            useGeminiExtraction: true,
          }),
        });
        onIntegrityCaseAdded(ic);
        setSuccessMsg(`Scanned PDF "${file.name}" (${ic.recommendedOutcome}).`);
      } else {
        const txt = await file.text();
        setExternalText(txt);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offer file extraction failed.');
    } finally {
      setScanBusy(false);
      e.target.value = '';
    }
  };

  const offerIntegrityScanner = (
    <form
      onSubmit={handleExternalScan}
      className="glass-panel rounded-2xl p-5 space-y-3"
    >
      <div className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">
            Detect Fake &amp; Duplicate Offer Letters
          </h2>
          <p className="text-[11px] text-slate-500">
            SHA-256 fingerprint check, duplicate submission scan &amp; issuer comparison
          </p>
        </div>
        <label className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0">
          <Upload className="h-3.5 w-3.5" aria-hidden="true" />
          Upload PDF/TXT
          <input type="file" accept=".pdf,.txt" onChange={handleFileUpload} className="sr-only" />
        </label>
      </div>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            setExternalFileName('suspicious-inflated-offer.txt');
            setExternalText(
              'Offer ID: OFF-2026-ACME-4092\nCompany: Acme FinTech India Pvt. Ltd.\nCandidate: Aarav Mehta\nRole: Senior Frontend Engineer\nTotal CTC: INR 29,50,000\nFixed Salary: INR 26,00,000'
            );
          }}
          className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
        >
          Load Altered CTC Sample
        </button>
      </div>
      <textarea
        rows={4}
        aria-label="Offer document text for fake and duplicate detection"
        value={externalText}
        onChange={(e) => setExternalText(e.target.value)}
        placeholder="Paste offer text or upload a PDF to detect fake, altered, or duplicate offers..."
        className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-mono"
      />
      <button
        type="submit"
        disabled={scanBusy || !externalText.trim()}
        className="w-full rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
      >
        {scanBusy ? 'Analyzing Document...' : 'Run Fake & Duplicate Offer Scan'}
      </button>
      {integrityCases.slice(0, 3).map((ic) => (
        <div key={ic.id} className="rounded-xl border border-slate-200/80 bg-white/85 p-3 text-xs space-y-1">
          <div className="flex justify-between font-semibold gap-2">
            <span className="truncate text-slate-900">{ic.fileName}</span>
            <span className={ic.recommendedOutcome === 'Record-matched' ? 'text-emerald-700' : 'text-amber-700'}>
              {ic.recommendedOutcome}
            </span>
          </div>
          {ic.duplicateDetected && (
            <p className="text-[11px] font-semibold text-amber-800">
              Duplicate Offer Alert: Matches an earlier submission or authoritative record
            </p>
          )}
          <p className="font-mono text-[11px] text-slate-500 truncate">
            SHA-256: {ic.uploadedSha256}
          </p>
        </div>
      ))}
    </form>
  );

  const consentWalletSection = (
    <div className="glass-panel rounded-2xl p-6 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-slate-100 pb-4">
        <div>
          <div className="flex items-center gap-2 text-xs font-semibold text-[#1e3a6e]">
            <KeyRound className="h-4 w-4" aria-hidden="true" />
            <span>Consent-Based Compensation Sharing (OfferProof)</span>
          </div>
          <h2 className="mt-1 text-lg font-bold text-slate-900">
            Share Verified Compensation Claims Without Sending Your Full PDF
          </h2>
        </div>
        <span className="text-xs text-slate-500">
          {credentials.filter((c) => c.status === 'Active').length} Active Issuer-Signed Credential(s)
        </span>
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Request Selector + Claim Toggles */}
        <form onSubmit={handleGenerateProof} className="lg:col-span-7 space-y-4">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="proof-req-select" className="block text-xs font-medium text-slate-700">
                Verifier Request
              </label>
              <select
                id="proof-req-select"
                value={activeRequestId}
                onChange={(e) => setActiveRequestId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                {proofRequests.map((r) => (
                  <option key={r.id} value={r.id}>
                    {r.verifierOrgName} ({r.status})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="proof-cred-select" className="block text-xs font-medium text-slate-700">
                Signed Credential
              </label>
              <select
                id="proof-cred-select"
                value={selectedCredId}
                onChange={(e) => setSelectedCredId(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium"
              >
                {credentials.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.offerCode} · {c.status}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {activeRequest && (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1">
              <p className="font-semibold text-slate-900">
                Requested by {activeRequest.verifierUserName} ({activeRequest.verifierOrgName})
              </p>
              <p className="text-slate-600">{activeRequest.purpose}</p>
              <p className="font-mono text-[11px] text-slate-500">
                Challenge: {activeRequest.challenge}
              </p>
            </div>
          )}

          <div className="space-y-2">
            <p className="text-xs font-semibold text-slate-900">
              Select Claims to Disclose (Unchecked claims remain cryptographically sealed)
            </p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              {(Object.keys(CLAIM_LABELS) as ClaimKey[]).map((key) => {
                const checked = selectedClaims.includes(key);
                return (
                  <label
                    key={key}
                    className={`flex items-start gap-2.5 rounded-lg border p-3 text-xs cursor-pointer ${
                      checked ? 'border-[#1e3a6e] bg-blue-50/40' : 'border-slate-200 bg-white'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={checked}
                      onChange={() => toggleClaim(key)}
                      className="mt-0.5 rounded border-slate-300"
                    />
                    <div>
                      <p className="font-medium text-slate-900">{CLAIM_LABELS[key]}</p>
                      {key === 'exactCompensation' && (
                        <p className="text-[11px] text-amber-700">
                          Leave unchecked to share only the ₹5L band
                        </p>
                      )}
                    </div>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-4 pt-2">
            <div className="flex items-center gap-2 text-xs">
              <label htmlFor="proof-expiry" className="text-slate-600">
                Presentation Expiry:
              </label>
              <select
                id="proof-expiry"
                value={expiryMinutes}
                onChange={(e) => setExpiryMinutes(Number(e.target.value))}
                className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value={60}>1 Hour</option>
                <option value={1440}>24 Hours</option>
                <option value={10080}>7 Days</option>
              </select>
            </div>

            <button
              type="submit"
              disabled={proofBusy || !activeRequestId || selectedClaims.length === 0}
              className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-semibold text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
            >
              <FileCheck2 className="h-4 w-4" aria-hidden="true" />
              {proofBusy ? 'Signing Holder Proof...' : 'Generate Bound OfferProof'}
            </button>
          </div>
        </form>

        {/* Shared Presentations & Privacy Notice */}
        <div className="lg:col-span-5 space-y-4">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Shared Presentations &amp; Consent History
          </h3>
          {proofPresentations.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-5 text-xs text-slate-500">
              No selective-disclosure presentations generated yet. Choose claims on the left to respond to {activeRequest?.verifierOrgName || 'a verifier'}.
            </div>
          ) : (
            <div className="space-y-3">
              {proofPresentations.map((pres) => (
                <div key={pres.id} className="rounded-lg border border-slate-200 bg-white p-4 text-xs space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-semibold text-slate-900">{pres.verifierOrgName}</span>
                    <span
                      className={`font-medium ${
                        pres.revoked
                          ? 'text-red-700'
                          : pres.verificationResult?.valid
                          ? 'text-emerald-700'
                          : 'text-[#1e3a6e]'
                      }`}
                    >
                      {pres.revoked
                        ? 'Revoked'
                        : pres.verificationResult?.valid
                        ? 'Verified by HR'
                        : 'Delivered'}
                    </span>
                  </div>
                  <p className="text-slate-600">
                    <strong>Disclosed:</strong> {pres.disclosedKeys.join(', ')}
                  </p>
                  <p className="text-slate-500">
                    <strong>Kept Private:</strong>{' '}
                    {pres.hiddenClaimKeys.length > 0 ? pres.hiddenClaimKeys.join(', ') : 'None'}
                  </p>
                  {!pres.revoked && confirmRevokeId !== pres.id && (
                    <button
                      type="button"
                      onClick={() => setConfirmRevokeId(pres.id)}
                      className="inline-flex items-center gap-1 text-red-700 font-medium hover:underline cursor-pointer"
                    >
                      <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
                      Revoke Future Access
                    </button>
                  )}
                  {!pres.revoked && confirmRevokeId === pres.id && (
                    <div className="rounded-lg border border-red-200 bg-red-50 p-2.5 space-y-2">
                      <p className="text-[11px] font-medium text-red-900">
                        Confirm revoking future verifier access to this OfferProof?
                      </p>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await handleRevokePresentation(pres.id);
                            setConfirmRevokeId(null);
                          }}
                          className="rounded bg-red-700 px-2.5 py-1 text-[11px] font-semibold text-white hover:bg-red-800 cursor-pointer"
                        >
                          Confirm Revoke
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmRevokeId(null)}
                          className="rounded border border-slate-300 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          <div className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50 p-3 text-[11px] text-slate-600">
            <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5 text-slate-500" aria-hidden="true" />
            <span>
              Revoking future access blocks subsequent cryptographic verification checks, though it
              cannot erase claims already viewed or recorded by an authorized verifier.
            </span>
          </div>
        </div>
      </div>
    </div>
  );

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}
      {successMsg && (
        <p
          role="status"
          className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          {successMsg}
        </p>
      )}

      {focusSection === 'integrity' && offerIntegrityScanner}
      {focusSection === 'consent' && consentWalletSection}

      {/* Section 1: Offer Passport & OfferChange Radar */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        <div className="lg:col-span-5 space-y-4">
          <div className="glass-panel rounded-2xl p-5 space-y-3">
            <h1 className="text-base font-bold text-slate-900">Candidate Offer Passport</h1>
            <p className="text-xs text-slate-600">
              Authoritative issuer-signed offers delivered directly to your verified account.
            </p>
            {offers.map((offer) => {
              const expired = isOfferExpired(offer.validUntil);
              const dispStatus = toVerificationDisplayStatus(offer.integrityStatus, offer.validUntil);
              return (
                <button
                  key={offer.id}
                  type="button"
                  onClick={() => setSelectedOfferId(offer.id)}
                  className={`w-full text-left rounded-lg border p-4 transition-colors cursor-pointer ${
                    activeOffer?.id === offer.id
                      ? 'border-[#1e3a6e] bg-blue-50/40'
                      : 'border-slate-200 bg-white hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-bold text-slate-900">{offer.organizationName}</span>
                    <span
                      className={`inline-flex items-center gap-1 text-xs font-semibold ${
                        expired ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {expired ? (
                        <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
                      ) : (
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                      )}
                      {dispStatus}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-slate-600">
                    {offer.jobTitle} · {offer.lifecycleStatus}
                  </p>
                  <p className="mt-1 font-mono text-[11px] text-slate-500 tabular-nums">
                    {offer.offerCode} · v{offer.currentVersion} · ₹{offer.totalCtcInr.toLocaleString('en-IN')}
                  </p>
                </button>
              );
            })}
          </div>

          {focusSection !== 'integrity' && offerIntegrityScanner}
        </div>

        {/* Right: Active Offer Details + OfferChange Radar */}
        <div className="lg:col-span-7 space-y-5">
          {activeOffer && (() => {
            const activeExpired = isOfferExpired(activeOffer.validUntil);
            const activeLifecycle = activeOffer.lifecycleStatus;
            return (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {activeOffer.organizationName} · {activeOffer.offerCode} · Valid until{' '}
                    <span className="font-mono">{activeOffer.validUntil}</span>
                  </p>
                  <div className="mt-1 flex flex-wrap items-center gap-2">
                    <h2 className="text-xl font-bold text-slate-900">{activeOffer.jobTitle}</h2>
                    {activeExpired && (
                      <span className="inline-flex items-center gap-1 rounded-md border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
                        <AlertTriangle className="h-3 w-3" aria-hidden="true" />
                        Expired
                      </span>
                    )}
                    <span className="rounded-md border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
                      Status: {activeLifecycle}
                    </span>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => handleLifecycle(activeOffer.id, 'Accepted')}
                    disabled={activeLifecycle !== 'Offered' || activeExpired}
                    className="rounded-lg bg-emerald-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-800 disabled:opacity-50 cursor-pointer"
                  >
                    Accept Offer
                  </button>
                  {activeLifecycle === 'Accepted' && (
                    <button
                      type="button"
                      onClick={() => handleLifecycle(activeOffer.id, 'Joined')}
                      className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
                    >
                      Mark Joined
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => handleLifecycle(activeOffer.id, 'Declined')}
                    disabled={activeLifecycle !== 'Offered'}
                    className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-800 hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                  >
                    Decline
                  </button>
                </div>
              </div>

              <dl className="grid grid-cols-2 sm:grid-cols-4 gap-4 text-xs">
                <div>
                  <dt className="text-slate-500">Total Annual CTC</dt>
                  <dd className="mt-1 font-bold text-slate-900 text-sm tabular-nums">
                    ₹{activeOffer.totalCtcInr.toLocaleString('en-IN')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Fixed Pay</dt>
                  <dd className="mt-1 font-semibold text-slate-900 tabular-nums">
                    ₹{activeOffer.fixedSalaryInr.toLocaleString('en-IN')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Variable + Bonus</dt>
                  <dd className="mt-1 font-semibold text-slate-900 tabular-nums">
                    ₹{(activeOffer.variableSalaryInr + activeOffer.joiningBonusInr).toLocaleString('en-IN')}
                  </dd>
                </div>
                <div>
                  <dt className="text-slate-500">Joining Date</dt>
                  <dd className="mt-1 font-mono text-slate-900 tabular-nums">
                    {activeOffer.joiningDate}
                  </dd>
                </div>
              </dl>

              {/* OfferChange Radar */}
              <div className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex items-center gap-2 text-xs font-semibold text-slate-900">
                  <GitCompare className="h-4 w-4 text-blue-700" aria-hidden="true" />
                  <span>OfferChange Radar — Immutable Version Ledger ({activeOffer.versions.length})</span>
                </div>
                <div className="space-y-2.5">
                  {activeOffer.versions.map((ver) => (
                    <div
                      key={ver.version}
                      className="rounded-lg border border-slate-200 bg-slate-50 p-3.5 text-xs space-y-1"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="font-bold text-slate-900">
                          Version {ver.version} · ₹{ver.totalCtcInr.toLocaleString('en-IN')} CTC
                        </span>
                        <span className="font-mono text-[11px] text-slate-500 tabular-nums">
                          Signed by {ver.issuerName} · {ver.timestamp.slice(0, 10)}
                        </span>
                      </div>
                      <p className="text-slate-700">{ver.reason}</p>
                      <p className="font-mono text-[10px] text-slate-500 truncate">
                        SHA-256: {ver.documentHashSha256}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
            );
          })()}
        </div>
      </div>

      {focusSection !== 'consent' && consentWalletSection}
    </div>
  );
};
