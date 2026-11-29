import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  FileSignature,
  GitCompare,
  Search,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  EmploymentOffer,
  OfferLifecycleStatus,
  SignedOfferCredential,
  UserAccount,
} from '../../types/offertrust';

const OFFERS_PER_PAGE = 6;

interface HrOffersConsoleProps {
  user: UserAccount;
  offers: EmploymentOffer[];
  candidateDirectory: { id: string; name: string; email: string; title: string }[];
  onOfferCreated: (offer: EmploymentOffer) => void;
  onOfferUpdated: (offer: EmploymentOffer) => void;
}

export const HrOffersConsole: React.FC<HrOffersConsoleProps> = ({
  user,
  offers,
  candidateDirectory,
  onOfferCreated,
  onOfferUpdated,
}) => {
  const [candidateId, setCandidateId] = useState(candidateDirectory[0]?.id || '');
  const [jobTitle, setJobTitle] = useState('Senior Frontend Engineer');
  const [department, setDepartment] = useState('Engineering');
  const [fixedSalaryInr, setFixedSalaryInr] = useState(1800000);
  const [variableSalaryInr, setVariableSalaryInr] = useState(200000);
  const [joiningBonusInr, setJoiningBonusInr] = useState(100000);
  const [joiningDate, setJoiningDate] = useState('2027-02-01');
  const [benefitsSummary, setBenefitsSummary] = useState('Health Insurance ₹10L, Hybrid Stipend, ESOPs');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  // Amendment, withdrawal confirmation, and pagination state
  const [amendOfferId, setAmendOfferId] = useState<string | null>(null);
  const [amendFixed, setAmendFixed] = useState(2000000);
  const [amendReason, setAmendReason] = useState('');
  const [confirmWithdrawId, setConfirmWithdrawId] = useState<string | null>(null);
  const [offerSearch, setOfferSearch] = useState('');
  const [offerPage, setOfferPage] = useState(1);

  const filteredOffers = useMemo(() => {
    const q = offerSearch.trim().toLowerCase();
    if (!q) return offers;
    return offers.filter(
      (o) =>
        o.offerCode.toLowerCase().includes(q) ||
        o.candidateName.toLowerCase().includes(q) ||
        o.jobTitle.toLowerCase().includes(q)
    );
  }, [offers, offerSearch]);

  const totalPages = Math.max(1, Math.ceil(filteredOffers.length / OFFERS_PER_PAGE));
  const safePage = Math.min(offerPage, totalPages);
  const pagedOffers = filteredOffers.slice(
    (safePage - 1) * OFFERS_PER_PAGE,
    safePage * OFFERS_PER_PAGE
  );

  const handleIssueOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setSuccess(null);
    try {
      const res = await apiRequest<{ offer: EmploymentOffer; credential: SignedOfferCredential }>(
        '/api/offers/issue',
        {
          method: 'POST',
          body: JSON.stringify({
            candidateId,
            jobTitle,
            department,
            employmentType: 'Full-time',
            fixedSalaryInr,
            variableSalaryInr,
            joiningBonusInr,
            joiningDate,
            benefitsSummary,
          }),
        }
      );
      onOfferCreated(res.offer);
      setSuccess(
        `Issued & ECDSA-signed ${res.offer.offerCode}. Minted OfferProof credential ${res.credential.id} into candidate wallet.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Offer issuance failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleAmendOffer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!amendOfferId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await apiRequest<EmploymentOffer>(`/api/offers/${amendOfferId}/amend`, {
        method: 'POST',
        body: JSON.stringify({
          fixedSalaryInr: amendFixed,
          reason: amendReason,
        }),
      });
      onOfferUpdated(updated);
      setAmendOfferId(null);
      setAmendReason('');
      setSuccess(
        `Amended ${updated.offerCode} to v${updated.currentVersion}. Previous credential superseded and new version signed.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Amendment failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleWithdraw = async (offerId: string) => {
    setError(null);
    try {
      const updated = await apiRequest<EmploymentOffer>(`/api/offers/${offerId}/lifecycle`, {
        method: 'PATCH',
        body: JSON.stringify({
          status: 'Withdrawn' as OfferLifecycleStatus,
          withdrawalReason: 'Withdrawn by HR issuer with audit trail.',
        }),
      });
      onOfferUpdated(updated);
      setSuccess(`Withdrew ${updated.offerCode} and revoked active OfferProof credentials.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Withdrawal failed.');
    }
  };

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {success}
        </p>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
        {/* Issue Digitally Signed Offer */}
        <form
          onSubmit={handleIssueOffer}
          className="lg:col-span-5 rounded-xl border border-slate-200 bg-white p-6 space-y-4"
        >
          <div className="flex items-center justify-between gap-2">
            <h1 className="text-base font-bold text-slate-900">Issue Digitally Signed Offer</h1>
            <span className="text-[11px] font-medium text-emerald-700">
              {user.isAuthorizedIssuer ? 'Authorized Signer' : 'Unauthorized'}
            </span>
          </div>

          <div>
            <label htmlFor="offer-cand" className="block text-xs font-medium text-slate-700">
              Candidate
            </label>
            <select
              id="offer-cand"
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

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label htmlFor="offer-title" className="block text-xs font-medium text-slate-700">
                Job Title
              </label>
              <input
                id="offer-title"
                type="text"
                required
                value={jobTitle}
                onChange={(e) => setJobTitle(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
            <div>
              <label htmlFor="offer-dept" className="block text-xs font-medium text-slate-700">
                Department
              </label>
              <input
                id="offer-dept"
                type="text"
                value={department}
                onChange={(e) => setDepartment(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2.5">
            <div>
              <label htmlFor="offer-fixed" className="block text-[11px] font-medium text-slate-700">
                Fixed (INR)
              </label>
              <input
                id="offer-fixed"
                type="number"
                required
                value={fixedSalaryInr}
                onChange={(e) => setFixedSalaryInr(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="offer-var" className="block text-[11px] font-medium text-slate-700">
                Variable (INR)
              </label>
              <input
                id="offer-var"
                type="number"
                value={variableSalaryInr}
                onChange={(e) => setVariableSalaryInr(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="offer-bonus" className="block text-[11px] font-medium text-slate-700">
                Bonus (INR)
              </label>
              <input
                id="offer-bonus"
                type="number"
                value={joiningBonusInr}
                onChange={(e) => setJoiningBonusInr(Number(e.target.value))}
                className="mt-1 w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs font-mono tabular-nums"
              />
            </div>
          </div>

          <div className="rounded-lg bg-slate-50 border border-slate-200 px-3.5 py-2 flex justify-between text-xs">
            <span className="text-slate-600">Total Annual CTC</span>
            <span className="font-bold text-slate-900 tabular-nums">
              ₹{(fixedSalaryInr + variableSalaryInr + joiningBonusInr).toLocaleString('en-IN')}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label htmlFor="offer-doj" className="block text-xs font-medium text-slate-700">
                Joining Date
              </label>
              <input
                id="offer-doj"
                type="date"
                value={joiningDate}
                onChange={(e) => setJoiningDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-mono"
              />
            </div>
            <div>
              <label htmlFor="offer-benefits" className="block text-xs font-medium text-slate-700">
                Benefits Summary
              </label>
              <input
                id="offer-benefits"
                type="text"
                value={benefitsSummary}
                onChange={(e) => setBenefitsSummary(e.target.value)}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-blue-700 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-800 disabled:opacity-60 cursor-pointer"
          >
            <FileSignature className="h-4 w-4" aria-hidden="true" />
            {busy ? 'Signing with Organization Key...' : 'Sign & Issue Offer Credential'}
          </button>
        </form>

        {/* Issued Offers Ledger + Amendment */}
        <div className="lg:col-span-7 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-slate-900">
              Organization Issued Offers ({filteredOffers.length})
            </h2>
            <div className="relative w-full sm:w-60">
              <Search className="h-3.5 w-3.5 text-slate-400 absolute left-2.5 top-2.5" aria-hidden="true" />
              <input
                type="text"
                aria-label="Search issued offers"
                placeholder="Search Offer ID or candidate..."
                value={offerSearch}
                onChange={(e) => {
                  setOfferSearch(e.target.value);
                  setOfferPage(1);
                }}
                className="w-full rounded-lg border border-slate-300 bg-white pl-8 pr-2.5 py-1.5 text-xs"
              />
            </div>
          </div>

          {pagedOffers.length === 0 ? (
            <div className="rounded-xl border border-slate-200 bg-white p-8 text-center text-xs text-slate-500">
              {offers.length === 0
                ? 'No offers issued by your organization yet. Use the form on the left to sign and issue your first verifiable offer.'
                : 'No offers match your search filter.'}
            </div>
          ) : (
            pagedOffers.map((offer) => (
              <div key={offer.id} className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-xs font-semibold text-slate-900">
                        {offer.offerCode}
                      </span>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-700">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        v{offer.currentVersion} Signed
                      </span>
                    </div>
                    <h3 className="mt-1 text-base font-bold text-slate-900">
                      {offer.candidateName} · {offer.jobTitle}
                    </h3>
                  </div>
                  <div className="text-right">
                    <p className="text-sm font-bold text-slate-900 tabular-nums">
                      ₹{offer.totalCtcInr.toLocaleString('en-IN')}
                    </p>
                    <p className="text-xs text-slate-500">{offer.lifecycleStatus}</p>
                  </div>
                </div>

                <p className="font-mono text-[11px] text-slate-500 truncate">
                  Key: {offer.keyId} · SHA-256: {offer.documentHashSha256}
                </p>

                <div className="flex flex-wrap items-center gap-3 pt-2 border-t border-slate-100">
                  <button
                    type="button"
                    onClick={() => {
                      setAmendOfferId(offer.id);
                      setAmendFixed(offer.fixedSalaryInr + 100000);
                    }}
                    className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                  >
                    <GitCompare className="h-3.5 w-3.5" aria-hidden="true" />
                    Amend Offer (OfferChange Radar)
                  </button>
                  {offer.lifecycleStatus !== 'Withdrawn' &&
                    offer.lifecycleStatus !== 'Joined' &&
                    confirmWithdrawId !== offer.id && (
                      <button
                        type="button"
                        onClick={() => setConfirmWithdrawId(offer.id)}
                        className="text-xs font-medium text-red-700 hover:underline cursor-pointer"
                      >
                        Withdraw &amp; Revoke Credential
                      </button>
                    )}
                </div>

                {confirmWithdrawId === offer.id && (
                  <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs space-y-2">
                    <p className="font-semibold text-red-900">
                      Confirm withdrawing {offer.offerCode} and revoking its OfferProof credentials?
                    </p>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await handleWithdraw(offer.id);
                          setConfirmWithdrawId(null);
                        }}
                        className="rounded-lg bg-red-700 px-3 py-1.5 font-medium text-white hover:bg-red-800 cursor-pointer"
                      >
                        Confirm Withdraw
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmWithdrawId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}

                {amendOfferId === offer.id && (
                  <form
                    onSubmit={handleAmendOffer}
                    className="mt-3 rounded-lg border border-blue-200 bg-blue-50/50 p-4 space-y-3"
                  >
                    <p className="text-xs font-semibold text-slate-900">
                      Create Immutable Offer Amendment (v{offer.currentVersion + 1})
                    </p>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <div>
                        <label
                          htmlFor={`amend-fixed-${offer.id}`}
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          New Fixed Salary (INR)
                        </label>
                        <input
                          id={`amend-fixed-${offer.id}`}
                          type="number"
                          required
                          value={amendFixed}
                          onChange={(e) => setAmendFixed(Number(e.target.value))}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-mono"
                        />
                      </div>
                      <div>
                        <label
                          htmlFor={`amend-reason-${offer.id}`}
                          className="block text-[11px] font-medium text-slate-700"
                        >
                          Mandatory Amendment Reason
                        </label>
                        <input
                          id={`amend-reason-${offer.id}`}
                          type="text"
                          required
                          placeholder="e.g. Approved counter-offer alignment"
                          value={amendReason}
                          onChange={(e) => setAmendReason(e.target.value)}
                          className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs"
                        />
                      </div>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="submit"
                        disabled={busy}
                        className="rounded-lg bg-[#1e3a6e] px-3.5 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
                      >
                        Sign Amendment v{offer.currentVersion + 1}
                      </button>
                      <button
                        type="button"
                        onClick={() => setAmendOfferId(null)}
                        className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </form>
                )}
              </div>
            ))
          )}

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-slate-600">
              <span>
                Page {safePage} of {totalPages}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={safePage <= 1}
                  onClick={() => setOfferPage((p) => Math.max(1, p - 1))}
                  aria-label="Previous offers page"
                  className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  disabled={safePage >= totalPages}
                  onClick={() => setOfferPage((p) => Math.min(totalPages, p + 1))}
                  aria-label="Next offers page"
                  className="rounded border border-slate-300 p-1 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronRight className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
