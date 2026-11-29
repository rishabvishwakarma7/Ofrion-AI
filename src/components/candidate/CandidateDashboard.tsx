import React from 'react';
import {
  Briefcase,
  CheckCircle2,
  FileCheck2,
  FileText,
  KeyRound,
  MessageSquareCode,
  Target,
} from 'lucide-react';
import {
  KpiSparkCard,
  RoleActionAndTimeline,
  RoleHeroBanner,
  type AttentionItem,
  type TimelineItem,
} from '../DashboardWidgets';
import type {
  AtsAnalysisReport,
  EmploymentOffer,
  InterviewSession,
  JobApplication,
  OfferProofRequest,
  ResumeVersion,
  SignedOfferCredential,
  UserAccount,
} from '../../types/offertrust';

interface CandidateDashboardProps {
  user: UserAccount;
  resumes: ResumeVersion[];
  atsReports: AtsAnalysisReport[];
  interviewSessions: InterviewSession[];
  applications: JobApplication[];
  offers: EmploymentOffer[];
  credentials: SignedOfferCredential[];
  proofRequests: OfferProofRequest[];
  onNavigate: (tab: string) => void;
}

export const CandidateDashboard: React.FC<CandidateDashboardProps> = ({
  user,
  resumes,
  atsReports,
  interviewSessions,
  applications,
  offers,
  credentials,
  proofRequests,
  onNavigate,
}) => {
  const pendingProofs = proofRequests.filter((r) => r.status === 'pending');
  const verifiedOffers = offers.filter(
    (o) => o.integrityStatus === 'Issuer-confirmed' || o.integrityStatus === 'Record-matched'
  );
  const activeResume = resumes[0];
  const profileScore = activeResume
    ? Math.min(
        100,
        (activeResume.data.summary.length > 30 ? 25 : 10) +
          (activeResume.data.skills.length >= 4 ? 25 : 10) +
          (activeResume.data.experience.length > 0 ? 25 : 10) +
          (activeResume.data.education.length > 0 ? 25 : 10)
      )
    : 40;

  const avgAts =
    applications.length > 0
      ? Math.round(
          applications.reduce((sum, a) => sum + a.atsMatchScore, 0) / applications.length
        )
      : atsReports[0]?.compatibilityScore ?? 82;

  const attentionItems: AttentionItem[] = [];
  if (pendingProofs.length > 0) {
    attentionItems.push({
      id: 'att-proof',
      title: `OfferProof request from ${pendingProofs[0].verifierOrgName}`,
      detail: `${pendingProofs[0].verifierUserName} requested ${pendingProofs[0].requestedClaims.join(', ')} · Candidate consent required`,
      actionLabel: 'Review consent',
      tab: 'offer-passport',
      urgency: 'high',
    });
  }
  if (offers.length > 0) {
    attentionItems.push({
      id: 'att-offer',
      title: `Authoritative offer ${offers[0].offerCode} (v${offers[0].currentVersion})`,
      detail: `${offers[0].organizationName} · ₹${offers[0].totalCtcInr.toLocaleString('en-IN')} CTC · ${offers[0].integrityStatus}`,
      actionLabel: 'Open wallet',
      tab: 'offer-passport',
      urgency: 'normal',
    });
  }
  attentionItems.push({
    id: 'att-ats',
    title: `${resumes.length} resume version(s) ready for job tailoring`,
    detail: `Active draft: ${activeResume?.label || 'Primary Resume'} · Check target role keyword fit`,
    actionLabel: 'Run ATS check',
    tab: 'ats-analyzer',
    urgency: 'medium',
  });
  attentionItems.push({
    id: 'att-coach',
    title: `${interviewSessions.length} AI Interview Coach session(s) completed`,
    detail: 'Practice technical & behavioral rounds with voice input and 6-axis unbiased rubric',
    actionLabel: 'Start practice',
    tab: 'interview-coach',
    urgency: 'normal',
  });

  const timelineItems: TimelineItem[] = [
    ...offers.slice(0, 2).map((o) => ({
      id: o.id,
      badgeTop: 'v' + o.currentVersion,
      badgeBottom: 'OFF',
      title: `${o.jobTitle} · ${o.organizationName}`,
      meta: `${o.offerCode} · ${o.integrityStatus}`,
    })),
    ...applications.slice(0, 3).map((a) => ({
      id: a.id,
      badgeTop: 'ATS',
      badgeBottom: `${a.atsMatchScore}%`,
      title: `${a.jobTitle} (${a.stage})`,
      meta: `${a.organizationName} · ${a.resumeLabel}`,
    })),
  ].slice(0, 4);

  return (
    <div className="space-y-6">
      <RoleHeroBanner
        firstName={user.name.split(' ')[0]}
        subtitle={`Candidate Portal · ${user.title} · ECDSA P-256 Offer Passport`}
        commandPlaceholder="Jump to 'career studio', 'ats', 'coach', 'jobs', or 'passport'..."
        quickChips={[
          { label: 'Edit Resume', tab: 'career-studio' },
          { label: 'ATS Analyzer', tab: 'ats-analyzer' },
          { label: 'Interview Coach', tab: 'interview-coach' },
          { label: 'Offer Passport', tab: 'offer-passport' },
        ]}
        tiles={[
          { label: 'Resumes', tab: 'career-studio', icon: FileText },
          { label: 'ATS Check', tab: 'ats-analyzer', icon: Target },
          { label: 'Coach', tab: 'interview-coach', icon: MessageSquareCode },
          { label: 'Passport', tab: 'offer-passport', icon: KeyRound },
        ]}
        onNavigate={onNavigate}
      />

      {/* 4 KPI Cards with BrainBloom-style inline SVG micro-visuals */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <KpiSparkCard
          label="Profile & Resume Readiness"
          value={`${profileScore}%`}
          sublabel={`${resumes.length} resume version${resumes.length === 1 ? '' : 's'} saved`}
          icon={FileText}
          chartType="bars"
          accent="blue"
        />
        <KpiSparkCard
          label="Active Applications"
          value={String(applications.filter((a) => a.stage !== 'Withdrawn').length)}
          sublabel={`${interviewSessions.length} interview session(s) logged`}
          icon={Briefcase}
          chartType="dots"
          accent="slate"
        />
        <KpiSparkCard
          label="ATS Match Average"
          value={`${avgAts}%`}
          sublabel={`${atsReports.length} transparent rubric report(s)`}
          icon={Target}
          chartType="sparkline"
          accent="blue"
        />
        <KpiSparkCard
          label="Verified Offers"
          value={`${verifiedOffers.length} / ${offers.length}`}
          sublabel={`${credentials.filter((c) => c.status === 'Active').length} active OfferProof credential`}
          icon={CheckCircle2}
          chartType="progress"
          accent="emerald"
          progressPct={offers.length > 0 ? Math.round((verifiedOffers.length / offers.length) * 100) : 100}
        />
      </div>

      <RoleActionAndTimeline
        attentionCountLabel={`${attentionItems.length} items`}
        attentionItems={attentionItems}
        timelineTitle="Applications & Offer Passport"
        timelineLinkLabel="All jobs"
        timelineLinkTab="jobs"
        timelineItems={timelineItems}
        quickActions={[
          {
            label: 'Career Studio',
            sublabel: 'Edit ATS resume & PDF',
            tab: 'career-studio',
            icon: FileText,
          },
          {
            label: 'Run ATS Check',
            sublabel: '100-pt keyword rubric',
            tab: 'ats-analyzer',
            icon: Target,
          },
          {
            label: 'Interview Coach',
            sublabel: 'Voice & text practice',
            tab: 'interview-coach',
            icon: MessageSquareCode,
          },
          {
            label: 'OfferProof Wallet',
            sublabel: 'Share private claims',
            tab: 'offer-passport',
            icon: FileCheck2,
          },
        ]}
        onNavigate={onNavigate}
      />
    </div>
  );
};
