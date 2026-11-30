import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import { apiRequest } from '../../lib/apiClient';
import type {
  ResumeData,
  ResumeTemplateId,
  ResumeVersion,
} from '../../types/offertrust';

interface CareerStudioProps {
  resumes: ResumeVersion[];
  onResumeSaved: (updated: ResumeVersion) => void;
}

export const CareerStudio: React.FC<CareerStudioProps> = ({ resumes, onResumeSaved }) => {
  const [selectedId, setSelectedId] = useState<string>(resumes[0]?.id || '');
  const active = resumes.find((r) => r.id === selectedId) || resumes[0];

  const [label, setLabel] = useState(active?.label || 'Resume v1');
  const [templateId, setTemplateId] = useState<ResumeTemplateId>(
    active?.templateId || 'modern-minimal'
  );
  const [targetRole, setTargetRole] = useState(active?.targetRole || 'Software Engineer');
  const [data, setData] = useState<ResumeData>(
    active?.data || {
      fullName: '',
      email: '',
      phone: '',
      location: '',
      headline: '',
      summary: '',
      skills: [],
      experience: [],
      internships: [],
      education: [],
      projects: [],
      certifications: [],
      achievements: [],
    }
  );

  const [newSkill, setNewSkill] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Gemini AI bullet assistant state (requires explicit user approval before modifying data!)
  const [aiSuggestion, setAiSuggestion] = useState<{
    expId: string;
    bulletIndex: number;
    original: string;
    improvedBullet: string;
    rationale: string;
    grammarNotes: string[];
  } | null>(null);
  const [aiLoadingKey, setAiLoadingKey] = useState<string | null>(null);

  // Sync editor when switching saved versions
  useEffect(() => {
    if (!active) return;
    setLabel(active.label);
    setTemplateId(active.templateId);
    setTargetRole(active.targetRole);
    setData(structuredClone(active.data));
    setStatusMessage(null);
    setErrorMessage(null);
    setAiSuggestion(null);
  }, [active?.id]);

  const handleSave = async (asNewVersion = false) => {
    setSaving(true);
    setErrorMessage(null);
    setStatusMessage(null);
    try {
      const saved = await apiRequest<ResumeVersion>('/api/resumes', {
        method: 'POST',
        body: JSON.stringify({
          id: asNewVersion ? undefined : active?.id,
          label: asNewVersion ? `${label} (Copy)` : label,
          templateId,
          targetRole,
          data,
        }),
      });
      setSelectedId(saved.id);
      onResumeSaved(saved);
      setStatusMessage(
        asNewVersion ? `Created new version "${saved.label}".` : `Saved changes to "${saved.label}".`
      );
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save resume.');
    } finally {
      setSaving(false);
    }
  };

  const handleImportTextFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setErrorMessage(null);
    setStatusMessage(null);
    const MAX_RESUME_IMPORT_BYTES = 5 * 1024 * 1024;
    try {
      if (file.size > MAX_RESUME_IMPORT_BYTES) {
        setErrorMessage('Imported resume file exceeds the 5 MB limit.');
        return;
      }
      const text = await file.text();
      try {
        const parsed = JSON.parse(text) as Partial<ResumeData>;
        if (parsed.fullName) {
          setData((prev) => ({ ...prev, ...parsed }));
          setStatusMessage(`Imported structured resume from ${file.name}.`);
          return;
        }
      } catch {
        // Plain text import fallback into summary/notes
      }
      const lines = text.split(/\r?\n/).filter((l) => l.trim());
      setData((prev) => ({
        ...prev,
        summary: lines.slice(0, 4).join(' ').slice(0, 500),
      }));
      setStatusMessage(`Parsed text excerpt from ${file.name} into summary for review.`);
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to read resume file.');
    } finally {
      e.target.value = '';
    }
  };

  const handleEnhanceBullet = async (expId: string, bulletIndex: number, bullet: string) => {
    setAiLoadingKey(`${expId}-${bulletIndex}`);
    setErrorMessage(null);
    try {
      const result = await apiRequest<{
        improvedBullet: string;
        rationale: string;
        grammarNotes: string[];
      }>('/api/ai/resume-assist', {
        method: 'POST',
        body: JSON.stringify({
          bullet,
          role: targetRole,
        }),
      });
      setAiSuggestion({
        expId,
        bulletIndex,
        original: bullet,
        improvedBullet: result.improvedBullet,
        rationale: result.rationale,
        grammarNotes: result.grammarNotes || [],
      });
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'AI assist request failed.');
    } finally {
      setAiLoadingKey(null);
    }
  };

  const approveAiSuggestion = () => {
    if (!aiSuggestion) return;
    setData((prev) => ({
      ...prev,
      experience: prev.experience.map((exp) =>
        exp.id === aiSuggestion.expId
          ? {
              ...exp,
              bullets: exp.bullets.map((b, idx) =>
                idx === aiSuggestion.bulletIndex ? aiSuggestion.improvedBullet : b
              ),
            }
          : exp
      ),
    }));
    setStatusMessage('Approved AI bullet revision. Remember to save your resume version.');
    setAiSuggestion(null);
  };

  const addSkill = () => {
    const trimmed = newSkill.trim();
    if (!trimmed || data.skills.includes(trimmed)) return;
    setData((prev) => ({ ...prev, skills: [...prev.skills, trimmed] }));
    setNewSkill('');
  };

  const addExperience = () => {
    setData((prev) => ({
      ...prev,
      experience: [
        ...prev.experience,
        {
          id: `exp-${Date.now()}`,
          company: '',
          role: '',
          duration: '',
          location: '',
          bullets: [''],
        },
      ],
    }));
  };

  const addEducation = () => {
    setData((prev) => ({
      ...prev,
      education: [
        ...prev.education,
        { id: `edu-${Date.now()}`, institution: '', degree: '', year: '', score: '' },
      ],
    }));
  };

  const addProject = () => {
    setData((prev) => ({
      ...prev,
      projects: [
        ...prev.projects,
        { id: `proj-${Date.now()}`, name: '', techStack: '', summary: '' },
      ],
    }));
  };

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="no-print flex flex-col lg:flex-row lg:items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <label htmlFor="resume-version-select" className="block text-[11px] font-medium text-slate-500">
              Saved Version
            </label>
            <select
              id="resume-version-select"
              value={selectedId}
              onChange={(e) => setSelectedId(e.target.value)}
              className="mt-0.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-900"
            >
              {resumes.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="resume-template-select" className="block text-[11px] font-medium text-slate-500">
              ATS Template
            </label>
            <select
              id="resume-template-select"
              value={templateId}
              onChange={(e) => setTemplateId(e.target.value as ResumeTemplateId)}
              className="mt-0.5 rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-sm font-medium text-slate-900"
            >
              <option value="modern-minimal">Modern Minimal (ATS Clean)</option>
              <option value="classic-executive">Classic Executive Serif</option>
              <option value="technical-compact">Technical Compact</option>
            </select>
          </div>

          <label className="mt-4 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 cursor-pointer whitespace-nowrap">
            <Upload className="h-3.5 w-3.5" aria-hidden="true" />
            Import JSON/TXT
            <input type="file" accept=".json,.txt" onChange={handleImportTextFile} className="sr-only" />
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="rounded-lg bg-slate-900 px-4 py-2 text-xs font-medium text-white hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Version'}
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-xs font-medium text-slate-800 hover:bg-slate-100 whitespace-nowrap cursor-pointer"
          >
            Save as New Version
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            Export PDF
          </button>
        </div>
      </div>

      {statusMessage && (
        <p
          role="status"
          className="no-print rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-xs font-medium text-emerald-800"
        >
          {statusMessage}
        </p>
      )}
      {errorMessage && (
        <p className="no-print rounded-lg border border-red-200 bg-red-50 px-4 py-2.5 text-xs font-medium text-red-800" role="alert">
          {errorMessage}
        </p>
      )}

      {/* AI Approval Diff Modal/Card */}
      {aiSuggestion && (
        <div className="no-print rounded-xl border border-blue-300 bg-blue-50 p-5 space-y-3">
          <div className="flex items-center justify-between gap-4">
            <p className="text-sm font-semibold text-slate-900">
              Review AI Bullet Suggestion (Approval Required)
            </p>
            <button
              type="button"
              onClick={() => setAiSuggestion(null)}
              aria-label="Dismiss AI suggestion"
              className="text-slate-500 hover:text-slate-900 cursor-pointer"
            >
              <X className="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2 text-xs">
            <div className="rounded-lg border border-slate-200 bg-white p-3">
              <p className="font-semibold text-slate-500">Original</p>
              <p className="mt-1 text-slate-700">{aiSuggestion.original}</p>
            </div>
            <div className="rounded-lg border border-blue-200 bg-white p-3">
              <p className="font-semibold text-blue-700">Proposed Revision</p>
              <p className="mt-1 text-slate-900 font-medium">{aiSuggestion.improvedBullet}</p>
            </div>
          </div>
          <p className="text-xs text-slate-700">
            <strong>Why:</strong> {aiSuggestion.rationale}
          </p>
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={approveAiSuggestion}
              className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 cursor-pointer"
            >
              <Check className="h-3.5 w-3.5" aria-hidden="true" />
              Approve & Apply Edit
            </button>
            <button
              type="button"
              onClick={() => setAiSuggestion(null)}
              className="rounded-lg border border-slate-300 bg-white px-3.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 cursor-pointer"
            >
              Keep Original
            </button>
          </div>
        </div>
      )}

      {/* Split Editor + Live ATS Preview */}
      <div className="grid grid-cols-1 gap-6 xl:grid-cols-12 items-start">
        {/* Left: Structured Editor */}
        <div className="no-print xl:col-span-6 space-y-5">
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <h2 className="text-sm font-semibold text-slate-900">Version & Contact Header</h2>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor="cs-version-label" className="block text-xs font-medium text-slate-600">
                  Version Label
                </label>
                <input
                  id="cs-version-label"
                  type="text"
                  value={label}
                  onChange={(e) => setLabel(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cs-target-role" className="block text-xs font-medium text-slate-600">
                  Target Role
                </label>
                <input
                  id="cs-target-role"
                  type="text"
                  value={targetRole}
                  onChange={(e) => setTargetRole(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cs-full-name" className="block text-xs font-medium text-slate-600">
                  Full Name
                </label>
                <input
                  id="cs-full-name"
                  type="text"
                  value={data.fullName}
                  onChange={(e) => setData({ ...data, fullName: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cs-headline" className="block text-xs font-medium text-slate-600">
                  Headline
                </label>
                <input
                  id="cs-headline"
                  type="text"
                  value={data.headline}
                  onChange={(e) => setData({ ...data, headline: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="cs-email" className="block text-xs font-medium text-slate-600">
                  Email
                </label>
                <input
                  id="cs-email"
                  type="email"
                  value={data.email}
                  onChange={(e) => setData({ ...data, email: e.target.value })}
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cs-phone" className="block text-xs font-medium text-slate-600">
                  Phone
                </label>
                <input
                  id="cs-phone"
                  type="text"
                  value={data.phone}
                  onChange={(e) => setData({ ...data, phone: e.target.value })}
                  placeholder="+91 98765 43210"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
              <div>
                <label htmlFor="cs-location" className="block text-xs font-medium text-slate-600">
                  Location
                </label>
                <input
                  id="cs-location"
                  type="text"
                  value={data.location}
                  onChange={(e) => setData({ ...data, location: e.target.value })}
                  placeholder="Bengaluru, India"
                  className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="cs-summary" className="block text-xs font-medium text-slate-600">
                Professional Summary
              </label>
              <textarea
                id="cs-summary"
                rows={3}
                value={data.summary}
                onChange={(e) => setData({ ...data, summary: e.target.value })}
                className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>
          </div>

          {/* Skills */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-3">
            <h2 className="text-sm font-semibold text-slate-900">Skills & Technical Competencies</h2>
            <div className="flex gap-2">
              <input
                type="text"
                aria-label="Add skill"
                value={newSkill}
                onChange={(e) => setNewSkill(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addSkill();
                  }
                }}
                placeholder="Add skill (e.g., PostgreSQL)"
                className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
              />
              <button
                type="button"
                onClick={addSkill}
                className="rounded-lg bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-slate-800 cursor-pointer"
              >
                Add Skill
              </button>
            </div>
            <div className="flex flex-wrap gap-2">
              {data.skills.map((skill) => (
                <span
                  key={skill}
                  className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs font-medium text-slate-800"
                >
                  {skill}
                  <button
                    type="button"
                    aria-label={`Remove skill ${skill}`}
                    onClick={() =>
                      setData((prev) => ({
                        ...prev,
                        skills: prev.skills.filter((s) => s !== skill),
                      }))
                    }
                    className="text-slate-500 hover:text-red-600 cursor-pointer"
                  >
                    <X className="h-3 w-3" aria-hidden="true" />
                  </button>
                </span>
              ))}
            </div>
          </div>

          {/* Experience */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Work Experience</h2>
              <button
                type="button"
                onClick={addExperience}
                className="inline-flex items-center gap-1 text-xs font-medium text-blue-700 hover:underline cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" aria-hidden="true" />
                Add Role
              </button>
            </div>

            {data.experience.map((exp, expIdx) => (
              <div key={exp.id} className="space-y-3 border-t border-slate-100 pt-4 first:border-t-0 first:pt-0">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label={`Experience ${expIdx + 1} Role Title`}
                    placeholder="Role Title"
                    value={exp.role}
                    onChange={(e) => {
                      const next = [...data.experience];
                      next[expIdx] = { ...exp, role: e.target.value };
                      setData({ ...data, experience: next });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-medium"
                  />
                  <input
                    type="text"
                    aria-label={`Experience ${expIdx + 1} Company Name`}
                    placeholder="Company Name"
                    value={exp.company}
                    onChange={(e) => {
                      const next = [...data.experience];
                      next[expIdx] = { ...exp, company: e.target.value };
                      setData({ ...data, experience: next });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm"
                  />
                  <input
                    type="text"
                    aria-label={`Experience ${expIdx + 1} Duration`}
                    placeholder="Duration (e.g. Jul 2023 – Present)"
                    value={exp.duration}
                    onChange={(e) => {
                      const next = [...data.experience];
                      next[expIdx] = { ...exp, duration: e.target.value };
                      setData({ ...data, experience: next });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      aria-label={`Experience ${expIdx + 1} Location`}
                      placeholder="Location"
                      value={exp.location}
                      onChange={(e) => {
                        const next = [...data.experience];
                        next[expIdx] = { ...exp, location: e.target.value };
                        setData({ ...data, experience: next });
                      }}
                      className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      aria-label={`Delete experience ${exp.company || expIdx + 1}`}
                      onClick={() =>
                        setData({
                          ...data,
                          experience: data.experience.filter((item) => item.id !== exp.id),
                        })
                      }
                      className="p-1.5 text-slate-500 hover:text-red-600 cursor-pointer"
                    >
                      <Trash2 className="h-4 w-4" aria-hidden="true" />
                    </button>
                  </div>
                </div>

                <div className="space-y-2">
                  {exp.bullets.map((bullet, bIdx) => (
                    <div key={bIdx} className="flex items-start gap-2">
                      <textarea
                        rows={2}
                        aria-label={`Experience ${expIdx + 1} bullet ${bIdx + 1}`}
                        value={bullet}
                        onChange={(e) => {
                          const next = [...data.experience];
                          const bullets = [...exp.bullets];
                          bullets[bIdx] = e.target.value;
                          next[expIdx] = { ...exp, bullets };
                          setData({ ...data, experience: next });
                        }}
                        className="flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs leading-relaxed"
                      />
                      <button
                        type="button"
                        onClick={() => handleEnhanceBullet(exp.id, bIdx, bullet)}
                        disabled={aiLoadingKey === `${exp.id}-${bIdx}` || !bullet.trim()}
                        title="Improve bullet clarity with Gemini (requires approval)"
                        className="inline-flex items-center gap-1 rounded-lg border border-slate-300 bg-slate-50 px-2.5 py-1.5 text-[11px] font-medium text-slate-700 hover:bg-blue-50 hover:text-blue-700 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
                        {aiLoadingKey === `${exp.id}-${bIdx}` ? 'Polishing...' : 'AI Polish'}
                      </button>
                    </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...data.experience];
                      next[expIdx] = { ...exp, bullets: [...exp.bullets, ''] };
                      setData({ ...data, experience: next });
                    }}
                    className="text-xs text-slate-600 hover:text-slate-900 cursor-pointer"
                  >
                    + Add achievement bullet
                  </button>
                </div>
              </div>
            ))}
          </div>

          {/* Education & Projects */}
          <div className="rounded-xl border border-slate-200 bg-white p-5 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-slate-900">Education & Projects</h2>
              <div className="flex gap-3">
                <button
                  type="button"
                  onClick={addEducation}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  + Education
                </button>
                <button
                  type="button"
                  onClick={addProject}
                  className="text-xs font-medium text-blue-700 hover:underline cursor-pointer"
                >
                  + Project
                </button>
              </div>
            </div>

            {data.education.map((edu, idx) => (
              <div key={edu.id} className="grid grid-cols-1 gap-2 sm:grid-cols-2 border-t border-slate-100 pt-3">
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} Institution`}
                  placeholder="Institution"
                  value={edu.institution}
                  onChange={(e) => {
                    const next = [...data.education];
                    next[idx] = { ...edu, institution: e.target.value };
                    setData({ ...data, education: next });
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} Degree`}
                  placeholder="Degree"
                  value={edu.degree}
                  onChange={(e) => {
                    const next = [...data.education];
                    next[idx] = { ...edu, degree: e.target.value };
                    setData({ ...data, education: next });
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} Years`}
                  placeholder="Years (e.g. 2018 – 2022)"
                  value={edu.year}
                  onChange={(e) => {
                    const next = [...data.education];
                    next[idx] = { ...edu, year: e.target.value };
                    setData({ ...data, education: next });
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
                <input
                  type="text"
                  aria-label={`Education ${idx + 1} CGPA or Percentage`}
                  placeholder="CGPA / Percentage"
                  value={edu.score}
                  onChange={(e) => {
                    const next = [...data.education];
                    next[idx] = { ...edu, score: e.target.value };
                    setData({ ...data, education: next });
                  }}
                  className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            ))}

            {data.projects.map((proj, idx) => (
              <div key={proj.id} className="space-y-2 border-t border-slate-100 pt-3">
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <input
                    type="text"
                    aria-label={`Project ${idx + 1} Name`}
                    placeholder="Project Name"
                    value={proj.name}
                    onChange={(e) => {
                      const next = [...data.projects];
                      next[idx] = { ...proj, name: e.target.value };
                      setData({ ...data, projects: next });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs font-medium"
                  />
                  <input
                    type="text"
                    aria-label={`Project ${idx + 1} Tech Stack`}
                    placeholder="Tech Stack"
                    value={proj.techStack}
                    onChange={(e) => {
                      const next = [...data.projects];
                      next[idx] = { ...proj, techStack: e.target.value };
                      setData({ ...data, projects: next });
                    }}
                    className="rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                </div>
                <textarea
                  rows={2}
                  aria-label={`Project ${idx + 1} Architecture and Outcome Summary`}
                  placeholder="Concise architecture & outcome summary"
                  value={proj.summary}
                  onChange={(e) => {
                    const next = [...data.projects];
                    next[idx] = { ...proj, summary: e.target.value };
                    setData({ ...data, projects: next });
                  }}
                  className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                />
              </div>
            ))}
          </div>
        </div>

        {/* Right: Live Printable ATS Resume Sheet */}
        <div className="xl:col-span-6">
          <div
            className={`print-only-resume rounded-xl border border-slate-200 bg-white p-8 shadow-sm ${
              templateId === 'classic-executive'
                ? 'font-serif'
                : templateId === 'technical-compact'
                ? 'text-[13px]'
                : ''
            }`}
          >
            <div
              className={`border-b pb-4 ${
                templateId === 'modern-minimal'
                  ? 'border-blue-700'
                  : 'border-slate-900'
              }`}
            >
              <h2 className="text-2xl font-bold text-slate-900">
                {data.fullName || 'Your Name'}
              </h2>
              <p className="mt-0.5 text-sm font-medium text-slate-700">
                {data.headline || targetRole}
              </p>
              <p className="mt-2 text-xs text-slate-500">
                {[data.email, data.phone, data.location].filter(Boolean).join(' · ')}
              </p>
            </div>

            {data.summary && (
              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Summary
                </h3>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-700">{data.summary}</p>
              </div>
            )}

            {data.skills.length > 0 && (
              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Technical Skills
                </h3>
                <p className="mt-1.5 text-xs text-slate-700 leading-relaxed">
                  {data.skills.join(' · ')}
                </p>
              </div>
            )}

            {data.experience.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Experience
                </h3>
                <div className="mt-2 space-y-3.5">
                  {data.experience.map((exp) => (
                    <div key={exp.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900">
                          {exp.role || 'Role'} · {exp.company || 'Company'}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums shrink-0">
                          {exp.duration}
                        </p>
                      </div>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-700">
                        {exp.bullets.filter(Boolean).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.internships.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Internships
                </h3>
                <div className="mt-2 space-y-2.5">
                  {data.internships.map((intern) => (
                    <div key={intern.id}>
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="text-xs font-bold text-slate-900">
                          {intern.role} · {intern.company}
                        </p>
                        <p className="text-[11px] text-slate-500 tabular-nums">{intern.duration}</p>
                      </div>
                      <ul className="mt-1 list-disc pl-4 space-y-1 text-xs text-slate-700">
                        {intern.bullets.filter(Boolean).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.projects.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Projects
                </h3>
                <div className="mt-2 space-y-2">
                  {data.projects.map((proj) => (
                    <div key={proj.id}>
                      <p className="text-xs font-bold text-slate-900">
                        {proj.name}{' '}
                        {proj.techStack && (
                          <span className="font-normal text-slate-500">({proj.techStack})</span>
                        )}
                      </p>
                      <p className="text-xs text-slate-700">{proj.summary}</p>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {data.education.length > 0 && (
              <div className="mt-5">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-900">
                  Education
                </h3>
                <div className="mt-2 space-y-1.5">
                  {data.education.map((edu) => (
                    <div key={edu.id} className="flex items-baseline justify-between gap-2 text-xs">
                      <div>
                        <span className="font-semibold text-slate-900">{edu.degree}</span>
                        <span className="text-slate-600"> · {edu.institution}</span>
                      </div>
                      <span className="text-[11px] text-slate-500 tabular-nums shrink-0">
                        {edu.year} {edu.score ? `· ${edu.score}` : ''}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {(data.certifications.length > 0 || data.achievements.length > 0) && (
              <div className="mt-5 border-t border-slate-100 pt-3 text-xs text-slate-700 space-y-1">
                {data.certifications.length > 0 && (
                  <p>
                    <strong>Certifications:</strong> {data.certifications.join(' · ')}
                  </p>
                )}
                {data.achievements.length > 0 && (
                  <p>
                    <strong>Achievements:</strong> {data.achievements.join(' · ')}
                  </p>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
