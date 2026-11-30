import React, { useMemo, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  FileText,
  Lock,
  ShieldCheck,
  Upload,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import { formatUtcInTimeZone } from '../../lib/jobManager';
import type {
  ApplicationEvent,
  JobApplication,
  PublicJobProjection,
  ResumeVersion,
  ScreeningAnswer,
  UserAccount,
} from '../../types/offertrust';
import { CompanyBadge, ErrorState } from '../jobs/JobManagerPrimitives';
import { JobFitPanel } from './JobFitPanel';

interface SubmitReceipt {
  application: JobApplication;
  snapshot: {
    snapshotId: string;
    sha256Hash: string;
    resumeLabel: string;
    fileName: string;
    submittedAt: string;
  };
  event: ApplicationEvent;
}

interface SmartApplyWizardProps {
  user: UserAccount;
  job: PublicJobProjection;
  resumes: ResumeVersion[];
  onCancel: () => void;
  onSubmitted: (receipt: SubmitReceipt) => void;
  onViewApplication: (applicationId: string) => void;
}

export const SmartApplyWizard: React.FC<SmartApplyWizardProps> = ({
  user,
  job,
  resumes,
  onCancel,
  onSubmitted,
  onViewApplication,
}) => {
  const defaultResume = resumes[0];
  const [step, setStep] = useState<1 | 2 | 3>(1);

  // Step 1: Candidate info
  const [fullName] = useState(user.name);
  const [email] = useState(user.email);
  const [phone, setPhone] = useState(defaultResume?.data.phone || '+91 98765 43210');
  const [location, setLocation] = useState(
    defaultResume?.data.location || 'Bengaluru, India'
  );

  // Step 2: Resume, optional upload, cover letter, screening answers
  const [sourceMode, setSourceMode] = useState<'career_studio' | 'upload'>('career_studio');
  const [selectedResumeId, setSelectedResumeId] = useState(defaultResume?.id || '');
  const [uploadedDoc, setUploadedDoc] = useState<{
    fileName: string;
    mimeType: string;
    contentBase64: string;
  } | null>(null);
  const [coverLetter, setCoverLetter] = useState('');
  const [answersMap, setAnswersMap] = useState<Record<string, string>>({});
  const [showFitCheck, setShowFitCheck] = useState(false);

  // Step 3: Consent + idempotency
  const [consentApproved, setConsentApproved] = useState(false);
  const idempotencyReference = useMemo(
    () => `idem-${job.id}-${user.id}-${Date.now().toString(36)}`,
    [job.id, user.id]
  );

  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [receipt, setReceipt] = useState<SubmitReceipt | null>(null);

  const selectedResume = resumes.find((r) => r.id === selectedResumeId);
  const screeningQuestions = job.screeningQuestions || [];

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    if (!['application/pdf', 'text/plain'].includes(file.type)) {
      setError('Only PDF or plain text (.txt) files are accepted for direct resume upload.');
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setError('Uploaded file must be smaller than 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const base64 = result.includes(',') ? result.split(',')[1] : result;
      setUploadedDoc({
        fileName: file.name,
        mimeType: file.type,
        contentBase64: base64,
      });
    };
    reader.readAsDataURL(file);
  };

  const validateStep1 = (): boolean => {
    if (!fullName.trim() || !email.includes('@') || !phone.trim() || !location.trim()) {
      setError('Full name, email, phone number, and current location are required.');
      return false;
    }
    setError(null);
    return true;
  };

  const validateStep2 = (): boolean => {
    if (sourceMode === 'career_studio' && !selectedResume) {
      setError('Please select a resume version from Career Studio or switch to Upload.');
      return false;
    }
    if (sourceMode === 'upload' && !uploadedDoc) {
      setError('Please upload a PDF or TXT resume file before continuing.');
      return false;
    }
    for (const q of screeningQuestions) {
      if (q.required && !(answersMap[q.id] || '').trim()) {
        setError(`Please answer the required screening question: "${q.prompt}"`);
        return false;
      }
    }
    setError(null);
    return true;
  };

  const handleSubmit = async () => {
    if (!consentApproved) {
      setError('Please confirm the privacy disclosure and consent checkbox before submitting.');
      return;
    }
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      const screeningAnswers: ScreeningAnswer[] = screeningQuestions.map((q) => ({
        questionId: q.id,
        prompt: q.prompt,
        answer: (answersMap[q.id] || '').trim(),
      }));

      const res = await apiRequest<SubmitReceipt>(`/api/jobs/${job.id}/applications`, {
        method: 'POST',
        body: JSON.stringify({
          resumeVersionId: sourceMode === 'career_studio' ? selectedResumeId : undefined,
          uploadedDocument: sourceMode === 'upload' ? uploadedDoc : undefined,
          coverLetter: coverLetter.trim(),
          screeningAnswers,
          consentApproved: true,
          idempotencyReference,
          candidatePhone: phone.trim(),
          candidateLocation: location.trim(),
        }),
      });
      setReceipt(res);
      onSubmitted(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to submit application.');
    } finally {
      setBusy(false);
    }
  };

  if (receipt) {
    return (
      <div className="glass-panel rounded-2xl p-6 sm:p-8 max-w-3xl mx-auto space-y-6">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-50 text-emerald-700 border border-emerald-200">
            <CheckCircle2 className="h-5 w-5" aria-hidden="true" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-slate-900">
              Application Submitted Successfully
            </h1>
            <p className="mt-1 text-xs text-slate-600">
              Your application to <strong>{job.organizationName}</strong> for{' '}
              <strong>{job.title}</strong> is confirmed with an immutable resume snapshot.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 rounded-xl border border-slate-200 bg-white/80 p-4 text-xs">
          <div>
            <p className="text-slate-500">Unique Application ID</p>
            <p className="mt-0.5 font-mono font-bold text-slate-900">
              {receipt.application.id}
            </p>
          </div>
          <div>
            <p className="text-slate-500">Frozen Resume Snapshot</p>
            <p className="mt-0.5 font-semibold text-slate-900">
              {receipt.snapshot.resumeLabel}
            </p>
          </div>
          <div className="sm:col-span-2">
            <p className="text-slate-500">SHA-256 Document Fingerprint (Immutable)</p>
            <p className="mt-0.5 font-mono text-[11px] text-slate-700 break-all">
              {receipt.snapshot.sha256Hash}
            </p>
          </div>
        </div>

        <p className="text-xs text-slate-500">
          Future edits or deletions to your Career Studio resume will not modify this submitted
          application snapshot.
        </p>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={() => onViewApplication(receipt.application.id)}
            className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
          >
            Open Application Details
          </button>
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
          >
            Back to Job Discovery
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-4xl mx-auto space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
        >
          <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
          Back to Job Details
        </button>

        {/* Stepper Indicator */}
        <ol className="flex items-center gap-2 text-xs" aria-label="Application steps">
          {[
            { num: 1, label: '1. Candidate Info' },
            { num: 2, label: '2. Resume & Screening' },
            { num: 3, label: '3. Review & Consent' },
          ].map((item) => (
            <li
              key={item.num}
              className={`rounded-lg border px-3 py-1 font-medium whitespace-nowrap ${
                step === item.num
                  ? 'border-[#1e3a6e] bg-[#1e3a6e] text-white'
                  : step > item.num
                  ? 'border-emerald-200 bg-emerald-50 text-emerald-800'
                  : 'border-slate-200 bg-white text-slate-500'
              }`}
            >
              {item.label}
            </li>
          ))}
        </ol>
      </div>

      <div className="glass-panel rounded-2xl p-6 space-y-5">
        <h1 className="text-lg font-bold font-display text-slate-900">
          Smart Apply — {job.title}
        </h1>
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
          <CompanyBadge
            name={job.organizationName}
            verified={job.organizationVerified}
            subtitle={`${job.title} · ${job.location} · ${job.workplaceType || 'Hybrid'}`}
          />
          <span className="text-xs font-semibold text-slate-700 tabular-nums">
            {job.salaryDisclosureStatus === 'undisclosed'
              ? 'Compensation Not Disclosed'
              : job.compensationRangeLabel}
          </span>
        </div>

        {error && <ErrorState message={error} />}

        {/* STEP 1 */}
        {step === 1 && (
          <div className="space-y-4">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Step 1 — Candidate Profile Information
              </h2>
              <p className="text-xs text-slate-600">
                Prefilled from your authenticated OFRION Candidate profile. Verify contact details
                before selecting your resume.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label htmlFor="apply-fullname" className="block text-xs font-medium text-slate-700">
                  Full Name
                </label>
                <input
                  id="apply-fullname"
                  type="text"
                  readOnly
                  value={fullName}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
                />
              </div>
              <div>
                <label htmlFor="apply-email" className="block text-xs font-medium text-slate-700">
                  Email Address
                </label>
                <input
                  id="apply-email"
                  type="email"
                  readOnly
                  value={email}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700"
                />
              </div>
              <div>
                <label htmlFor="apply-phone" className="block text-xs font-medium text-slate-700">
                  Phone Number *
                </label>
                <input
                  id="apply-phone"
                  type="text"
                  required
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="apply-location"
                  className="block text-xs font-medium text-slate-700"
                >
                  Current Location *
                </label>
                <input
                  id="apply-location"
                  type="text"
                  required
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm"
                />
              </div>
            </div>

            <p className="text-[11px] text-slate-500">
              Profile Reference: <span className="font-mono">{user.id}</span>
            </p>

            <div className="flex justify-end pt-2">
              <button
                type="button"
                onClick={() => {
                  if (validateStep1()) setStep(2);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-5 py-2 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
              >
                Continue to Resume &amp; Screening
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 2 */}
        {step === 2 && (
          <div className="space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base font-bold text-slate-900">
                  Step 2 — Resume Snapshot &amp; Screening Questions
                </h2>
                <p className="text-xs text-slate-600">
                  Choose a Career Studio version or upload a PDF/TXT document. A frozen snapshot will
                  be preserved for this application.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFitCheck((v) => !v)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-[#1e3a6e] hover:bg-slate-50 whitespace-nowrap cursor-pointer"
              >
                {showFitCheck ? 'Hide Private Fit Check' : 'Run Private Job Fit Check'}
              </button>
            </div>

            {showFitCheck && (
              <JobFitPanel
                job={job}
                resumes={resumes}
                selectedResumeId={selectedResumeId}
                onSelectResumeId={setSelectedResumeId}
              />
            )}

            <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
              <button
                type="button"
                onClick={() => setSourceMode('career_studio')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  sourceMode === 'career_studio'
                    ? 'bg-[#1e3a6e] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Select from Career Studio ({resumes.length})
              </button>
              <button
                type="button"
                onClick={() => setSourceMode('upload')}
                className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                  sourceMode === 'upload'
                    ? 'bg-[#1e3a6e] text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                Upload PDF / TXT Attachment
              </button>
            </div>

            {sourceMode === 'career_studio' ? (
              <div className="space-y-3">
                {resumes.map((r) => {
                  const selected = r.id === selectedResumeId;
                  return (
                    <label
                      key={r.id}
                      className={`block rounded-xl border p-4 cursor-pointer transition-colors ${
                        selected
                          ? 'border-[#1e3a6e] bg-blue-50/40'
                          : 'border-slate-200 bg-white hover:bg-slate-50'
                      }`}
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-start gap-3">
                          <input
                            type="radio"
                            name="resume-choice"
                            checked={selected}
                            onChange={() => setSelectedResumeId(r.id)}
                            className="mt-1"
                          />
                          <div>
                            <p className="text-sm font-bold text-slate-900">{r.label}</p>
                            <p className="text-xs text-slate-500">
                              Target: {r.targetRole} · Modified{' '}
                              {formatUtcInTimeZone(r.updatedAt, 'Asia/Kolkata').dateLabel}
                            </p>
                            <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">
                              {r.data.summary}
                            </p>
                          </div>
                        </div>
                        <FileText className="h-4 w-4 text-slate-500 shrink-0" aria-hidden="true" />
                      </div>
                    </label>
                  );
                })}
              </div>
            ) : (
              <div className="rounded-xl border border-dashed border-slate-300 bg-slate-50 p-5 space-y-2 text-xs">
                <label
                  htmlFor="resume-file-upload"
                  className="inline-flex items-center gap-2 font-semibold text-slate-900 cursor-pointer"
                >
                  <Upload className="h-4 w-4 text-[#1e3a6e]" aria-hidden="true" />
                  Upload Resume Document (PDF or TXT, max 5 MB)
                </label>
                <input
                  id="resume-file-upload"
                  type="file"
                  accept=".pdf,.txt,application/pdf,text/plain"
                  onChange={handleFileUpload}
                  className="block w-full text-xs text-slate-600"
                />
                {uploadedDoc && (
                  <p className="text-emerald-700 font-medium">
                    Ready: {uploadedDoc.fileName} ({uploadedDoc.mimeType})
                  </p>
                )}
              </div>
            )}

            <div>
              <label
                htmlFor="apply-cover-letter"
                className="block text-xs font-medium text-slate-700"
              >
                Cover Letter (Optional)
              </label>
              <textarea
                id="apply-cover-letter"
                rows={3}
                value={coverLetter}
                onChange={(e) => setCoverLetter(e.target.value)}
                placeholder="Briefly highlight relevant projects or motivation for this role..."
                className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
              />
            </div>

            {screeningQuestions.length > 0 && (
              <div className="space-y-3 border-t border-slate-100 pt-4">
                <h3 className="text-xs font-bold text-slate-900">
                  Employer Screening Questions
                </h3>
                {screeningQuestions.map((q) => (
                  <div key={q.id}>
                    <label
                      htmlFor={`sq-${q.id}`}
                      className="block text-xs font-medium text-slate-700"
                    >
                      {q.prompt} {q.required ? '*' : '(Optional)'}
                    </label>
                    {q.type === 'yes_no' ? (
                      <select
                        id={`sq-${q.id}`}
                        value={answersMap[q.id] || ''}
                        onChange={(e) =>
                          setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      >
                        <option value="">Select response...</option>
                        <option value="Yes">Yes</option>
                        <option value="No">No</option>
                      </select>
                    ) : (
                      <input
                        id={`sq-${q.id}`}
                        type={q.type === 'number' ? 'number' : 'text'}
                        value={answersMap[q.id] || ''}
                        onChange={(e) =>
                          setAnswersMap((prev) => ({ ...prev, [q.id]: e.target.value }))
                        }
                        className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
                      />
                    )}
                  </div>
                ))}
              </div>
            )}

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Previous
              </button>
              <button
                type="button"
                onClick={() => {
                  if (validateStep2()) setStep(3);
                }}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#1e3a6e] px-5 py-2 text-xs font-medium text-white hover:bg-[#162d57] cursor-pointer"
              >
                Review &amp; Consent
                <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}

        {/* STEP 3 */}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <h2 className="text-base font-bold text-slate-900">
                Step 3 — Review &amp; Privacy Consent
              </h2>
              <p className="text-xs text-slate-600">
                Inspect exactly what will be shared with {job.organizationName} before submitting.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 rounded-xl border border-slate-200 bg-white/80 p-4 text-xs">
              <div>
                <p className="text-slate-500">Target Role &amp; Company</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {job.title} · {job.organizationName}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Selected Resume Snapshot</p>
                <p className="mt-0.5 font-bold text-slate-900">
                  {sourceMode === 'upload'
                    ? uploadedDoc?.fileName
                    : selectedResume?.label}
                </p>
              </div>
              <div>
                <p className="text-slate-500">Candidate Contact</p>
                <p className="mt-0.5 text-slate-800">
                  {fullName} · {email} · {phone} ({location})
                </p>
              </div>
              <div>
                <p className="text-slate-500">Cover Letter</p>
                <p className="mt-0.5 text-slate-800">
                  {coverLetter.trim() ? coverLetter.trim() : 'None attached'}
                </p>
              </div>
            </div>

            {screeningQuestions.length > 0 && (
              <div className="rounded-xl border border-slate-200 bg-white/80 p-4 space-y-2 text-xs">
                <p className="font-bold text-slate-900">Screening Answers</p>
                {screeningQuestions.map((q) => (
                  <div key={q.id}>
                    <p className="text-slate-500">{q.prompt}</p>
                    <p className="font-medium text-slate-900">
                      {answersMap[q.id] || 'Not answered'}
                    </p>
                  </div>
                ))}
              </div>
            )}

            <div className="rounded-xl border border-[#1e3a6e]/20 bg-slate-50 p-4 space-y-2 text-xs">
              <div className="flex items-center gap-2 font-semibold text-[#1e3a6e]">
                <ShieldCheck className="h-4 w-4" aria-hidden="true" />
                Data-Sharing &amp; Purpose Limitation Notice
              </div>
              <p className="text-slate-700 leading-relaxed">
                Submitting shares your contact details, an immutable SHA-256 frozen snapshot of the
                selected resume, cover letter, and screening answers strictly with{' '}
                <strong>{job.organizationName}</strong> for evaluating this vacancy.
              </p>
              <p className="text-slate-600 flex items-center gap-1.5">
                <Lock className="h-3.5 w-3.5 text-emerald-700 shrink-0" aria-hidden="true" />
                Private ATS diagnostic reports, AI Interview Coach sessions, and unrelated offers in
                your Offer Passport are NEVER shared automatically.
              </p>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={consentApproved}
                onChange={(e) => setConsentApproved(e.target.checked)}
                className="mt-0.5 rounded border-slate-300"
              />
              <span>
                I confirm that the information submitted is accurate and I consent to sharing this
                application package with {job.organizationName} under OFRION policy{' '}
                <span className="font-mono text-[11px]">OFRION-CANDIDATE-PRIVACY-2026-v1</span>.
              </span>
            </label>

            <div className="flex items-center justify-between pt-2">
              <button
                type="button"
                onClick={() => setStep(2)}
                disabled={busy}
                className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Back
              </button>
              <button
                type="button"
                onClick={handleSubmit}
                disabled={busy || !consentApproved}
                className="inline-flex items-center gap-2 rounded-lg bg-[#1e3a6e] px-5 py-2.5 text-xs font-semibold text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
              >
                {busy ? 'Creating Immutable Snapshot...' : 'Submit Application'}
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
