import React from 'react';
import type { ResumeData, ResumeTemplateId } from '../../types/offertrust';

interface ResumePreviewSheetProps {
  data: ResumeData;
  templateId: ResumeTemplateId;
  targetRole: string;
}

export const ResumePreviewSheet: React.FC<ResumePreviewSheetProps> = ({
  data,
  templateId,
  targetRole,
}) => {
  return (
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
          templateId === 'modern-minimal' ? 'border-blue-700' : 'border-slate-900'
        }`}
      >
        <h2 className="text-2xl font-bold text-slate-900">
          {data.fullName || 'Your Name'}
        </h2>
        <p className="mt-0.5 text-sm font-medium text-slate-700">
          {data.headline || targetRole}
        </p>
        <p className="mt-2 text-xs text-slate-600">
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
                  <p className="text-[11px] text-slate-600 tabular-nums shrink-0">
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
                  <p className="text-[11px] text-slate-600 tabular-nums">{intern.duration}</p>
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
                    <span className="font-normal text-slate-600">({proj.techStack})</span>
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
                <span className="text-[11px] text-slate-600 tabular-nums shrink-0">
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
  );
};
