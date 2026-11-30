import React, { useState } from 'react';
import type { WorkplaceType } from '../../types/offertrust';

export interface CreateJobFormPayload {
  title: string;
  department: string;
  location: string;
  workplaceType: WorkplaceType;
  employmentType: 'Full-time' | 'Part-time' | 'Internship' | 'Contract';
  salaryDisclosureStatus: 'disclosed' | 'undisclosed';
  compensationRangeLabel: string;
  educationRequirements: string;
  requiredSkills: string[];
  screeningQuestions: {
    id: string;
    prompt: string;
    required: boolean;
    type: 'text';
  }[];
  description: string;
}

interface HrJobComposerFormProps {
  busy: boolean;
  onCreateJob: (payload: CreateJobFormPayload) => Promise<boolean>;
}

export const HrJobComposerForm: React.FC<HrJobComposerFormProps> = ({
  busy,
  onCreateJob,
}) => {
  const [title, setTitle] = useState('');
  const [department, setDepartment] = useState('Engineering');
  const [location, setLocation] = useState('Bengaluru (Hybrid)');
  const [workplaceType, setWorkplaceType] = useState<WorkplaceType>('Hybrid');
  const [employmentType, setEmploymentType] = useState<
    'Full-time' | 'Part-time' | 'Internship' | 'Contract'
  >('Full-time');
  const [salaryDisclosed, setSalaryDisclosed] = useState(true);
  const [compRange, setCompRange] = useState('₹18L – ₹24L CTC');
  const [educationReq, setEducationReq] = useState('B.Tech / M.Tech / MCA or equivalent');
  const [reqSkills, setReqSkills] = useState('React, TypeScript, Node.js');
  const [screeningPrompt, setScreeningPrompt] = useState(
    'What is your earliest available joining date or notice period?'
  );
  const [description, setDescription] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await onCreateJob({
      title,
      department,
      location,
      workplaceType,
      employmentType,
      salaryDisclosureStatus: salaryDisclosed ? 'disclosed' : 'undisclosed',
      compensationRangeLabel: salaryDisclosed ? compRange : 'Compensation Not Disclosed',
      educationRequirements: educationReq,
      requiredSkills: reqSkills
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
      screeningQuestions: screeningPrompt.trim()
        ? [
            {
              id: `sq-${Date.now()}`,
              prompt: screeningPrompt.trim(),
              required: true,
              type: 'text',
            },
          ]
        : [],
      description,
    });
    if (ok) {
      setTitle('');
      setDescription('');
    }
  };

  return (
    <form onSubmit={handleSubmit} className="glass-panel rounded-xl p-6 space-y-4">
      <h2 className="text-sm font-bold text-slate-900">Create Organization Job Opening</h2>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        <div>
          <label htmlFor="hr-job-title" className="block text-[11px] font-medium text-slate-600 mb-1">
            Job Title *
          </label>
          <input
            id="hr-job-title"
            type="text"
            required
            placeholder="e.g. Platform Security Engineer"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs placeholder:text-slate-500"
          />
        </div>
        <div>
          <label htmlFor="hr-job-department" className="block text-[11px] font-medium text-slate-600 mb-1">
            Department
          </label>
          <input
            id="hr-job-department"
            type="text"
            value={department}
            onChange={(e) => setDepartment(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="hr-job-location" className="block text-[11px] font-medium text-slate-600 mb-1">
            Location
          </label>
          <input
            id="hr-job-location"
            type="text"
            value={location}
            onChange={(e) => setLocation(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="hr-job-workplace" className="block text-[11px] font-medium text-slate-600 mb-1">
            Work Mode
          </label>
          <select
            id="hr-job-workplace"
            value={workplaceType}
            onChange={(e) => setWorkplaceType(e.target.value as WorkplaceType)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="Remote">Remote</option>
            <option value="Hybrid">Hybrid</option>
            <option value="On-site">On-site</option>
          </select>
        </div>
        <div>
          <label htmlFor="hr-job-employment" className="block text-[11px] font-medium text-slate-600 mb-1">
            Employment Type
          </label>
          <select
            id="hr-job-employment"
            value={employmentType}
            onChange={(e) =>
              setEmploymentType(
                e.target.value as 'Full-time' | 'Part-time' | 'Internship' | 'Contract'
              )
            }
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          >
            <option value="Full-time">Full-time</option>
            <option value="Part-time">Part-time</option>
            <option value="Internship">Internship</option>
            <option value="Contract">Contract</option>
          </select>
        </div>
        <div>
          <label htmlFor="hr-job-skills" className="block text-[11px] font-medium text-slate-600 mb-1">
            Required Skills (comma separated)
          </label>
          <input
            id="hr-job-skills"
            type="text"
            value={reqSkills}
            onChange={(e) => setReqSkills(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>
      </div>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 items-end">
        <div>
          <label htmlFor="hr-job-salary-toggle" className="flex items-center gap-2 text-xs font-medium text-slate-700 mb-1 cursor-pointer">
            <input
              id="hr-job-salary-toggle"
              type="checkbox"
              checked={salaryDisclosed}
              onChange={(e) => setSalaryDisclosed(e.target.checked)}
            />
            Disclose Compensation Range
          </label>
          <input
            id="hr-job-salary-range"
            type="text"
            aria-label="Compensation range label"
            disabled={!salaryDisclosed}
            value={salaryDisclosed ? compRange : 'Compensation Not Disclosed'}
            onChange={(e) => setCompRange(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs disabled:bg-slate-50"
          />
        </div>
        <div>
          <label htmlFor="hr-job-education" className="block text-[11px] font-medium text-slate-600 mb-1">
            Education Requirements
          </label>
          <input
            id="hr-job-education"
            type="text"
            value={educationReq}
            onChange={(e) => setEducationReq(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>
        <div>
          <label htmlFor="hr-job-screening" className="block text-[11px] font-medium text-slate-600 mb-1">
            Screening Question (Optional)
          </label>
          <input
            id="hr-job-screening"
            type="text"
            value={screeningPrompt}
            onChange={(e) => setScreeningPrompt(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs"
          />
        </div>
      </div>

      <div>
        <label htmlFor="hr-job-description" className="block text-[11px] font-medium text-slate-600 mb-1">
          Role Description *
        </label>
        <textarea
          id="hr-job-description"
          rows={3}
          required
          placeholder="Role overview, responsibilities, and qualifications..."
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs placeholder:text-slate-500"
        />
      </div>
      <button
        type="submit"
        disabled={busy}
        className="rounded-lg bg-[#1e3a6e] px-4 py-2 text-xs font-medium text-white hover:bg-[#162d57] disabled:opacity-50 cursor-pointer"
      >
        {busy ? 'Publishing...' : 'Publish Job Opening'}
      </button>
    </form>
  );
};
