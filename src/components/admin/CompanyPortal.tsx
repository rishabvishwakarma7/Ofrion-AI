import React, { useState } from 'react';
import {
  Building2,
  CheckCircle2,
  FileCheck2,
  KeyRound,
  Lock,
  RefreshCw,
  ShieldCheck,
  UserPlus,
  Users,
} from 'lucide-react';
import {
  KpiSparkCard,
  RoleActionAndTimeline,
  RoleHeroBanner,
  type AttentionItem,
  type TimelineItem,
} from '../DashboardWidgets';
import { apiRequest } from '../../lib/apiClient';
import type {
  EmploymentOffer,
  IssuerAuthorization,
  LedgerBlock,
  Organization,
  PublicSigningKey,
  UserAccount,
} from '../../types/offertrust';

interface CompanyPortalProps {
  activeTab: string;
  user?: UserAccount;
  organization?: Organization;
  issuerAuthorizations: IssuerAuthorization[];
  publicSigningKeys: PublicSigningKey[];
  offers: EmploymentOffer[];
  verificationEventsCount: number;
  ledgerBlocks?: LedgerBlock[];
  ledgerVerification?: { valid: boolean; checkedBlocks: number; brokenAtIndex?: number };
  onNavigate: (tab: string) => void;
  onIssuerAdded: (auth: IssuerAuthorization) => void;
  onIssuerUpdated: (auth: IssuerAuthorization) => void;
  onKeyRotated: (newKey: PublicSigningKey) => void;
}

