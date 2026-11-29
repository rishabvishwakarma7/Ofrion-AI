import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  FileCheck2,
  Flag,
  Search,
  Upload,
  XCircle,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import {
  MAX_OFFER_UPLOAD_BYTES,
  toVerificationDisplayStatus,
  type VerificationDisplayStatus,
} from '../../lib/offerTrustValidation';
import type {
  FraudReport,
  OfferIntegrityCase,
  OfferIntegrityStatus,
} from '../../types/offertrust';

interface OfferIntegrityConsoleProps {
  cases: OfferIntegrityCase[];
  onCaseCreated: (ic: OfferIntegrityCase) => void;
  onCaseUpdated: (ic: OfferIntegrityCase) => void;
  onFraudReportCreated?: (fr: FraudReport) => void;
}

const AUTHENTIC_SAMPLE = [
  'Offer ID: OFF-2026-ACME-4092',
  'Company: Acme FinTech India Pvt. Ltd.',
  'Candidate: Aarav Mehta',
  'Role: Senior Frontend Engineer',
  'Offer Date: 2026-11-10',
  'Joining Date: 2027-01-15',
  'Total CTC: INR 22,00,000',
  'Fixed Salary: INR 19,00,000',
  'Variable Salary: INR 2,00,000',
  'Joining Bonus: INR 1,00,000',
  'Benefits: Medical Cover ₹10L, Hybrid Stipend, ESOP Pool (Revised Grant)',
].join('\n');

const TAMPERED_SAMPLE = AUTHENTIC_SAMPLE.replace('INR 22,00,000', 'INR 28,50,000').replace(
  'INR 19,00,000',
  'INR 25,50,000'
);

const CASES_PER_PAGE = 5;

function renderVerificationStatusBadge(displayStatus: VerificationDisplayStatus) {
  switch (displayStatus) {
    case 'Verified':
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-emerald-200 bg-emerald-50 px-2 py-0.5 text-[11px] font-semibold text-emerald-800">
          <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
          Verified
        </span>
      );
    case 'Rejected':
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-red-200 bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-800">
          <XCircle className="h-3.5 w-3.5" aria-hidden="true" />
          Rejected
        </span>
      );
    case 'Expired':
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-slate-300 bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">
          <AlertTriangle className="h-3.5 w-3.5" aria-hidden="true" />
          Expired
        </span>
      );
    default:
      return (
        <span className="inline-flex items-center gap-1 rounded-md border border-amber-200 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          Pending Verification
        </span>
      );
  }
}

