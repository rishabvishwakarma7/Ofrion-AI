import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import type { PersonaOption } from './components/WorkspaceShell';
import type { HrDirectoryCandidate } from './components/hr/CandidateProfileDrawer';

const LandingPage = lazy(() =>
  import('./components/LandingPage').then((m) => ({ default: m.LandingPage }))
);
const AuthScreen = lazy(() =>
  import('./components/AuthScreen').then((m) => ({ default: m.AuthScreen }))
);
const WorkspaceShell = lazy(() =>
  import('./components/WorkspaceShell').then((m) => ({ default: m.WorkspaceShell }))
);

const ApplicationDetailsView = lazy(() =>
  import('./components/candidate/ApplicationDetailsView').then((m) => ({
    default: m.ApplicationDetailsView,
  }))
);
const AtsAnalyzer = lazy(() =>
  import('./components/candidate/AtsAnalyzer').then((m) => ({ default: m.AtsAnalyzer }))
);
const CandidateDashboard = lazy(() =>
  import('./components/candidate/CandidateDashboard').then((m) => ({
    default: m.CandidateDashboard,
  }))
);
const CandidateProfileView = lazy(() =>
  import('./components/candidate/CandidateProfileView').then((m) => ({
    default: m.CandidateProfileView,
  }))
);
const CareerStudio = lazy(() =>
  import('./components/candidate/CareerStudio').then((m) => ({ default: m.CareerStudio }))
);
const FindJobsView = lazy(() =>
  import('./components/candidate/FindJobsView').then((m) => ({ default: m.FindJobsView }))
);
const InterviewCoach = lazy(() =>
  import('./components/candidate/InterviewCoach').then((m) => ({ default: m.InterviewCoach }))
);
const CandidateInterviewsView = lazy(() =>
  import('./components/candidate/InterviewsAndNotificationsView').then((m) => ({
    default: m.CandidateInterviewsView,
  }))
);
const NotificationCenterView = lazy(() =>
  import('./components/candidate/InterviewsAndNotificationsView').then((m) => ({
    default: m.NotificationCenterView,
  }))
);
const JobDetailsView = lazy(() =>
  import('./components/candidate/JobDetailsView').then((m) => ({ default: m.JobDetailsView }))
);
const MyApplicationsView = lazy(() =>
  import('./components/candidate/MyApplicationsView').then((m) => ({
    default: m.MyApplicationsView,
  }))
);
const OfferPassportWallet = lazy(() =>
  import('./components/candidate/OfferPassportWallet').then((m) => ({
    default: m.OfferPassportWallet,
  }))
);
const SavedJobsView = lazy(() =>
  import('./components/candidate/SavedJobsView').then((m) => ({ default: m.SavedJobsView }))
);
const SmartApplyWizard = lazy(() =>
  import('./components/candidate/SmartApplyWizard').then((m) => ({ default: m.SmartApplyWizard }))
);
const HrCandidateDirectoryView = lazy(() =>
  import('./components/hr/CandidateProfileDrawer').then((m) => ({
    default: m.HrCandidateDirectoryView,
  }))
);
const HrDashboard = lazy(() =>
  import('./components/hr/HrDashboard').then((m) => ({ default: m.HrDashboard }))
);
const HrFeedbackConsole = lazy(() =>
  import('./components/hr/HrFeedbackConsole').then((m) => ({ default: m.HrFeedbackConsole }))
);
const HrOffersConsole = lazy(() =>
  import('./components/hr/HrOffersConsole').then((m) => ({ default: m.HrOffersConsole }))
);
const HrPipeline = lazy(() =>
  import('./components/hr/HrPipeline').then((m) => ({ default: m.HrPipeline }))
);
const OfferIntegrityConsole = lazy(() =>
  import('./components/hr/OfferIntegrityConsole').then((m) => ({
    default: m.OfferIntegrityConsole,
  }))
);
const OfferProofVerifierConsole = lazy(() =>
  import('./components/hr/OfferProofVerifierConsole').then((m) => ({
    default: m.OfferProofVerifierConsole,
  }))
);
const CompanyPortal = lazy(() =>
  import('./components/admin/CompanyPortal').then((m) => ({ default: m.CompanyPortal }))
);
const PlatformAdminPortal = lazy(() =>
  import('./components/admin/PlatformAdminPortal').then((m) => ({
    default: m.PlatformAdminPortal,
  }))
);
const ConsentSharingAuditView = lazy(() =>
  import('./components/TrustPillarsViews').then((m) => ({ default: m.ConsentSharingAuditView }))
);
const EcosystemTransparencyHub = lazy(() =>
  import('./components/TrustPillarsViews').then((m) => ({
    default: m.EcosystemTransparencyHub,
  }))
);
const FraudAndBlacklistHub = lazy(() =>
  import('./components/TrustPillarsViews').then((m) => ({ default: m.FraudAndBlacklistHub }))
);
import { apiRequest, setMemorySessionToken } from './lib/apiClient';
import { getNormalizedStatus } from './lib/jobManager';
import type {
  ApplicationEvent,
  ApplicationMessage,
  ApplicationPrivateRecord,
  AppNotification,
  AtsAnalysisReport,
  AuditEvent,
  CandidateProcessFeedback,
  CandidateProfile,
  EmploymentOffer,
  FraudReport,
  HrEvaluationFeedback,
  InterviewInvite,
  InterviewSession,
  IssuerAuthorization,
  JobApplication,
  LedgerBlock,
  OfferIntegrityCase,
  OfferProofPresentation,
  OfferProofRequest,
  Organization,
  PortalRole,
  PublicJobProjection,
  PublicSigningKey,
  RecruitmentTrendMetrics,
  RestrictedBlacklistRecord,
  ResumeVersion,
  SavedJobRecord,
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
  isDemoSession?: boolean;
  candidateProfile?: CandidateProfile;
  resumes?: ResumeVersion[];
  atsReports?: AtsAnalysisReport[];
  interviewSessions?: InterviewSession[];
  jobs?: PublicJobProjection[];
  applications?: JobApplication[];
  applicationEvents?: ApplicationEvent[];
  applicationPrivate?: ApplicationPrivateRecord[];
  savedJobs?: SavedJobRecord[];
  interviewInvites?: InterviewInvite[];
  applicationMessages?: ApplicationMessage[];
  notifications?: AppNotification[];
  hrFeedbacks?: HrEvaluationFeedback[];
  candidateProcessFeedbacks?: CandidateProcessFeedback[];
  offers?: EmploymentOffer[];
  credentials?: SignedOfferCredential[];
  proofRequests?: OfferProofRequest[];
  proofPresentations?: OfferProofPresentation[];
  incomingPresentations?: OfferProofPresentation[];
  integrityCases?: OfferIntegrityCase[];
  organization?: Organization;
  organizations?: Organization[];
  candidateDirectory?: HrDirectoryCandidate[];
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
  const [authMode, setAuthMode] = useState<'signin' | 'register' | null>(null);
  const [activeTab, setActiveTab] = useState<string>('dashboard');
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  // Sub-view navigation state for Candidate Job Application Manager
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [applyJobId, setApplyJobId] = useState<string | null>(null);
  const [selectedApplicationId, setSelectedApplicationId] = useState<string | null>(null);
  const [coachJobTitle, setCoachJobTitle] = useState<string>('');

  const clearSubViews = () => {
    setSelectedJobId(null);
    setApplyJobId(null);
    setSelectedApplicationId(null);
  };

  const navigateTab = (tabId: string) => {
    clearSubViews();
    setActiveTab(tabId);
  };

  const loadBootstrap = useCallback(async () => {
    const data = await apiRequest<BootstrapData>('/api/bootstrap');
    setBootstrap(data);
    return data;
  }, []);

  const enterWorkspace = useCallback(async (userId: string, role?: PortalRole) => {
    setLoading(true);
    setError(null);
    clearSubViews();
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
      setAuthMode(null);
      setActiveTab(DEFAULT_TAB_BY_ROLE[ws.role]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load workspace.');
    } finally {
      setLoading(false);
    }
  }, []);

  const handleLogin = async (email: string, password: string) => {
    const authRes = await apiRequest<{
      token: string;
      user: UserAccount;
      activeRole: PortalRole;
    }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password }),
    });
    setMemorySessionToken(authRes.token);
    await loadBootstrap();
    const ws = await apiRequest<WorkspacePayload>('/api/workspace');
    setWorkspace(ws);
    setAuthMode(null);
    clearSubViews();
    setActiveTab(DEFAULT_TAB_BY_ROLE[ws.role]);
  };

  const handleRegisterCandidate = async (params: {
    name: string;
    email: string;
    headline: string;
    password?: string;
    location?: string;
  }) => {
    const authRes = await apiRequest<{
      token: string;
      user: UserAccount;
      activeRole: PortalRole;
    }>('/api/auth/register-candidate', {
      method: 'POST',
      body: JSON.stringify(params),
    });
    setMemorySessionToken(authRes.token);
    await loadBootstrap();
    const ws = await apiRequest<WorkspacePayload>('/api/workspace');
    setWorkspace(ws);
    setAuthMode(null);
    clearSubViews();
    setActiveTab('my-profile');
  };

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        await loadBootstrap();
        const params = new URLSearchParams(window.location.search);
        if (params.get('view') === 'login' && mounted) {
          setAuthMode('signin');
          return;
        }
        if (params.get('view') === 'register' && mounted) {
          setAuthMode('register');
          return;
        }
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
          <p className="text-xs text-slate-500">Loading recruitment &amp; verification workspace...</p>
        </div>
      </div>
    );
  }

  if (!workspace) {
    if (authMode) {
      return (
        <Suspense
          fallback={
            <div className="min-h-screen trust-ambient-bg flex items-center justify-center p-6">
              <div className="glass-panel rounded-2xl px-8 py-6 text-xs text-slate-600">
                Loading sign-in portal...
              </div>
            </div>
          }
        >
          <AuthScreen
            initialTab={authMode}
            onLogin={handleLogin}
            onRegisterCandidate={handleRegisterCandidate}
            onQuickDemoEnter={enterWorkspace}
            onBackToLanding={() => setAuthMode(null)}
          />
        </Suspense>
      );
    }

    return (
      <>
        {error && (
          <div className="bg-red-50 border-b border-red-200 px-6 py-2 text-xs text-red-800" role="alert">
            {error}
          </div>
        )}
        <Suspense
          fallback={
            <div className="min-h-screen trust-ambient-bg flex items-center justify-center p-6">
              <div className="glass-panel rounded-2xl px-8 py-6 text-xs text-slate-600">
                Loading OFRION...
              </div>
            </div>
          }
        >
          <LandingPage
            bootstrap={bootstrap}
            onEnterWorkspace={enterWorkspace}
            onOpenAuth={(tab = 'signin') => setAuthMode(tab)}
            onRegisterCandidate={(name, email, headline) =>
              handleRegisterCandidate({ name, email, headline })
            }
          />
        </Suspense>
      </>
    );
  }

  const updateWorkspace = (updater: (prev: WorkspacePayload) => WorkspacePayload) => {
    setWorkspace((prev) => (prev ? updater(prev) : prev));
  };

  const handleToggleSaveJob = async (jobId: string, currentlySaved: boolean) => {
    setError(null);
    try {
      if (currentlySaved) {
        await apiRequest(`/api/jobs/${jobId}/save`, { method: 'DELETE' });
        updateWorkspace((prev) => ({
          ...prev,
          savedJobs: (prev.savedJobs || []).filter((s) => s.jobId !== jobId),
        }));
      } else {
        const record = await apiRequest<SavedJobRecord>(`/api/jobs/${jobId}/save`, {
          method: 'POST',
        });
        updateWorkspace((prev) => {
          const list = prev.savedJobs || [];
          if (list.some((s) => s.jobId === jobId)) return prev;
          return { ...prev, savedJobs: [record, ...list] };
        });
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update saved jobs.');
    }
  };

  const openJobDetails = (jobId: string) => {
    setApplyJobId(null);
    setSelectedApplicationId(null);
    setSelectedJobId(jobId);
    setActiveTab('jobs');
  };

  const openSmartApply = (jobId: string) => {
    setSelectedApplicationId(null);
    setSelectedJobId(jobId);
    setApplyJobId(jobId);
    setActiveTab('jobs');
  };

  const openApplicationDetails = (applicationId: string) => {
    setSelectedJobId(null);
    setApplyJobId(null);
    setSelectedApplicationId(applicationId);
    setActiveTab('applications');
  };

  const openCoachWithRole = (jobTitle: string) => {
    setCoachJobTitle(jobTitle);
    clearSubViews();
    setActiveTab('interview-coach');
  };

  const candidateTimeZone = workspace.user.preferredTimeZone || 'Asia/Kolkata';
  const candidateJobs = workspace.jobs || [];
  const candidateApplications = workspace.applications || [];
  const candidateSavedJobs = workspace.savedJobs || [];
  const candidateInterviews = workspace.interviewInvites || [];
  const candidateNotifications = workspace.notifications || [];
  const unreadNotifsCount = candidateNotifications.filter((n) => !n.isRead).length;
  const awaitingIntvsCount = candidateInterviews.filter(
    (i) => i.interviewStatus === 'invited' || i.interviewStatus === 'awaiting_response'
  ).length;

  const activeJobForDetails = selectedJobId
    ? candidateJobs.find((j) => j.id === selectedJobId) || null
    : null;
  const activeJobForWizard = applyJobId
    ? candidateJobs.find((j) => j.id === applyJobId) || null
    : null;
  const activeApplication = selectedApplicationId
    ? candidateApplications.find((a) => a.id === selectedApplicationId) || null
    : null;

  return (
    <Suspense
      fallback={
        <div className="min-h-screen trust-ambient-bg flex items-center justify-center p-6">
          <div className="glass-panel rounded-2xl px-8 py-6 text-xs text-slate-600">
            Loading workspace shell...
          </div>
        </div>
      }
    >
      <WorkspaceShell
        user={workspace.user}
        activeRole={workspace.role}
        activeTab={activeTab}
        personas={bootstrap?.personas || []}
        unreadNotificationsCount={unreadNotifsCount}
        awaitingInterviewsCount={awaitingIntvsCount}
        isDemoSession={Boolean(workspace.isDemoSession)}
        onSelectTab={navigateTab}
        onSwitchPersona={enterWorkspace}
        onExitToLanding={() => {
          setMemorySessionToken(null);
          setWorkspace(null);
          setAuthMode(null);
          clearSubViews();
          void loadBootstrap();
        }}
        onOpenSignIn={() => {
          setMemorySessionToken(null);
          setWorkspace(null);
          clearSubViews();
          setAuthMode('signin');
          void loadBootstrap();
        }}
      >
      {error && (
        <div className="mb-4 rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs text-red-800" role="alert">
          {error}
        </div>
      )}

      <Suspense
        fallback={
          <div className="glass-panel rounded-2xl p-8 text-center text-xs text-slate-600">
            Loading workspace module...
          </div>
        }
      >

      {/* CANDIDATE PORTAL */}
      {workspace.role === 'candidate' && (
        <>
          {activeTab === 'dashboard' && (
            <CandidateDashboard
              user={workspace.user}
              candidateProfile={workspace.candidateProfile}
              resumes={workspace.resumes || []}
              atsReports={workspace.atsReports || []}
              interviewSessions={workspace.interviewSessions || []}
              applications={candidateApplications}
              jobs={candidateJobs}
              savedJobs={candidateSavedJobs}
              interviewInvites={candidateInterviews}
              applicationEvents={workspace.applicationEvents || []}
              notifications={candidateNotifications}
              offers={workspace.offers || []}
              credentials={workspace.credentials || []}
              proofRequests={workspace.proofRequests || []}
              onNavigate={navigateTab}
              onViewJob={openJobDetails}
              onViewApplication={openApplicationDetails}
              onOpenCoach={openCoachWithRole}
            />
          )}

          {activeTab === 'my-profile' && workspace.candidateProfile && (
            <CandidateProfileView
              profile={workspace.candidateProfile}
              onProfileSaved={(savedProfile, updatedUser) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  candidateProfile: savedProfile,
                  user: updatedUser ? { ...prev.user, ...updatedUser } : prev.user,
                }))
              }
            />
          )}

          {activeTab === 'jobs' && (
            <>
              {activeJobForWizard ? (
                <SmartApplyWizard
                  user={workspace.user}
                  job={activeJobForWizard}
                  resumes={workspace.resumes || []}
                  onCancel={() => setApplyJobId(null)}
                  onSubmitted={({ application, event }) =>
                    updateWorkspace((prev) => ({
                      ...prev,
                      applications: [
                        application,
                        ...(prev.applications || []).filter((a) => a.id !== application.id),
                      ],
                      applicationEvents: [event, ...(prev.applicationEvents || [])],
                    }))
                  }
                  onViewApplication={openApplicationDetails}
                />
              ) : activeJobForDetails ? (
                <JobDetailsView
                  job={activeJobForDetails}
                  resumes={workspace.resumes || []}
                  isSaved={candidateSavedJobs.some((s) => s.jobId === activeJobForDetails.id)}
                  existingApplication={candidateApplications.find(
                    (a) =>
                      a.jobId === activeJobForDetails.id &&
                      getNormalizedStatus(a) !== 'withdrawn'
                  )}
                  onBack={() => setSelectedJobId(null)}
                  onToggleSave={handleToggleSaveJob}
                  onStartApply={openSmartApply}
                  onViewApplication={openApplicationDetails}
                />
              ) : (
                <FindJobsView
                  jobs={candidateJobs}
                  resumes={workspace.resumes || []}
                  applications={candidateApplications}
                  savedJobs={candidateSavedJobs}
                  onToggleSave={handleToggleSaveJob}
                  onViewDetails={openJobDetails}
                  onStartApply={openSmartApply}
                />
              )}
            </>
          )}

          {activeTab === 'applications' && (
            <>
              {activeApplication ? (
                <ApplicationDetailsView
                  application={activeApplication}
                  events={workspace.applicationEvents || []}
                  messages={workspace.applicationMessages || []}
                  interviews={candidateInterviews}
                  hrFeedbacks={workspace.hrFeedbacks || []}
                  processFeedback={
                    (workspace.candidateProcessFeedbacks || []).find(
                      (pf) => pf.applicationId === activeApplication.id
                    ) || null
                  }
                  timeZone={candidateTimeZone}
                  onBack={() => setSelectedApplicationId(null)}
                  onWithdrawn={(updatedApp, event) =>
                    updateWorkspace((prev) => ({
                      ...prev,
                      applications: (prev.applications || []).map((a) =>
                        a.id === updatedApp.id ? updatedApp : a
                      ),
                      applicationEvents: [event, ...(prev.applicationEvents || [])],
                      interviewInvites: (prev.interviewInvites || []).map((inv) =>
                        inv.applicationId === updatedApp.id
                          ? { ...inv, interviewStatus: 'cancelled' }
                          : inv
                      ),
                    }))
                  }
                  onMessageSent={(msg) =>
                    updateWorkspace((prev) => ({
                      ...prev,
                      applicationMessages: [...(prev.applicationMessages || []), msg],
                    }))
                  }
                  onProcessFeedbackSaved={(saved) =>
                    updateWorkspace((prev) => ({
                      ...prev,
                      candidateProcessFeedbacks: [
                        saved,
                        ...(prev.candidateProcessFeedbacks || []).filter(
                          (item) => item.id !== saved.id
                        ),
                      ],
                    }))
                  }
                  onOpenInterviews={() => navigateTab('interviews')}
                  onOpenCoach={openCoachWithRole}
                />
              ) : (
                <MyApplicationsView
                  applications={candidateApplications}
                  timeZone={candidateTimeZone}
                  onViewApplication={openApplicationDetails}
                  onExploreJobs={() => navigateTab('jobs')}
                />
              )}
            </>
          )}

          {activeTab === 'saved-jobs' && (
            <SavedJobsView
              savedJobs={candidateSavedJobs}
              jobs={candidateJobs}
              applications={candidateApplications}
              onRemoveSaved={(jobId) => handleToggleSaveJob(jobId, true)}
              onViewDetails={openJobDetails}
              onStartApply={openSmartApply}
              onExploreJobs={() => navigateTab('jobs')}
            />
          )}

          {activeTab === 'interviews' && (
            <CandidateInterviewsView
              interviews={candidateInterviews}
              timeZone={candidateTimeZone}
              onTimeZoneChanged={(newTz) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  user: { ...prev.user, preferredTimeZone: newTz },
                }))
              }
              onInterviewUpdated={(updatedInv, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  interviewInvites: (prev.interviewInvites || []).map((inv) =>
                    inv.interviewId === updatedInv.interviewId ? updatedInv : inv
                  ),
                  applicationEvents: [event, ...(prev.applicationEvents || [])],
                }))
              }
              onOpenApplication={openApplicationDetails}
              onOpenCoach={openCoachWithRole}
            />
          )}

          {activeTab === 'notifications' && (
            <NotificationCenterView
              notifications={candidateNotifications}
              timeZone={candidateTimeZone}
              onNotificationRead={(notificationId) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  notifications: (prev.notifications || []).map((n) =>
                    n.notificationId === notificationId ? { ...n, isRead: true } : n
                  ),
                }))
              }
              onAllMarkedRead={() =>
                updateWorkspace((prev) => ({
                  ...prev,
                  notifications: (prev.notifications || []).map((n) => ({
                    ...n,
                    isRead: true,
                  })),
                }))
              }
              onOpenRoute={(route, relatedAppId, relatedJobId) => {
                if (relatedAppId && route === 'applications') {
                  openApplicationDetails(relatedAppId);
                  return;
                }
                if (relatedJobId && route === 'jobs') {
                  openJobDetails(relatedJobId);
                  return;
                }
                navigateTab(route || 'dashboard');
              }}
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
              jobs={candidateJobs}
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
              initialJobTitle={coachJobTitle}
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
              onNavigate={navigateTab}
            />
          )}
          {activeTab === 'talent-directory' && (
            <HrCandidateDirectoryView candidates={workspace.candidateDirectory || []} />
          )}
          {activeTab === 'feedback' && (
            <HrFeedbackConsole
              applications={workspace.applications || []}
              hrFeedbacks={workspace.hrFeedbacks || []}
              candidateProcessFeedbacks={workspace.candidateProcessFeedbacks || []}
              onFeedbackCreated={(fb, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  hrFeedbacks: [fb, ...(prev.hrFeedbacks || [])],
                  applicationEvents: event
                    ? [event, ...(prev.applicationEvents || [])]
                    : prev.applicationEvents,
                }))
              }
              onFeedbackUpdated={(fb, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  hrFeedbacks: (prev.hrFeedbacks || []).map((item) =>
                    item.id === fb.id ? fb : item
                  ),
                  applicationEvents: event
                    ? [event, ...(prev.applicationEvents || [])]
                    : prev.applicationEvents,
                }))
              }
            />
          )}
          {activeTab === 'pipeline' && (
            <HrPipeline
              jobs={workspace.jobs || []}
              applications={workspace.applications || []}
              interviewSessions={workspace.interviewSessions || []}
              interviewInvites={workspace.interviewInvites || []}
              applicationMessages={workspace.applicationMessages || []}
              hrFeedbacks={workspace.hrFeedbacks || []}
              onJobCreated={(job) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  jobs: [
                    {
                      ...job,
                      organizationVerified: prev.organization?.status === 'verified',
                      isExpired: false,
                      isOpenForApplications:
                        job.status === 'published' && prev.organization?.status === 'verified',
                    },
                    ...(prev.jobs || []),
                  ],
                }))
              }
              onJobUpdated={(job) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  jobs: (prev.jobs || []).map((j) =>
                    j.id === job.id ? { ...j, ...job } : j
                  ),
                }))
              }
              onApplicationUpdated={(app, event, priv) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  applications: (prev.applications || []).map((a) =>
                    a.id === app.id ? app : a
                  ),
                  applicationEvents: event
                    ? [event, ...(prev.applicationEvents || [])]
                    : prev.applicationEvents,
                  applicationPrivate: priv
                    ? [
                        priv,
                        ...(prev.applicationPrivate || []).filter(
                          (p) => p.applicationId !== priv.applicationId
                        ),
                      ]
                    : prev.applicationPrivate,
                }))
              }
              onInterviewCreated={(inv, updatedApp, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  interviewInvites: [inv, ...(prev.interviewInvites || [])],
                  applications: (prev.applications || []).map((a) =>
                    a.id === updatedApp.id ? updatedApp : a
                  ),
                  applicationEvents: [event, ...(prev.applicationEvents || [])],
                }))
              }
              onInterviewUpdated={(inv, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  interviewInvites: (prev.interviewInvites || []).map((i) =>
                    i.interviewId === inv.interviewId ? inv : i
                  ),
                  applicationEvents: [event, ...(prev.applicationEvents || [])],
                }))
              }
              onMessageSent={(msg, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  applicationMessages: [...(prev.applicationMessages || []), msg],
                  applicationEvents: [event, ...(prev.applicationEvents || [])],
                }))
              }
              onFeedbackSaved={(fb, event) =>
                updateWorkspace((prev) => ({
                  ...prev,
                  hrFeedbacks: [fb, ...(prev.hrFeedbacks || [])],
                  applicationEvents: event
                    ? [event, ...(prev.applicationEvents || [])]
                    : prev.applicationEvents,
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
              onNavigate={navigateTab}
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
              onNavigate={navigateTab}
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
      </Suspense>
      </WorkspaceShell>
    </Suspense>
  );
}
