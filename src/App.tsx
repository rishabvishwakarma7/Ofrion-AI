import { useCallback, useEffect, useState } from 'react';
import { LandingPage } from './components/LandingPage';
import { WorkspaceShell, type PersonaOption } from './components/WorkspaceShell';
import { AtsAnalyzer } from './components/candidate/AtsAnalyzer';
import { CandidateDashboard } from './components/candidate/CandidateDashboard';
import { CandidateJobs } from './components/candidate/CandidateJobs';
import { CareerStudio } from './components/candidate/CareerStudio';
import { InterviewCoach } from './components/candidate/InterviewCoach';
import { OfferPassportWallet } from './components/candidate/OfferPassportWallet';
import { HrDashboard } from './components/hr/HrDashboard';
import { HrOffersConsole } from './components/hr/HrOffersConsole';
import { HrPipeline } from './components/hr/HrPipeline';
import { OfferIntegrityConsole } from './components/hr/OfferIntegrityConsole';
import { OfferProofVerifierConsole } from './components/hr/OfferProofVerifierConsole';
import { CompanyPortal } from './components/admin/CompanyPortal';
import { PlatformAdminPortal } from './components/admin/PlatformAdminPortal';
import {
  ConsentSharingAuditView,
  EcosystemTransparencyHub,
  FraudAndBlacklistHub,
} from './components/TrustPillarsViews';
import { apiRequest, setMemorySessionToken } from './lib/apiClient';
import type {
  AtsAnalysisReport,
  AuditEvent,
  EmploymentOffer,
  FraudReport,
  InterviewSession,
  IssuerAuthorization,
  JobApplication,
  JobOpening,
  LedgerBlock,
  OfferIntegrityCase,
  OfferProofPresentation,
  OfferProofRequest,
  Organization,
  PortalRole,
  PublicSigningKey,
  RecruitmentTrendMetrics,
  RestrictedBlacklistRecord,
  ResumeVersion,
  SignedOfferCredential,
  UserAccount,
} from './types/offertrust';

interface BootstrapData {
  personas: PersonaOption[];
  stats: {
    verifiedOffersCount: number;
    verifiedOrgsCount: number;
    proofsVerifiedCount: number;
    ledgerBlocksCount?: number;
    ledgerValid?: boolean;
  };
  recruitmentTrends?: RecruitmentTrendMetrics;
}

interface WorkspacePayload {
  role: PortalRole;
  user: UserAccount;
  resumes?: ResumeVersion[];
  atsReports?: AtsAnalysisReport[];
  interviewSessions?: InterviewSession[];
  jobs?: JobOpening[];
  applications?: JobApplication[];
  offers?: EmploymentOffer[];
  credentials?: SignedOfferCredential[];
  proofRequests?: OfferProofRequest[];
  proofPresentations?: OfferProofPresentation[];
  incomingPresentations?: OfferProofPresentation[];
  integrityCases?: OfferIntegrityCase[];
  organization?: Organization;
  organizations?: Organization[];
  candidateDirectory?: { id: string; name: string; email: string; title: string }[];
  issuerAuthorizations?: IssuerAuthorization[];
  publicSigningKeys?: PublicSigningKey[];
  verificationEventsCount?: number;
  fraudReports?: FraudReport[];
  blacklistRecords?: RestrictedBlacklistRecord[];
  auditEvents?: AuditEvent[];
  ledgerBlocks?: LedgerBlock[];
  ledgerVerification?: { valid: boolean; checkedBlocks: number; brokenAtIndex?: number };
  recruitmentTrends?: RecruitmentTrendMetrics;
  transparencyMetrics?: {
    totalOffers: number;
    verifiedOrganizations: number;
    pendingOrganizations: number;
    activeCredentials: number;
    offersByCompany: { organizationName: string; offersIssued: number; avgCtcInr: number }[];
  };
}