export const OfferIntegrityConsole: React.FC<OfferIntegrityConsoleProps> = ({
  cases,
  onCaseCreated,
  onCaseUpdated,
  onFraudReportCreated,
}) => {
  const [fileName, setFileName] = useState('submitted-offer-letter.pdf');
  const [textContent, setTextContent] = useState(TAMPERED_SAMPLE);
  const [useGemini, setUseGemini] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedCaseId, setSelectedCaseId] = useState<string>(cases[0]?.id || '');

  const [historySearch, setHistorySearch] = useState('');
  const [historyFilter, setHistoryFilter] = useState<'ALL' | VerificationDisplayStatus>('ALL');
  const [historyPage, setHistoryPage] = useState(1);

  const filteredCases = useMemo(() => {
    const q = historySearch.trim().toLowerCase();
    return cases.filter((c) => {
      const effectiveStatus = c.humanDecision?.decision || c.recommendedOutcome;
      const displayStatus = toVerificationDisplayStatus(effectiveStatus);
      if (historyFilter !== 'ALL' && displayStatus !== historyFilter) return false;
      if (!q) return true;
      const offerCode = (c.matchedOfferCode || c.extractedFields.offerCode || '').toLowerCase();
      return (
        c.fileName.toLowerCase().includes(q) ||
        c.extractedFields.companyName.toLowerCase().includes(q) ||
        offerCode.includes(q)
      );
    });
  }, [cases, historyFilter, historySearch]);

  const totalPages = Math.max(1, Math.ceil(filteredCases.length / CASES_PER_PAGE));
  const safePage = Math.min(historyPage, totalPages);
  const paginatedCases = filteredCases.slice(
    (safePage - 1) * CASES_PER_PAGE,
    safePage * CASES_PER_PAGE
  );

  const activeCase = cases.find((c) => c.id === selectedCaseId) || cases[0] || null;
  const activeEffectiveStatus = activeCase
    ? activeCase.humanDecision?.decision || activeCase.recommendedOutcome
    : null;
  const activeDisplayStatus = activeEffectiveStatus
    ? toVerificationDisplayStatus(activeEffectiveStatus)
    : null;

  const [decisionStatus, setDecisionStatus] = useState<OfferIntegrityStatus>('Manual review');
  const [decisionRationale, setDecisionRationale] = useState('');
  const [fraudNotice, setFraudNotice] = useState<string | null>(null);

  const handleAnalyze = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!textContent.trim()) return;
    setBusy(true);
    setError(null);
    setFraudNotice(null);
    try {
      const created = await apiRequest<OfferIntegrityCase>('/api/offerintegrity/analyze', {
        method: 'POST',
        body: JSON.stringify({
          fileName,
          textContent,
          useGeminiExtraction: useGemini,
        }),
      });
      onCaseCreated(created);
      setSelectedCaseId(created.id);
      setHistoryPage(1);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offer verification analysis failed.');
    } finally {
      setBusy(false);
    }
  };

  const handlePdfUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);

    if (file.size > MAX_OFFER_UPLOAD_BYTES) {
      setError('Uploaded document exceeds the 5 MB maximum size limit.');
      e.target.value = '';
      return;
    }

    const lowerName = file.name.toLowerCase();
    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const isTxt = file.type === 'text/plain' || lowerName.endsWith('.txt');
    if (!isPdf && !isTxt) {
      setError('Unsupported file format. Please upload a .pdf or .txt offer letter.');
      e.target.value = '';
      return;
    }

    setFileName(file.name);
    if (isPdf) {
      const buf = await file.arrayBuffer();
      const bytes = new Uint8Array(buf);
      let binary = '';
      for (let i = 0; i < bytes.byteLength; i += 1) {
        binary += String.fromCharCode(bytes[i]);
      }
      const base64 = btoa(binary);
      setBusy(true);
      try {
        const created = await apiRequest<OfferIntegrityCase>('/api/offerintegrity/analyze', {
          method: 'POST',
          body: JSON.stringify({
            fileName: file.name,
            pdfBase64: base64,
            mimeType: 'application/pdf',
            useGeminiExtraction: true,
          }),
        });
        onCaseCreated(created);
        setSelectedCaseId(created.id);
        setHistoryPage(1);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'PDF extraction failed.');
      } finally {
        setBusy(false);
      }
    } else {
      const text = await file.text();
      setTextContent(text);
    }
  };

  const handleHumanDecision = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !decisionRationale.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<OfferIntegrityCase>(
        `/api/offerintegrity/${activeCase.id}/decision`,
        {
          method: 'POST',
          body: JSON.stringify({
            decision: decisionStatus,
            rationale: decisionRationale,
          }),
        }
      );
      onCaseUpdated(updated);
      setDecisionRationale('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to record decision.');
    } finally {
      setBusy(false);
    }
  };

  const handleEscalateFraud = async () => {
    if (!activeCase) return;
    setBusy(true);
    setError(null);
    try {
      const report = await apiRequest<FraudReport>('/api/fraud-reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'offer_document',
          targetId: activeCase.id,
          targetLabel: `${activeCase.fileName} (${activeCase.extractedFields.companyName})`,
          relatedOfferCode: activeCase.matchedOfferCode || activeCase.extractedFields.offerCode,
          integrityCaseId: activeCase.id,
          reasonSummary: `Escalated from Offer Verification: ${activeCase.anomalyIndicators[0] || 'Substantive field discrepancy'}`,
          evidenceDetails: `Uploaded SHA-256: ${activeCase.uploadedSha256}. Extracted CTC: ₹${activeCase.extractedFields.totalCtcInr.toLocaleString('en-IN')}.`,
        }),
      });
      onFraudReportCreated?.(report);
      setFraudNotice('Escalated case to Platform Admin Fraud Investigation queue.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Escalation failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Intake Panel */}
        <form
          onSubmit={handleAnalyze}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <div>
              <h1 className="text-base font-bold text-slate-900">Offer Verification Console</h1>
              <p className="text-[11px] text-slate-500">PDF / TXT up to 5 MB · SHA-256 &amp; duplicate scan</p>
            </div>
            <label className="inline-flex items-center gap-1.5 rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer shrink-0">
              <Upload className="h-3.5 w-3.5" aria-hidden="true" />
              Upload PDF/TXT
              <input type="file" accept=".pdf,.txt" onChange={handlePdfUpload} className="sr-only" />
            </label>
          </div>
          <p className="text-xs text-slate-600">
            Verify candidate-submitted offer letters by computing SHA-256 fingerprints, extracting
            compensation fields, checking duplicates, and comparing against signed issuer records.
          </p>

          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => {
                setFileName('acme-offer-v2-authentic.txt');
                setTextContent(AUTHENTIC_SAMPLE);
              }}
              className="rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-[11px] font-medium text-slate-800 hover:bg-slate-100 cursor-pointer"
            >
              Load Authentic Offer
            </button>
            <button
              type="button"
              onClick={() => {
                setFileName('acme-offer-ctc-modified.txt');
                setTextContent(TAMPERED_SAMPLE);
              }}
              className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-1.5 text-[11px] font-medium text-amber-900 hover:bg-amber-100 cursor-pointer"
            >
              Load Modified CTC Sample
            </button>
          </div>

          <div>
            <label htmlFor="oi-filename" className="block text-xs font-medium text-slate-700">
              Document Name
            </label>
            <input
              id="oi-filename"
              type="text"
              value={fileName}
              onChange={(e) => setFileName(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
            />
          </div>

          <div>
            <label htmlFor="oi-text" className="block text-xs font-medium text-slate-700">
              Extracted / Submitted Document Content
            </label>
            <textarea
              id="oi-text"
              rows={7}
              value={textContent}
              onChange={(e) => setTextContent(e.target.value)}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono leading-relaxed"
            />
          </div>

          <label className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
            <input
              type="checkbox"
              checked={useGemini}
              onChange={(e) => setUseGemini(e.target.checked)}
              className="rounded border-slate-300"
            />
            <span>Use Gemini AI structured schema extractor (untrusted-data sandboxed)</span>
          </label>

          {error && (
            <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800" role="alert">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy || !textContent.trim()}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-[#1e3a6e] px-4 py-2.5 text-sm font-medium text-white hover:bg-[#162d57] disabled:opacity-60 cursor-pointer"
          >
            <FileCheck2 className="h-4 w-4" aria-hidden="true" />
            {busy ? 'Running Forensic Comparison...' : 'Run Offer Verification Check'}
          </button>

          {/* Verification History with Search, Status Filter & Pagination */}
          <div className="border-t border-slate-100 pt-4 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                Verification History ({filteredCases.length})
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
              <div className="relative">
                <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" aria-hidden="true" />
                <input
                  type="text"
                  aria-label="Search verification history"
                  placeholder="Filter by Offer ID or file..."
                  value={historySearch}
                  onChange={(e) => {
                    setHistorySearch(e.target.value);
                    setHistoryPage(1);
                  }}
                  className="w-full rounded-lg border border-slate-300 pl-8 pr-2.5 py-1.5 text-xs"
                />
              </div>
              <select
                aria-label="Filter verification history by status"
                value={historyFilter}
                onChange={(e) => {
                  setHistoryFilter(e.target.value as 'ALL' | VerificationDisplayStatus);
                  setHistoryPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
              >
                <option value="ALL">All Statuses</option>
                <option value="Verified">Verified</option>
                <option value="Pending Verification">Pending Verification</option>
                <option value="Rejected">Rejected</option>
                <option value="Expired">Expired</option>
              </select>
            </div>

            {paginatedCases.length === 0 ? (
              <p className="rounded-lg border border-slate-200 bg-slate-50 p-3 text-xs text-slate-500">
                No verification records match the current filter.
              </p>
            ) : (
              <div className="space-y-2">
                {paginatedCases.map((c) => {
                  const effStatus = c.humanDecision?.decision || c.recommendedOutcome;
                  const dispStatus = toVerificationDisplayStatus(effStatus);
                  const offerCode = c.matchedOfferCode || c.extractedFields.offerCode || 'Unlinked';
                  return (
                    <button
                      key={c.id}
                      type="button"
                      onClick={() => setSelectedCaseId(c.id)}
                      className={`w-full text-left rounded-lg border p-2.5 text-xs cursor-pointer space-y-1 ${
                        activeCase?.id === c.id
                          ? 'border-[#1e3a6e] bg-blue-50/40'
                          : 'border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 font-semibold">
                        <span className="truncate text-slate-900">{c.fileName}</span>
                        {renderVerificationStatusBadge(dispStatus)}
                      </div>
                      <div className="flex items-center justify-between text-[11px] text-slate-500 font-mono">
                        <span>{offerCode}</span>
                        <span>{effStatus}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {totalPages > 1 && (
              <div className="flex items-center justify-between pt-1 text-xs text-slate-600">
                <span>
                  Page {safePage} of {totalPages}
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    disabled={safePage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    aria-label="Previous verification history page"
                    className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    disabled={safePage >= totalPages}
                    onClick={() => setHistoryPage((p) => Math.min(totalPages, p + 1))}
                    aria-label="Next verification history page"
                    className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                </div>
              </div>
            )}
          </div>
        </form>

        {/* Inspection Workbench */}
        <div className="lg:col-span-7 space-y-5">
          {!activeCase ? (
            <div className="rounded-xl border border-slate-200 bg-white p-10 text-center text-xs text-slate-500">
              Run an Offer Verification scan on the left to inspect SHA-256 hashes, field-level
              discrepancies, and human review workflows.
            </div>
          ) : (
            <div className="rounded-xl border border-slate-200 bg-white p-6 space-y-5">
              <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs text-slate-500 font-mono">
                    {activeCase.id}
                    {(activeCase.matchedOfferCode || activeCase.extractedFields.offerCode) &&
                      ` · Offer ID: ${activeCase.matchedOfferCode || activeCase.extractedFields.offerCode}`}
                  </p>
                  <h2 className="mt-0.5 text-lg font-bold text-slate-900">{activeCase.fileName}</h2>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  {activeDisplayStatus && renderVerificationStatusBadge(activeDisplayStatus)}
                  <span className="text-xs font-semibold text-slate-600">
                    ({activeEffectiveStatus})
                  </span>
                </div>
              </div>

              {/* Fingerprints */}
              <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 space-y-2 text-xs">
                <div className="flex justify-between">
                  <span className="font-semibold text-slate-700">SHA-256 Exact Match</span>
                  <span
                    className={`font-semibold ${
                      activeCase.hashMatched ? 'text-emerald-700' : 'text-red-700'
                    }`}
                  >
                    {activeCase.hashMatched ? 'MATCHED' : 'MISMATCH'}
                  </span>
                </div>
                <p className="font-mono text-[11px] text-slate-600 break-all">
                  Submitted: {activeCase.uploadedSha256}
                </p>
                {activeCase.authoritativeSha256 && (
                  <p className="font-mono text-[11px] text-slate-600 break-all">
                    Issuer Record: {activeCase.authoritativeSha256}
                  </p>
                )}
              </div>

              {/* Duplicate Offer Detection Banner */}
              {activeCase.duplicateDetected && (
                <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-900">
                  <p className="font-bold">Duplicate Offer Letter Detected</p>
                  <p className="mt-0.5 text-red-800">
                    This document matches an earlier submission or active offer record under duplicate
                    verification review.
                  </p>
                </div>
              )}

              {/* Anomaly Indicators */}
              {activeCase.anomalyIndicators.length > 0 && (
                <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 space-y-1.5 text-xs text-amber-900">
                  <p className="font-semibold">Forensic Signals (Requires Human Confirmation)</p>
                  <ul className="list-disc pl-4 space-y-1">
                    {activeCase.anomalyIndicators.map((ind, i) => (
                      <li key={i}>{ind}</li>
                    ))}
                  </ul>
                </div>
              )}

              {/* Field-by-field Diff Table */}
              {activeCase.fieldDiffs.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                      <tr>
                        <th className="px-3 py-2.5 font-semibold">Field</th>
                        <th className="px-3 py-2.5 font-semibold">Submitted Document</th>
                        <th className="px-3 py-2.5 font-semibold">Authoritative Record</th>
                        <th className="px-3 py-2.5 font-semibold">Assessment</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {activeCase.fieldDiffs.map((diff) => (
                        <tr key={diff.field} className="hover:bg-slate-50">
                          <td className="px-3 py-2.5 font-medium text-slate-900">{diff.label}</td>
                          <td className="px-3 py-2.5 font-mono text-slate-700 tabular-nums">
                            {diff.submittedValue}
                          </td>
                          <td className="px-3 py-2.5 font-mono text-slate-900 tabular-nums">
                            {diff.authoritativeValue}
                          </td>
                          <td className="px-3 py-2.5">
                            <span
                              className={`font-semibold ${
                                diff.severity === 'match'
                                  ? 'text-emerald-700'
                                  : diff.severity === 'minor_variance'
                                  ? 'text-amber-700'
                                  : 'text-red-700'
                              }`}
                            >
                              {diff.severity === 'match'
                                ? 'Match'
                                : diff.severity === 'minor_variance'
                                ? 'Minor Variance'
                                : 'Critical Mismatch'}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              {/* Human Review Decision */}
              <form onSubmit={handleHumanDecision} className="border-t border-slate-100 pt-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-xs font-bold text-slate-900">Record Human Reviewer Decision</p>
                  <button
                    type="button"
                    onClick={handleEscalateFraud}
                    disabled={busy}
                    className="inline-flex items-center gap-1 text-xs font-medium text-red-700 hover:underline cursor-pointer"
                  >
                    <Flag className="h-3.5 w-3.5" aria-hidden="true" />
                    Escalate to Fraud Investigation
                  </button>
                </div>

                {fraudNotice && (
                  <p className="text-xs font-medium text-emerald-700">{fraudNotice}</p>
                )}

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="oi-decision-status" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Verification Decision
                    </label>
                    <select
                      id="oi-decision-status"
                      value={decisionStatus}
                      onChange={(e) => setDecisionStatus(e.target.value as OfferIntegrityStatus)}
                      className="w-full rounded-lg border border-slate-300 bg-slate-50 px-3 py-2 text-xs"
                    >
                      <option value="Record-matched">Record-matched (Verified)</option>
                      <option value="Issuer-confirmed">Issuer-confirmed (Verified)</option>
                      <option value="Manual review">Manual review (Pending)</option>
                      <option value="Awaiting issuer">Awaiting issuer (Pending)</option>
                      <option value="Expired">Expired</option>
                      <option value="Rejected after investigation">Rejected after investigation</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="oi-decision-rationale" className="block text-[11px] font-medium text-slate-700 mb-1">
                      Reviewer Rationale
                    </label>
                    <input
                      id="oi-decision-rationale"
                      type="text"
                      required
                      placeholder="Document reviewer rationale..."
                      value={decisionRationale}
                      onChange={(e) => setDecisionRationale(e.target.value)}
                      className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                    />
                  </div>
                </div>
                <button
                  type="submit"
                  disabled={busy}
                  className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
                >
                  Save Human Decision
                </button>

                {activeCase.humanDecision && (
                  <p className="text-xs text-slate-600 pt-1">
                    Last Decision by <strong>{activeCase.humanDecision.reviewerName}</strong>:{' '}
                    {activeCase.humanDecision.decision} — &ldquo;{activeCase.humanDecision.rationale}&rdquo;
                  </p>
                )}
              </form>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