export const CompanyPortal: React.FC<CompanyPortalProps> = ({
  activeTab,
  user,
  organization,
  issuerAuthorizations,
  publicSigningKeys,
  offers,
  verificationEventsCount,
  ledgerBlocks = [],
  ledgerVerification,
  onNavigate,
  onIssuerAdded,
  onIssuerUpdated,
  onKeyRotated,
}) => {
  const [issuerName, setIssuerName] = useState('');
  const [issuerEmail, setIssuerEmail] = useState('');
  const [roleTitle, setRoleTitle] = useState('Senior HR Partner');
  const [busy, setBusy] = useState(false);
  const [confirmRotateKey, setConfirmRotateKey] = useState(false);
  const [confirmSuspendId, setConfirmSuspendId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const handleAddIssuer = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const created = await apiRequest<IssuerAuthorization>('/api/company/issuers', {
        method: 'POST',
        body: JSON.stringify({ name: issuerName, email: issuerEmail, roleTitle }),
      });
      onIssuerAdded(created);
      setIssuerName('');
      setIssuerEmail('');
      setNotice(`Authorized ${created.issuerName} as an official offer issuer.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to authorize issuer.');
    } finally {
      setBusy(false);
    }
  };

  const handleToggleIssuerStatus = async (
    id: string,
    status: 'active' | 'revoked' | 'suspended'
  ) => {
    setError(null);
    try {
      const updated = await apiRequest<IssuerAuthorization>(
        `/api/company/issuers/${id}/status`,
        {
          method: 'PATCH',
          body: JSON.stringify({ status }),
        }
      );
      onIssuerUpdated(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update issuer status.');
    }
  };

  const handleRotateKey = async () => {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const newKey = await apiRequest<PublicSigningKey>('/api/company/keys/rotate', {
        method: 'POST',
      });
      onKeyRotated(newKey);
      setNotice(`Rotated ECDSA P-256 signing key to ${newKey.keyId}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Key rotation failed.');
    } finally {
      setBusy(false);
    }
  };

  const activeIssuers = issuerAuthorizations.filter((a) => a.status === 'active').length;
  const activeKey = publicSigningKeys.find((k) => k.status === 'active') || publicSigningKeys[0];

  const attentionItems: AttentionItem[] = [
    {
      id: 'co-keys',
      title: `Active ECDSA P-256 key ${activeKey?.keyId || 'key-acme'}`,
      detail: `${publicSigningKeys.length} key(s) in corporate registry · Zero-downtime rotation ready`,
      actionLabel: 'Manage keys',
      tab: 'company-overview',
      urgency: 'normal',
    },
    {
      id: 'co-issuers',
      title: `${activeIssuers} of ${issuerAuthorizations.length} HR offer signatories active`,
      detail: 'Authorize or suspend corporate offer-signing privileges for HR leads',
      actionLabel: 'Manage issuers',
      tab: 'issuers',
      urgency: 'medium',
    },
    {
      id: 'co-registry',
      title: `${offers.length} authoritative offer(s) recorded on OfferChange Radar`,
      detail: `${verificationEventsCount} cross-company OfferProof verifications passed`,
      actionLabel: 'View registry',
      tab: 'offer-registry',
      urgency: 'normal',
    },
  ];

  const timelineItems: TimelineItem[] = [
    ...offers.slice(0, 2).map((o) => ({
      id: o.id,
      badgeTop: `v${o.currentVersion}`,
      badgeBottom: 'OFF',
      title: `${o.offerCode} · ${o.candidateName}`,
      meta: `${o.jobTitle} · ₹${o.totalCtcInr.toLocaleString('en-IN')}`,
    })),
    ...publicSigningKeys.slice(0, 2).map((k) => ({
      id: k.keyId,
      badgeTop: 'KEY',
      badgeBottom: k.status === 'active' ? 'ON' : 'OLD',
      title: k.keyId,
      meta: `${k.algorithm} · ${k.fingerprint.slice(0, 14)}…`,
    })),
  ].slice(0, 4);

  return (
    <div className="space-y-6">
      {error && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </p>
      )}
      {notice && (
        <p role="status" className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800">
          {notice}
        </p>
      )}

      {activeTab === 'company-overview' ? (
        <RoleHeroBanner
          firstName={user?.name?.split(' ')[0] || organization?.authorizedRepName?.split(' ')[0] || 'Admin'}
          subtitle={`${organization?.name || 'Company Admin'} · ${organization?.registrationId || 'Verified Employer'}`}
          commandPlaceholder="Jump to 'issuers', 'keys', 'offer registry', or 'identity'..."
          quickChips={[
            { label: 'Organization & Keys', tab: 'company-overview' },
            { label: 'Authorized Issuers', tab: 'issuers' },
            { label: 'Offer Registry', tab: 'offer-registry' },
          ]}
          tiles={[
            { label: 'Identity', tab: 'company-overview', icon: Building2 },
            { label: 'P-256 Keys', tab: 'company-overview', icon: KeyRound },
            { label: 'Issuers', tab: 'issuers', icon: Users },
            { label: 'Registry', tab: 'offer-registry', icon: FileCheck2 },
          ]}
          onNavigate={onNavigate}
        />
      ) : (
        <div className="glass-hero rounded-2xl px-6 py-4">
          <h1 className="text-xl font-bold font-display text-slate-900">
            {activeTab === 'issuers'
              ? 'Authorized HR Offer Signatories & Keys'
              : 'Corporate Offer Registry'}
          </h1>
          <p className="mt-1 text-xs text-slate-600">
            {organization?.name || 'Company Admin'} · {organization?.registrationId || 'Verified Employer'}
          </p>
        </div>
      )}

      {/* Company KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiSparkCard
          label="Organization Status"
          value={organization?.status ? organization.status[0].toUpperCase() + organization.status.slice(1) : 'Verified'}
          sublabel={organization?.registrationId || 'Corporate CIN verified'}
          icon={ShieldCheck}
          chartType="bars"
          accent="emerald"
        />
        <KpiSparkCard
          label="Authorized Issuers"
          value={`${activeIssuers} / ${issuerAuthorizations.length}`}
          sublabel="Active HR offer signatories"
          icon={Users}
          chartType="dots"
          accent="blue"
        />
        <KpiSparkCard
          label="Total Offers Issued"
          value={String(offers.length)}
          sublabel={`${offers.filter((o) => o.lifecycleStatus === 'Accepted').length} candidate accepted`}
          icon={FileCheck2}
          chartType="sparkline"
          accent="slate"
        />
        <KpiSparkCard
          label="OfferProof Verifications"
          value={String(verificationEventsCount)}
          sublabel={`${publicSigningKeys.length} ECDSA P-256 key(s) stored`}
          icon={KeyRound}
          chartType="progress"
          accent="blue"
          progressPct={100}
        />
      </div>

      {activeTab === 'company-overview' && (
        <RoleActionAndTimeline
          attentionCountLabel={`${attentionItems.length} active`}
          attentionItems={attentionItems}
          timelineTitle="Corporate Key & Offer Activity"
          timelineLinkLabel="Offer registry"
          timelineLinkTab="offer-registry"
          timelineItems={timelineItems}
          quickActions={[
            {
              label: 'Organization & Keys',
              sublabel: 'Identity & P-256 vault',
              tab: 'company-overview',
              icon: KeyRound,
            },
            {
              label: 'Authorized Issuers',
              sublabel: 'Add or suspend HR leads',
              tab: 'issuers',
              icon: UserPlus,
            },
            {
              label: 'Offer Registry',
              sublabel: 'Audit issued letters',
              tab: 'offer-registry',
              icon: FileCheck2,
            },
            {
              label: 'Compliance Identity',
              sublabel: organization?.domain || 'Corporate domain',
              tab: 'company-overview',
              icon: Building2,
            },
          ]}
          onNavigate={onNavigate}
        />
      )}

      {(activeTab === 'company-overview' || activeTab === 'issuers') && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Organization Identity + KMS Keys */}
          <div className="lg:col-span-6 space-y-5">
            <div className="glass-panel rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Building2 className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>Verified Organization Identity</span>
              </div>
              <dl className="grid grid-cols-2 gap-3 text-xs pt-2 border-t border-slate-100">
                <div>
                  <dt className="text-slate-500">Legal Entity</dt>
                  <dd className="font-semibold text-slate-900 mt-0.5">{organization?.name}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Official Domain</dt>
                  <dd className="font-mono text-slate-900 mt-0.5">{organization?.domain}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">Authorized Representative</dt>
                  <dd className="text-slate-900 mt-0.5">{organization?.authorizedRepName}</dd>
                </div>
                <div>
                  <dt className="text-slate-500">City</dt>
                  <dd className="text-slate-900 mt-0.5">{organization?.city}</dd>
                </div>
              </dl>
              <p className="text-xs text-slate-600 border-t border-slate-100 pt-2">
                <strong>Evidence:</strong> {organization?.evidenceSummary}
              </p>
            </div>

            <div className="glass-panel rounded-2xl p-6 space-y-4">
              <div className="flex items-center justify-between gap-3">
                <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                  <KeyRound className="h-4 w-4 text-blue-600" aria-hidden="true" />
                  <span>Cryptographic Signing Keys</span>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmRotateKey(true)}
                  disabled={busy || confirmRotateKey}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-3 py-1.5 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  Rotate Signing Key
                </button>
              </div>

              {confirmRotateKey && (
                <div className="rounded-xl border border-amber-200 bg-amber-50 p-3.5 text-xs space-y-2">
                  <p className="font-semibold text-amber-900">
                    Rotate corporate ECDSA P-256 signing key? Existing offers remain verifiable under
                    prior rotated keys.
                  </p>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={async () => {
                        await handleRotateKey();
                        setConfirmRotateKey(false);
                      }}
                      className="rounded-lg bg-[#1e3a6e] px-3 py-1.5 font-medium text-white hover:bg-[#162d57] cursor-pointer"
                    >
                      Confirm Key Rotation
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmRotateKey(false)}
                      className="rounded-lg border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}

              <div className="space-y-2.5">
                {publicSigningKeys.map((k) => (
                  <div
                    key={k.keyId}
                    className="rounded-xl border border-slate-200/80 bg-white/80 p-3 text-xs space-y-1"
                  >
                    <div className="flex justify-between font-semibold">
                      <span className="font-mono text-slate-900">{k.keyId}</span>
                      <span className={k.status === 'active' ? 'text-emerald-700' : 'text-slate-500'}>
                        {k.status.toUpperCase()}
                      </span>
                    </div>
                    <p className="font-mono text-[11px] text-slate-600">
                      {k.algorithm} · Fingerprint: {k.fingerprint}
                    </p>
                  </div>
                ))}
              </div>

              <p className="flex items-start gap-2 text-[11px] text-slate-600">
                <Lock className="h-3.5 w-3.5 shrink-0 mt-0.5" aria-hidden="true" />
                <span>
                  Private signing keys remain isolated inside the server KMS vault and can never be
                  exported by company administrators.
                </span>
              </p>
            </div>
          </div>

          {/* Authorized Issuer Registry */}
          <div className="lg:col-span-6 space-y-5">
            <form onSubmit={handleAddIssuer} className="glass-panel rounded-2xl p-6 space-y-3">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <UserPlus className="h-4 w-4 text-blue-600" aria-hidden="true" />
                <span>Authorize New HR Offer Signatory</span>
              </div>
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <input
                  type="text"
                  required
                  aria-label="HR Signatory Full Name"
                  placeholder="Full Name"
                  value={issuerName}
                  onChange={(e) => setIssuerName(e.target.value)}
                  className="rounded-lg border border-slate-300/90 bg-white/90 px-3 py-1.5 text-xs"
                />
                <input
                  type="email"
                  required
                  aria-label="HR Signatory Corporate Email"
                  placeholder="Corporate Email"
                  value={issuerEmail}
                  onChange={(e) => setIssuerEmail(e.target.value)}
                  className="rounded-lg border border-slate-300/90 bg-white/90 px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label="HR Signatory Role Title"
                  placeholder="Role Title"
                  value={roleTitle}
                  onChange={(e) => setRoleTitle(e.target.value)}
                  className="rounded-lg border border-slate-300/90 bg-white/90 px-3 py-1.5 text-xs"
                />
              </div>
              <button
                type="submit"
                disabled={busy}
                className="rounded-lg bg-blue-600 px-4 py-2 text-xs font-medium text-white hover:bg-blue-700 cursor-pointer"
              >
                Grant Issuer Authority
              </button>
            </form>

            <div className="glass-panel rounded-2xl p-6 space-y-3">
              <h2 className="text-sm font-bold text-slate-900">Authorized Issuer Registry</h2>
              <div className="divide-y divide-slate-100">
                {issuerAuthorizations.map((auth) => (
                  <div key={auth.id} className="py-3 flex items-center justify-between gap-4 text-xs">
                    <div>
                      <p className="font-semibold text-slate-900">{auth.issuerName}</p>
                      <p className="text-slate-500">
                        {auth.roleTitle} · {auth.issuerEmail}
                      </p>
                      <p className="font-mono text-[11px] text-slate-500">Key: {auth.keyId}</p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span
                        className={`font-semibold ${
                          auth.status === 'active' ? 'text-emerald-700' : 'text-red-700'
                        }`}
                      >
                        {auth.status}
                      </span>
                      {auth.status === 'active' ? (
                        confirmSuspendId === auth.id ? (
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={async () => {
                                await handleToggleIssuerStatus(auth.id, 'suspended');
                                setConfirmSuspendId(null);
                              }}
                              className="rounded bg-amber-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-amber-800 cursor-pointer"
                            >
                              Confirm Suspend
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmSuspendId(null)}
                              className="rounded border border-slate-300 px-2 py-1 text-[11px] text-slate-700 cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmSuspendId(auth.id)}
                            className="text-amber-700 hover:underline cursor-pointer"
                          >
                            Suspend
                          </button>
                        )
                      ) : (
                        <button
                          type="button"
                          onClick={() => handleToggleIssuerStatus(auth.id, 'active')}
                          className="text-emerald-700 hover:underline cursor-pointer"
                        >
                          Reactivate
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Company Offer Registry */}
      {(activeTab === 'company-overview' || activeTab === 'offer-registry') && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <h2 className="text-sm font-bold text-slate-900">
            Immutable Company Offer Registry ({offers.length})
          </h2>
          <div className="overflow-x-auto border border-slate-200/80 rounded-xl bg-white/80">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="px-3 py-2.5 font-semibold">Offer Code</th>
                  <th className="px-3 py-2.5 font-semibold">Candidate</th>
                  <th className="px-3 py-2.5 font-semibold">Role</th>
                  <th className="px-3 py-2.5 font-semibold text-right">CTC (INR)</th>
                  <th className="px-3 py-2.5 font-semibold">Version</th>
                  <th className="px-3 py-2.5 font-semibold">Lifecycle</th>
                  <th className="px-3 py-2.5 font-semibold">Issuer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {offers.map((o) => (
                  <tr key={o.id} className="hover:bg-slate-50/70">
                    <td className="px-3 py-2.5 font-mono font-semibold text-slate-900">
                      {o.offerCode}
                    </td>
                    <td className="px-3 py-2.5 text-slate-800">{o.candidateName}</td>
                    <td className="px-3 py-2.5 text-slate-700">{o.jobTitle}</td>
                    <td className="px-3 py-2.5 text-right font-mono tabular-nums text-slate-900">
                      ₹{o.totalCtcInr.toLocaleString('en-IN')}
                    </td>
                    <td className="px-3 py-2.5 font-mono">v{o.currentVersion}</td>
                    <td className="px-3 py-2.5">
                      <span className="inline-flex items-center gap-1 text-emerald-700 font-medium">
                        <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                        {o.lifecycleStatus}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-slate-600">{o.issuerName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {(activeTab === 'company-overview' || activeTab === 'offer-registry') && ledgerBlocks.length > 0 && (
        <div className="glass-panel rounded-2xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Immutable Hash-Chain Verification Ledger
              </h2>
              <p className="text-xs text-slate-500">
                Cryptographically chained SHA-256 verification blocks for signed offers, amendments, and key rotations
              </p>
            </div>
            <span
              className={`text-xs font-semibold ${
                ledgerVerification?.valid !== false ? 'text-emerald-700' : 'text-red-700'
              }`}
            >
              {ledgerVerification?.valid !== false
                ? `Chain Verified · ${ledgerVerification?.checkedBlocks ?? ledgerBlocks.length} block(s)`
                : 'Chain Integrity Mismatch'}
            </span>
          </div>

          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            {ledgerBlocks.slice(0, 6).map((b) => (
              <div
                key={b.blockHash}
                className="rounded-xl border border-slate-200/80 bg-white/80 p-3.5 text-xs space-y-1.5"
              >
                <div className="flex items-center justify-between font-mono text-[11px] text-slate-500 tabular-nums">
                  <span className="font-semibold text-slate-900">Block #{b.blockIndex}</span>
                  <span>{b.eventType}</span>
                </div>
                <p className="font-medium text-slate-800 line-clamp-2">{b.summary}</p>
                <p className="font-mono text-[10px] text-slate-500 truncate">
                  Hash: {b.blockHash.slice(0, 20)}…
                </p>
                <p className="font-mono text-[10px] text-slate-500 truncate">
                  Prev: {b.previousHash.slice(0, 20)}…
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};