const DEFAULT_TAB_BY_ROLE: Record<PortalRole, string> = {
  candidate: 'dashboard',
  hr: 'dashboard',
  company_admin: 'company-overview',
  platform_admin: 'admin-orgs',
};

export default function App() {
  const [bootstrap, setBootstrap] = useState<BootstrapData | null>(null);
  const [workspace, setWorkspace] = useState<WorkspacePayload | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    const data = await apiRequest<BootstrapData>('/api/bootstrap');
    setBootstrap(data);
    return data;
  }, []);

  const enterWorkspace = useCallback(async (userId: string, role?: PortalRole) => {
    setLoading(true);
    setError(null);
    try {
      const authRes = await apiRequest<{
        token: string;
        user: UserAccount;
        activeRole: PortalRole;
      }>('/api/auth/session', {
        method: 'POST',
        body: JSON.stringify({ userId, role }),
      });
      setMemorySessionToken(authRes.token);
      const ws = await apiRequest<WorkspacePayload>('/api/workspace');
      setWorkspace(ws);
      setActiveTab(DEFAULT_TAB_BY_ROLE[ws.role]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleRegisterCandidate = async (
    name: string,
    email: string,
    headline: string
  ) => {
    const authRes = await apiRequest<{
      token: string;
      user: UserAccount;
      activeRole: PortalRole;
    }>('/api/auth/register-candidate', {
      method: 'POST',
      body: JSON.stringify({ name, email, headline }),
    });
    setMemorySessionToken(authRes.token);
    await loadBootstrap();
    const ws = await apiRequest<WorkspacePayload>('/api/workspace');
    setWorkspace(ws);
    setActiveTab('career-studio');
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await loadBootstrap();
        const params = new URLSearchParams(window.location.search);
        if (params.get('autostart') === '1' && mounted) {
          await enterWorkspace('user-aarav', 'candidate');
          return;
        }
      } catch (err) {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Failed to initialize OFRION.');
        }
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [enterWorkspace, loadBootstrap]);

  if (loading && !bootstrap && !workspace) {
    return (
      <div className="min-h-screen trust-ambient-bg flex items-center justify-center p-6">
        <div className="glass-panel rounded-2xl px-8 py-6 text-center space-y-2">
          <p className="text-lg font-bold text-slate-900 font-display">OFRION</p>
          <p className="text-xs text-slate-500">Loading recruitment & verification workspace...</p>
        </div>
      </div>
    );
  }

  if (!workspace) {
    return (
      <>
        {error && (
          <div className="bg-red-50 border-b border-red-200 px-6 py-2 text-xs text-red-800" role="alert">
            {error}
          </div>
        )}
        <LandingPage
          bootstrap={bootstrap}
          onEnterWorkspace={enterWorkspace}
          onRegisterCandidate={handleRegisterCandidate}
        />
      </>
    );
  }

  const updateWorkspace = (updater: (prev: WorkspacePayload) => WorkspacePayload) => {
    setWorkspace((prev) => (prev ? updater(prev) : prev));
  };

  return (
    <WorkspaceShell
      user={workspace.user}
      activeRole={workspace.role}
      activeTab={activeTab}
      personas={bootstrap?.personas || []}
      onSelectTab={setActiveTab}
      onSwitchPersona={enterWorkspace}
      onExitToLanding={() => {
        setMemorySessionToken(null);
        setWorkspace(null);
        void loadBootstrap();
      }}
    >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </div>
      )}

      {/* CANDIDATE PORTAL */}
      {workspace.role === 'candidate' && (
        <>
          {activeTab === 'dashboard' && (
            <CandidateDashboard
              user={workspace.user}
              resumes={workspace.resumes || []}
              atsReports={workspace.atsReports || []}
              interviewSessions={workspace.interviewSessions || []}
              applications={workspace.applications || []}
              offers={workspace.offers || []}
              credentials={workspace.credentials || []}
              proofRequests={workspace.proofRequests || []}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'career-studio' && (
            <CareerStudio
              resumes={workspace.resumes || []}
              onResumeSaved={(saved) =>
                updateWorkspace((prev) => {
                  const list = prev.resumes || [];
                  const exists = list.some((r) => r.id === saved.id);
                  return {
                    ...prev,
                    resumes: exists
                      ? list.map((r) => (r.id === saved.id ? saved : r))
                      : [saved, ...list],
                  };
                })
              }
            />
          )}
          {activeTab === 'ats-analyzer' && (
            <AtsAnalyzer
              resumes={workspace.resumes || []}
              jobs={workspace.jobs || []}
              reports={workspace.atsReports || []}
              onReportCreated={(rep) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  atsReports: [rep, ...(prev.atsReports || [])],
                }))
              }
            />
          )}
          {activeTab === 'interview-coach' && (
            <InterviewCoach
              sessions={workspace.interviewSessions || []}
              onSessionUpdated={(sess) =>
                updateWorkspace((prev) => {
                  const list = prev.interviewSessions || [];
                  const exists = list.some((s) => s.id === sess.id);
                  return {
                    ...prev,
                    interviewSessions: exists
                      ? list.map((s) => (s.id === sess.id ? sess : s))
                      : [sess, ...list],
                  };
                })
              }
            />
          )}
          {activeTab === 'jobs' && (
            <CandidateJobs
              jobs={workspace.jobs || []}
              resumes={workspace.resumes || []}
              applications={workspace.applications || []}
              onApplicationAdded={(app) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  applications: [app, ...(prev.applications || [])],
                }))
              }
              onApplicationUpdated={(app) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  applications: (prev.applications || []).map((a) =>
                    a.id === app.id ? app : a
                  ),
                }))
              }
            />
          )}
          {(activeTab === 'offer-passport' || activeTab === 'integrity-detector') && (
            <OfferPassportWallet
              focusSection={activeTab === 'integrity-detector' ? 'integrity' : 'consent'}
              offers={workspace.offers || []}
              credentials={workspace.credentials || []}
              proofRequests={workspace.proofRequests || []}
              proofPresentations={workspace.proofPresentations || []}
              integrityCases={workspace.integrityCases || []}
              onOfferUpdated={(offer) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  offers: (prev.offers || []).map((o) =>
                    o.id === offer.id ? offer : o
                  ),
                }))
              }
              onIntegrityCaseAdded={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: [ic, ...(prev.integrityCases || [])],
                }))
              }
              onPresentationCreated={(pres, reqId) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  proofPresentations: [pres, ...(prev.proofPresentations || [])],
                  proofRequests: (prev.proofRequests || []).map((r) =>
                    r.id === reqId
                      ? { ...r, status: 'presented', presentationId: pres.id }
                      : r
                  ),
                }))
              }
              onPresentationRevoked={(pres) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  proofPresentations: (prev.proofPresentations || []).map((p) =>
                    p.id === pres.id ? pres : p
                  ),
                }))
              }
            />
          )}
          {activeTab === 'ecosystem-transparency' && (
            <EcosystemTransparencyHub
              recruitmentTrends={workspace.recruitmentTrends}
              ledgerBlocks={workspace.ledgerBlocks || []}
              ledgerVerification={workspace.ledgerVerification}
              transparencyMetrics={workspace.transparencyMetrics}
              auditEvents={workspace.auditEvents || []}
            />
          )}
          {activeTab === 'fraud-blacklist' && (
            <FraudAndBlacklistHub
              fraudReports={workspace.fraudReports || []}
              blacklistRecords={workspace.blacklistRecords || []}
              onReportSubmitted={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: [fr, ...(prev.fraudReports || [])],
                }))
              }
            />
          )}
        </>
      )}

      {/* HR PORTAL */}
      {workspace.role === 'hr' && (
        <>
          {activeTab === 'dashboard' && (
            <HrDashboard
              user={workspace.user}
              organization={workspace.organization}
              jobs={workspace.jobs || []}
              applications={workspace.applications || []}
              offers={workspace.offers || []}
              integrityCases={workspace.integrityCases || []}
              proofRequests={workspace.proofRequests || []}
              recruitmentTrends={workspace.recruitmentTrends}
              onNavigate={setActiveTab}
            />
          )}
          {activeTab === 'pipeline' && (
            <HrPipeline
              jobs={workspace.jobs || []}
              applications={workspace.applications || []}
              interviewSessions={workspace.interviewSessions || []}
              onJobCreated={(job) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  jobs: [job, ...(prev.jobs || [])],
                }))
              }
              onApplicationUpdated={(app) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  applications: (prev.applications || []).map((a) =>
                    a.id === app.id ? app : a
                  ),
                }))
              }
            />
          )}
          {activeTab === 'offers' && (
            <HrOffersConsole
              user={workspace.user}
              offers={workspace.offers || []}
              candidateDirectory={workspace.candidateDirectory || []}
              onOfferCreated={(offer) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  offers: [offer, ...(prev.offers || [])],
                }))
              }
              onOfferUpdated={(offer) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  offers: (prev.offers || []).map((o) =>
                    o.id === offer.id ? offer : o
                  ),
                }))
              }
            />
          )}
          {activeTab === 'offer-integrity' && (
            <OfferIntegrityConsole
              cases={workspace.integrityCases || []}
              onCaseCreated={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: [ic, ...(prev.integrityCases || [])],
                }))
              }
              onCaseUpdated={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: (prev.integrityCases || []).map((c) =>
                    c.id === ic.id ? ic : c
                  ),
                }))
              }
              onFraudReportCreated={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: [fr, ...(prev.fraudReports || [])],
                }))
              }
            />
          )}
          {activeTab === 'offer-proof' && (
            <OfferProofVerifierConsole
              candidateDirectory={workspace.candidateDirectory || []}
              proofRequests={workspace.proofRequests || []}
              incomingPresentations={workspace.incomingPresentations || []}
              onRequestCreated={(req) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  proofRequests: [req, ...(prev.proofRequests || [])],
                }))
              }
              onPresentationVerified={(presId, vr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  incomingPresentations: (prev.incomingPresentations || []).map((p) =>
                    p.id === presId ? { ...p, verificationResult: vr } : p
                  ),
                }))
              }
            />
          )}
          {activeTab === 'ecosystem-transparency' && (
            <EcosystemTransparencyHub
              recruitmentTrends={workspace.recruitmentTrends}
              ledgerBlocks={workspace.ledgerBlocks || []}
              ledgerVerification={workspace.ledgerVerification}
              transparencyMetrics={workspace.transparencyMetrics}
              auditEvents={workspace.auditEvents || []}
            />
          )}
          {activeTab === 'fraud-blacklist' && (
            <FraudAndBlacklistHub
              fraudReports={workspace.fraudReports || []}
              blacklistRecords={workspace.blacklistRecords || []}
              onReportSubmitted={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: [fr, ...(prev.fraudReports || [])],
                }))
              }
            />
          )}
        </>
      )}

      {/* COMPANY ADMIN PORTAL */}
      {workspace.role === 'company_admin' && (
        <>
          {(activeTab === 'company-overview' ||
            activeTab === 'issuers' ||
            activeTab === 'offer-registry') && (
            <CompanyPortal
              activeTab={activeTab}
              user={workspace.user}
              organization={workspace.organization}
              issuerAuthorizations={workspace.issuerAuthorizations || []}
              publicSigningKeys={workspace.publicSigningKeys || []}
              offers={workspace.offers || []}
              verificationEventsCount={workspace.verificationEventsCount || 0}
              ledgerBlocks={workspace.ledgerBlocks || []}
              ledgerVerification={workspace.ledgerVerification}
              onNavigate={setActiveTab}
              onIssuerAdded={(auth) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  issuerAuthorizations: [auth, ...(prev.issuerAuthorizations || [])],
                }))
              }
              onIssuerUpdated={(auth) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  issuerAuthorizations: (prev.issuerAuthorizations || []).map((a) =>
                    a.id === auth.id ? auth : a
                  ),
                }))
              }
              onKeyRotated={(newKey) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  publicSigningKeys: [
                    newKey,
                    ...(prev.publicSigningKeys || []).map((k) =>
                      k.status === 'active' ? { ...k, status: 'rotated' as const } : k
                    ),
                  ],
                }))
              }
            />
          )}
          {activeTab === 'integrity-detector' && (
            <OfferIntegrityConsole
              cases={workspace.integrityCases || []}
              onCaseCreated={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: [ic, ...(prev.integrityCases || [])],
                }))
              }
              onCaseUpdated={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: (prev.integrityCases || []).map((c) =>
                    c.id === ic.id ? ic : c
                  ),
                }))
              }
              onFraudReportCreated={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: [fr, ...(prev.fraudReports || [])],
                }))
              }
            />
          )}
          {activeTab === 'consent-sharing' && (
            <ConsentSharingAuditView presentations={workspace.incomingPresentations || []} />
          )}
          {activeTab === 'ecosystem-transparency' && (
            <EcosystemTransparencyHub
              recruitmentTrends={workspace.recruitmentTrends}
              ledgerBlocks={workspace.ledgerBlocks || []}
              ledgerVerification={workspace.ledgerVerification}
              transparencyMetrics={workspace.transparencyMetrics}
              auditEvents={workspace.auditEvents || []}
            />
          )}
          {activeTab === 'fraud-blacklist' && (
            <FraudAndBlacklistHub
              fraudReports={workspace.fraudReports || []}
              blacklistRecords={workspace.blacklistRecords || []}
              onReportSubmitted={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: [fr, ...(prev.fraudReports || [])],
                }))
              }
            />
          )}
        </>
      )}

      {/* PLATFORM ADMIN PORTAL */}
      {workspace.role === 'platform_admin' && (
        <>
          {(activeTab === 'admin-orgs' ||
            activeTab === 'admin-fraud' ||
            activeTab === 'admin-audit') && (
            <PlatformAdminPortal
              activeTab={activeTab}
              user={workspace.user}
              organizations={workspace.organizations || []}
              fraudReports={workspace.fraudReports || []}
              blacklistRecords={workspace.blacklistRecords || []}
              auditEvents={workspace.auditEvents || []}
              ledgerBlocks={workspace.ledgerBlocks || []}
              ledgerVerification={workspace.ledgerVerification}
              recruitmentTrends={workspace.recruitmentTrends}
              transparencyMetrics={workspace.transparencyMetrics}
              onNavigate={setActiveTab}
              onOrganizationUpdated={(org) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  organizations: (prev.organizations || []).map((o) =>
                    o.id === org.id ? org : o
                  ),
                }))
              }
              onFraudReportUpdated={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: (prev.fraudReports || []).map((f) =>
                    f.id === fr.id ? fr : f
                  ),
                }))
              }
              onBlacklistUpdated={(bl) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  blacklistRecords: (prev.blacklistRecords || []).map((b) =>
                    b.id === bl.id ? bl : b
                  ),
                }))
              }
            />
          )}
          {activeTab === 'integrity-detector' && (
            <OfferIntegrityConsole
              cases={workspace.integrityCases || []}
              onCaseCreated={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: [ic, ...(prev.integrityCases || [])],
                }))
              }
              onCaseUpdated={(ic) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  integrityCases: (prev.integrityCases || []).map((c) =>
                    c.id === ic.id ? ic : c
                  ),
                }))
              }
              onFraudReportCreated={(fr) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  fraudReports: [fr, ...(prev.fraudReports || [])],
                }))
              }
            />
          )}
          {activeTab === 'consent-sharing' && (
            <ConsentSharingAuditView presentations={workspace.incomingPresentations || []} />
          )}
        </>
      )}
    </WorkspaceShell>
  );
}
