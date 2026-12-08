import React, { useEffect, useState } from 'react';
import {
  Plus,
  Save,
  Download,
  Sparkles,
  Trash2,
  FilePlus2,
  Check,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { apiRequest } from '../lib/api';
import type { ResumeBuilderData, ResumeRecord, UserProfile } from '../types/career';

interface ResumeBuilderViewProps {
  profile: UserProfile;
  autoSave: boolean;
  onDataChanged: () => void;
}

function makeDefaultData(profile: UserProfile): ResumeBuilderData {
  return {
    personal: {
      fullName: profile.name || '',
      email: profile.email || '',
      phone: '',
      location: profile.preferred_location || '',
      website: '',
      linkedin: '',
      github: '',
      title: profile.target_role || '',
    },
    summary: '',
    education: [
      {
        id: 'edu_1',
        institution: profile.education || '',
        degree: '',
        field: '',
        startDate: '',
        endDate: '',
        gpa: '',
        highlights: '',
      },
    ],
    experience: [
      {
        id: 'exp_1',
        company: '',
        role: '',
        location: '',
        startDate: '',
        endDate: '',
        bullets: [''],
      },
    ],
    projects: [
      {
        id: 'proj_1',
        name: '',
        techStack: '',
        link: '',
        description: '',
        bullets: [''],
      },
    ],
    skills: [
      {
        id: 'sk_1',
        category: 'Core Skills',
        items: profile.skills.join(', '),
      },
    ],
    certifications: [],
    achievements: [],
    activities: [],
  };
}

function serializeToPlainText(data: ResumeBuilderData): string {
  const lines: string[] = [];
  lines.push(`${data.personal.fullName} — ${data.personal.title}`);
  lines.push(
    [data.personal.email, data.personal.phone, data.personal.location, data.personal.linkedin, data.personal.github]
      .filter(Boolean)
      .join(' | ')
  );
  if (data.summary) lines.push('\nSUMMARY\n' + data.summary);
  if (data.skills.some((s) => s.items.trim())) {
    lines.push(
      '\nSKILLS\n' + data.skills.filter((s) => s.items.trim()).map((s) => `${s.category}: ${s.items}`).join('\n')
    );
  }
  if (data.experience.some((e) => e.company || e.role)) {
    lines.push('\nEXPERIENCE');
    for (const exp of data.experience) {
      if (!exp.company && !exp.role) continue;
      lines.push(`${exp.role} — ${exp.company} (${exp.startDate} - ${exp.endDate})`);
      exp.bullets.filter(Boolean).forEach((b) => lines.push(`- ${b}`));
    }
  }
  if (data.projects.some((p) => p.name)) {
    lines.push('\nPROJECTS');
    for (const proj of data.projects) {
      if (!proj.name) continue;
      lines.push(`${proj.name} (${proj.techStack}) ${proj.description}`);
      proj.bullets.filter(Boolean).forEach((b) => lines.push(`- ${b}`));
    }
  }
  if (data.education.some((e) => e.institution)) {
    lines.push('\nEDUCATION');
    for (const edu of data.education) {
      if (!edu.institution) continue;
      lines.push(`${edu.degree} ${edu.field} — ${edu.institution} (${edu.startDate} - ${edu.endDate})`);
    }
  }
  if (data.certifications.length > 0) {
    lines.push('\nCERTIFICATIONS\n' + data.certifications.map((c) => `${c.name} (${c.issuer}, ${c.date})`).join('\n'));
  }
  if (data.achievements.filter(Boolean).length > 0) {
    lines.push('\nACHIEVEMENTS\n' + data.achievements.filter(Boolean).map((a) => `- ${a}`).join('\n'));
  }
  if (data.activities.filter(Boolean).length > 0) {
    lines.push('\nACTIVITIES\n' + data.activities.filter(Boolean).map((a) => `- ${a}`).join('\n'));
  }
  return lines.join('\n').trim();
}

export default function ResumeBuilderView({
  profile,
  autoSave,
  onDataChanged,
}: ResumeBuilderViewProps) {
  const [versions, setVersions] = useState<ResumeRecord[]>([]);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [title, setTitle] = useState(profile.target_role ? `${profile.target_role} Resume` : 'Primary Resume');
  const [template, setTemplate] = useState<'modern' | 'classic' | 'compact'>('modern');
  const [data, setData] = useState<ResumeBuilderData>(() => makeDefaultData(profile));
  const [activeTab, setActiveTab] = useState<
    'personal' | 'experience' | 'projects' | 'education' | 'skills' | 'extras'
  >('personal');

  const [saving, setSaving] = useState(false);
  const [savedNotice, setSavedNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // AI Assist panel state
  const [aiLoading, setAiLoading] = useState(false);
  const [aiResult, setAiResult] = useState<{
    action: string;
    suggestions: string[];
    action_verbs: string[];
  } | null>(null);

  async function loadVersions() {
    try {
      const res = await apiRequest<{ resumes: ResumeRecord[] }>('/resumes');
      const builderResumes = res.resumes.filter((r) => r.source_type === 'builder' && r.structured_data);
      setVersions(builderResumes);
      if (builderResumes.length > 0 && !activeId) {
        const first = builderResumes[0];
        setActiveId(first.id);
        setTitle(first.title);
        setTemplate(first.template_id);
        if (first.structured_data) setData(first.structured_data);
      }
    } catch {
      // ignore
    }
  }

  useEffect(() => {
    loadVersions();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function saveResume(silent = false) {
    if (!silent) setSaving(true);
    setError(null);
    const payload = {
      title: title.trim() || 'Untitled Resume',
      template_id: template,
      structured_data: data,
      raw_text: serializeToPlainText(data),
    };

    try {
      if (activeId) {
        const res = await apiRequest<{ resume: ResumeRecord }>(`/resumes/${activeId}`, {
          method: 'PUT',
          body: payload,
        });
        setVersions((prev) => prev.map((v) => (v.id === activeId ? res.resume : v)));
      } else {
        const res = await apiRequest<{ resume: ResumeRecord }>('/resumes', {
          method: 'POST',
          body: payload,
        });
        setActiveId(res.resume.id);
        setVersions((prev) => [res.resume, ...prev]);
      }
      if (!silent) {
        setSavedNotice('Resume version saved.');
        setTimeout(() => setSavedNotice(null), 2500);
      }
      onDataChanged();
    } catch (err: unknown) {
      if (!silent) setError(err instanceof Error ? err.message : 'Unable to save resume.');
    } finally {
      if (!silent) setSaving(false);
    }
  }

  // Optional auto-save for existing saved versions
  useEffect(() => {
    if (!autoSave || !activeId) return;
    const timer = setTimeout(() => {
      saveResume(true);
    }, 2500);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, title, template, autoSave, activeId]);

  function startNewVersion() {
    setActiveId(null);
    setTitle(`Resume Version ${versions.length + 1}`);
    setTemplate('modern');
    setData(makeDefaultData(profile));
    setAiResult(null);
  }

  function selectVersion(r: ResumeRecord) {
    setActiveId(r.id);
    setTitle(r.title);
    setTemplate(r.template_id);
    if (r.structured_data) setData(r.structured_data);
    setAiResult(null);
  }

  async function deleteVersion(id: number) {
    try {
      await apiRequest(`/resumes/${id}`, { method: 'DELETE' });
      const next = versions.filter((v) => v.id !== id);
      setVersions(next);
      if (activeId === id) {
        if (next[0]) selectVersion(next[0]);
        else startNewVersion();
      }
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete version.');
    }
  }

  async function runAiAssist(
    action: 'summary' | 'project_description' | 'improve_bullet' | 'action_verbs',
    context: string
  ) {
    setAiLoading(true);
    setError(null);
    try {
      const res = await apiRequest<{ suggestions: string[]; action_verbs: string[] }>(
        '/resumes/builder/assist',
        {
          method: 'POST',
          body: {
            action,
            context,
            target_role: data.personal.title || profile.target_role,
          },
        }
      );
      setAiResult({ action, ...res });
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'AI assistance failed.');
    } finally {
      setAiLoading(false);
    }
  }

  function exportToPdf() {
    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    const margin = template === 'compact' ? 36 : 48;
    const maxW = 612 - margin * 2;
    let y = margin;

    const accent: [number, number, number] =
      template === 'modern' ? [102, 83, 232] : template === 'compact' ? [15, 118, 110] : [24, 34, 56];

    const checkPage = (needed = 24) => {
      if (y + needed > 756) {
        doc.addPage();
        y = margin;
      }
    };

    const addSectionHeader = (label: string) => {
      checkPage(32);
      y += 6;
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(template === 'compact' ? 10 : 11);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text(label.toUpperCase(), margin, y);
      y += 4;
      doc.setDrawColor(accent[0], accent[1], accent[2]);
      doc.setLineWidth(0.7);
      doc.line(margin, y, margin + maxW, y);
      y += 14;
    };

    // Header
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(template === 'compact' ? 17 : 20);
    doc.setTextColor(24, 34, 56);
    doc.text(data.personal.fullName || 'Your Name', margin, y);
    y += 18;

    if (data.personal.title) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(11);
      doc.setTextColor(accent[0], accent[1], accent[2]);
      doc.text(data.personal.title, margin, y);
      y += 15;
    }

    const contactLine = [
      data.personal.email,
      data.personal.phone,
      data.personal.location,
      data.personal.linkedin,
      data.personal.github,
      data.personal.website,
    ]
      .filter(Boolean)
      .join('  |  ');

    if (contactLine) {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9);
      doc.setTextColor(100, 116, 139);
      const cLines = doc.splitTextToSize(contactLine, maxW);
      doc.text(cLines, margin, y);
      y += cLines.length * 12 + 6;
    }

    if (data.summary.trim()) {
      addSectionHeader('Summary');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      const sLines = doc.splitTextToSize(data.summary.trim(), maxW);
      doc.text(sLines, margin, y);
      y += sLines.length * 13 + 6;
    }

    const validExp = data.experience.filter((e) => e.company.trim() || e.role.trim());
    if (validExp.length > 0) {
      addSectionHeader('Experience');
      for (const exp of validExp) {
        checkPage(36);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 34, 56);
        doc.text(`${exp.role || 'Role'} — ${exp.company || 'Company'}`, margin, y);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        const rightMeta = [exp.location, [exp.startDate, exp.endDate].filter(Boolean).join(' – ')]
          .filter(Boolean)
          .join(' | ');
        if (rightMeta) doc.text(rightMeta, margin + maxW, y, { align: 'right' });
        y += 14;

        doc.setTextColor(30, 41, 59);
        doc.setFontSize(9.5);
        for (const bullet of exp.bullets.filter((b) => b.trim())) {
          const bLines = doc.splitTextToSize(`• ${bullet.trim()}`, maxW - 8);
          checkPage(bLines.length * 13 + 4);
          doc.text(bLines, margin + 6, y);
          y += bLines.length * 13 + 2;
        }
        y += 6;
      }
    }

    const validProjects = data.projects.filter((p) => p.name.trim());
    if (validProjects.length > 0) {
      addSectionHeader('Projects');
      for (const proj of validProjects) {
        checkPage(32);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 34, 56);
        doc.text(`${proj.name}${proj.techStack ? ` (${proj.techStack})` : ''}`, margin, y);
        y += 13;
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9.5);
        doc.setTextColor(30, 41, 59);
        if (proj.description.trim()) {
          const dLines = doc.splitTextToSize(proj.description.trim(), maxW);
          doc.text(dLines, margin, y);
          y += dLines.length * 13 + 2;
        }
        for (const bullet of proj.bullets.filter((b) => b.trim())) {
          const bLines = doc.splitTextToSize(`• ${bullet.trim()}`, maxW - 8);
          checkPage(bLines.length * 13 + 4);
          doc.text(bLines, margin + 6, y);
          y += bLines.length * 13 + 2;
        }
        y += 5;
      }
    }

    const validEdu = data.education.filter((e) => e.institution.trim());
    if (validEdu.length > 0) {
      addSectionHeader('Education');
      for (const edu of validEdu) {
        checkPage(28);
        doc.setFont('helvetica', 'bold');
        doc.setFontSize(10);
        doc.setTextColor(24, 34, 56);
        doc.text(edu.institution, margin, y);
        doc.setFont('helvetica', 'normal');
        doc.setFontSize(9);
        doc.setTextColor(100, 116, 139);
        const dates = [edu.startDate, edu.endDate].filter(Boolean).join(' – ');
        if (dates) doc.text(dates, margin + maxW, y, { align: 'right' });
        y += 13;
        doc.setTextColor(30, 41, 59);
        doc.setFontSize(9.5);
        const sub = [edu.degree, edu.field, edu.gpa ? `GPA: ${edu.gpa}` : ''].filter(Boolean).join(' · ');
        if (sub) {
          doc.text(sub, margin, y);
          y += 13;
        }
        if (edu.highlights.trim()) {
          const hLines = doc.splitTextToSize(edu.highlights.trim(), maxW);
          doc.text(hLines, margin, y);
          y += hLines.length * 13;
        }
        y += 4;
      }
    }

    const validSkills = data.skills.filter((s) => s.items.trim());
    if (validSkills.length > 0) {
      addSectionHeader('Skills');
      doc.setFontSize(9.5);
      for (const sk of validSkills) {
        checkPage(18);
        doc.setFont('helvetica', 'bold');
        doc.setTextColor(24, 34, 56);
        const prefix = `${sk.category || 'Skills'}: `;
        const full = doc.splitTextToSize(`${prefix}${sk.items.trim()}`, maxW);
        doc.setFont('helvetica', 'normal');
        doc.text(full, margin, y);
        y += full.length * 13 + 3;
      }
    }

    if (data.certifications.some((c) => c.name.trim())) {
      addSectionHeader('Certifications');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      doc.setTextColor(30, 41, 59);
      for (const cert of data.certifications.filter((c) => c.name.trim())) {
        checkPage(16);
        doc.text(
          `• ${cert.name}${cert.issuer ? ` — ${cert.issuer}` : ''}${cert.date ? ` (${cert.date})` : ''}`,
          margin + 4,
          y
        );
        y += 14;
      }
    }

    const validAch = data.achievements.filter((a) => a.trim());
    if (validAch.length > 0) {
      addSectionHeader('Achievements');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      for (const a of validAch) {
        const lines = doc.splitTextToSize(`• ${a.trim()}`, maxW - 8);
        checkPage(lines.length * 13 + 4);
        doc.text(lines, margin + 4, y);
        y += lines.length * 13 + 2;
      }
    }

    const validAct = data.activities.filter((a) => a.trim());
    if (validAct.length > 0) {
      addSectionHeader('Activities & Leadership');
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(9.5);
      for (const a of validAct) {
        const lines = doc.splitTextToSize(`• ${a.trim()}`, maxW - 8);
        checkPage(lines.length * 13 + 4);
        doc.text(lines, margin + 4, y);
        y += lines.length * 13 + 2;
      }
    }

    const safeFile = (title || 'resume').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    doc.save(`${safeFile}.pdf`);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Resume Builder</h2>
          <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
            Build ATS-ready resumes with live preview, AI writing assistance, saved versions, and direct PDF export.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={startNewVersion}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer whitespace-nowrap"
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>New Version</span>
          </button>
          <button
            type="button"
            onClick={() => saveResume(false)}
            disabled={saving}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] hover:border-[#7865F5]/40 cursor-pointer whitespace-nowrap"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{saving ? 'Saving...' : 'Save Version'}</span>
          </button>
          <button
            type="button"
            onClick={exportToPdf}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary hover:opacity-95 cursor-pointer whitespace-nowrap"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export PDF</span>
          </button>
        </div>
      </div>

      {savedNotice && (
        <div className="px-4 py-2 rounded-xl bg-[#46D6A0]/10 border border-[#46D6A0]/30 text-xs text-[#15803D] dark:text-[#46D6A0] inline-flex items-center gap-1.5">
          <Check className="w-3.5 h-3.5" />
          <span>{savedNotice}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
          {error}
        </div>
      )}

      {/* Version Bar + Template Switcher */}
      <div className="p-4 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3 flex-1">
          <input
            type="text"
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            placeholder="Resume version title"
            className="px-3.5 py-2 rounded-xl text-sm font-semibold bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 w-60"
          />
          {versions.length > 0 && (
            <div className="flex items-center gap-2">
              <select
                value={activeId ?? ''}
                onChange={(e) => {
                  const found = versions.find((v) => v.id === Number(e.target.value));
                  if (found) selectVersion(found);
                }}
                className="px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              >
                <option value="" disabled>
                  Load saved version...
                </option>
                {versions.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({v.updated_at.slice(0, 10)})
                  </option>
                ))}
              </select>
              {activeId && (
                <button
                  type="button"
                  onClick={() => deleteVersion(activeId)}
                  className="p-2 rounded-xl text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                  title="Delete current version"
                >
                  <Trash2 className="w-4 h-4" />
                </button>
              )}
            </div>
          )}
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] self-start lg:self-auto">
          {(['modern', 'classic', 'compact'] as const).map((tpl) => (
            <button
              key={tpl}
              type="button"
              onClick={() => setTemplate(tpl)}
              className={`px-3 py-1.5 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                template === tpl
                  ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                  : 'text-[#66758D] dark:text-[#9AA8C0]'
              }`}
            >
              {tpl}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split: Editor Left + Live Preview Right */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Editor */}
        <div className="xl:col-span-6 p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
          <div className="flex flex-wrap gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
            {(
              [
                ['personal', 'Personal & Summary'],
                ['experience', 'Experience'],
                ['projects', 'Projects'],
                ['education', 'Education'],
                ['skills', 'Skills'],
                ['extras', 'Certs & Extras'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setActiveTab(id)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold cursor-pointer whitespace-nowrap ${
                  activeTab === id
                    ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                    : 'text-[#66758D] dark:text-[#9AA8C0]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {activeTab === 'personal' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {(
                  [
                    ['fullName', 'Full Name'],
                    ['title', 'Professional Title / Target Role'],
                    ['email', 'Email'],
                    ['phone', 'Phone'],
                    ['location', 'Location'],
                    ['linkedin', 'LinkedIn URL'],
                    ['github', 'GitHub URL'],
                    ['website', 'Portfolio Website'],
                  ] as const
                ).map(([field, label]) => (
                  <div key={field}>
                    <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      {label}
                    </label>
                    <input
                      value={data.personal[field]}
                      onChange={(e) =>
                        setData({
                          ...data,
                          personal: { ...data.personal, [field]: e.target.value },
                        })
                      }
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    />
                  </div>
                ))}
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-medium text-[#66758D] dark:text-[#9AA8C0]">
                    Professional Summary
                  </label>
                  <button
                    type="button"
                    disabled={aiLoading}
                    onClick={() =>
                      runAiAssist(
                        'summary',
                        `Name: ${data.personal.fullName}\nRole: ${data.personal.title}\nSkills: ${data.skills.map((s) => s.items).join(', ')}\nDraft: ${data.summary || profile.experience_summary || 'Recent candidate seeking role'}`
                      )
                    }
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiLoading ? 'Generating...' : 'AI Draft Summary'}</span>
                  </button>
                </div>
                <textarea
                  rows={4}
                  value={data.summary}
                  onChange={(e) => setData({ ...data, summary: e.target.value })}
                  placeholder="Concise 2-3 sentence summary highlighting your skills, projects, and impact..."
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
            </div>
          )}

          {activeTab === 'experience' && (
            <div className="space-y-4">
              {data.experience.map((exp, idx) => (
                <div
                  key={exp.id}
                  className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]/70 space-y-3"
                >
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">Experience #{idx + 1}</span>
                    {data.experience.length > 1 && (
                      <button
                        type="button"
                        onClick={() =>
                          setData({
                            ...data,
                            experience: data.experience.filter((e) => e.id !== exp.id),
                          })
                        }
                        className="text-xs text-[#FF7185] cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      placeholder="Role / Title"
                      value={exp.role}
                      onChange={(e) => {
                        const next = [...data.experience];
                        next[idx] = { ...exp, role: e.target.value };
                        setData({ ...data, experience: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Company"
                      value={exp.company}
                      onChange={(e) => {
                        const next = [...data.experience];
                        next[idx] = { ...exp, company: e.target.value };
                        setData({ ...data, experience: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Location"
                      value={exp.location}
                      onChange={(e) => {
                        const next = [...data.experience];
                        next[idx] = { ...exp, location: e.target.value };
                        setData({ ...data, experience: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <div className="grid grid-cols-2 gap-2">
                      <input
                        placeholder="Start (e.g. Jan 2024)"
                        value={exp.startDate}
                        onChange={(e) => {
                          const next = [...data.experience];
                          next[idx] = { ...exp, startDate: e.target.value };
                          setData({ ...data, experience: next });
                        }}
                        className="px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                      />
                      <input
                        placeholder="End / Present"
                        value={exp.endDate}
                        onChange={(e) => {
                          const next = [...data.experience];
                          next[idx] = { ...exp, endDate: e.target.value };
                          setData({ ...data, experience: next });
                        }}
                        className="px-2.5 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0]">
                        Impact Bullets
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          runAiAssist(
                            'improve_bullet',
                            `${exp.role} at ${exp.company}: ${exp.bullets.filter(Boolean).join(' | ') || 'Built software features and collaborated with engineering team'}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>AI Improve Bullets</span>
                      </button>
                    </div>
                    {exp.bullets.map((b, bIdx) => (
                      <div key={bIdx} className="flex gap-2">
                        <input
                          value={b}
                          onChange={(e) => {
                            const next = [...data.experience];
                            const bullets = [...exp.bullets];
                            bullets[bIdx] = e.target.value;
                            next[idx] = { ...exp, bullets };
                            setData({ ...data, experience: next });
                          }}
                          placeholder="Action verb + what you built + measurable result..."
                          className="flex-1 px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                        />
                        {exp.bullets.length > 1 && (
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...data.experience];
                              next[idx] = {
                                ...exp,
                                bullets: exp.bullets.filter((_, i) => i !== bIdx),
                              };
                              setData({ ...data, experience: next });
                            }}
                            className="text-xs text-[#66758D] hover:text-[#FF7185] px-1.5 cursor-pointer"
                          >
                            ×
                          </button>
                        )}
                      </div>
                    ))}
                    <button
                      type="button"
                      onClick={() => {
                        const next = [...data.experience];
                        next[idx] = { ...exp, bullets: [...exp.bullets, ''] };
                        setData({ ...data, experience: next });
                      }}
                      className="text-xs font-medium text-[#6653E8] dark:text-[#A78BFA] cursor-pointer"
                    >
                      + Add bullet
                    </button>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    experience: [
                      ...data.experience,
                      {
                        id: `exp_${Date.now()}`,
                        company: '',
                        role: '',
                        location: '',
                        startDate: '',
                        endDate: '',
                        bullets: [''],
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Experience Entry</span>
              </button>
            </div>
          )}

          {activeTab === 'projects' && (
            <div className="space-y-4">
              {data.projects.map((proj, idx) => (
                <div key={proj.id} className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]/70 space-y-2.5">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold">Project #{idx + 1}</span>
                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() =>
                          runAiAssist(
                            'project_description',
                            `Project: ${proj.name}\nTech: ${proj.techStack}\nNotes: ${proj.description} ${proj.bullets.join(' ')}`
                          )
                        }
                        className="inline-flex items-center gap-1 text-[11px] font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
                      >
                        <Sparkles className="w-3 h-3" />
                        <span>AI Polish Project</span>
                      </button>
                      {data.projects.length > 1 && (
                        <button
                          type="button"
                          onClick={() =>
                            setData({
                              ...data,
                              projects: data.projects.filter((p) => p.id !== proj.id),
                            })
                          }
                          className="text-xs text-[#FF7185] cursor-pointer"
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      placeholder="Project Name"
                      value={proj.name}
                      onChange={(e) => {
                        const next = [...data.projects];
                        next[idx] = { ...proj, name: e.target.value };
                        setData({ ...data, projects: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Tech Stack (e.g. React, Python, SQLite)"
                      value={proj.techStack}
                      onChange={(e) => {
                        const next = [...data.projects];
                        next[idx] = { ...proj, techStack: e.target.value };
                        setData({ ...data, projects: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                  </div>
                  <textarea
                    rows={2}
                    placeholder="Brief description of what the project solves..."
                    value={proj.description}
                    onChange={(e) => {
                      const next = [...data.projects];
                      next[idx] = { ...proj, description: e.target.value };
                      setData({ ...data, projects: next });
                    }}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                  />
                  {proj.bullets.map((b, bIdx) => (
                    <input
                      key={bIdx}
                      value={b}
                      onChange={(e) => {
                        const next = [...data.projects];
                        const bullets = [...proj.bullets];
                        bullets[bIdx] = e.target.value;
                        next[idx] = { ...proj, bullets };
                        setData({ ...data, projects: next });
                      }}
                      placeholder="Project highlight bullet..."
                      className="w-full px-3 py-1.5 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      const next = [...data.projects];
                      next[idx] = { ...proj, bullets: [...proj.bullets, ''] };
                      setData({ ...data, projects: next });
                    }}
                    className="text-xs font-medium text-[#6653E8] dark:text-[#A78BFA] cursor-pointer"
                  >
                    + Add project bullet
                  </button>
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    projects: [
                      ...data.projects,
                      { id: `proj_${Date.now()}`, name: '', techStack: '', link: '', description: '', bullets: [''] },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Project</span>
              </button>
            </div>
          )}

          {activeTab === 'education' && (
            <div className="space-y-4">
              {data.education.map((edu, idx) => (
                <div key={edu.id} className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]/70 space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    <input
                      placeholder="Institution / University"
                      value={edu.institution}
                      onChange={(e) => {
                        const next = [...data.education];
                        next[idx] = { ...edu, institution: e.target.value };
                        setData({ ...data, education: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Degree (e.g. B.S., M.S.)"
                      value={edu.degree}
                      onChange={(e) => {
                        const next = [...data.education];
                        next[idx] = { ...edu, degree: e.target.value };
                        setData({ ...data, education: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Field of Study"
                      value={edu.field}
                      onChange={(e) => {
                        const next = [...data.education];
                        next[idx] = { ...edu, field: e.target.value };
                        setData({ ...data, education: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="GPA (Optional)"
                      value={edu.gpa}
                      onChange={(e) => {
                        const next = [...data.education];
                        next[idx] = { ...edu, gpa: e.target.value };
                        setData({ ...data, education: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Start Year"
                      value={edu.startDate}
                      onChange={(e) => {
                        const next = [...data.education];
                        next[idx] = { ...edu, startDate: e.target.value };
                        setData({ ...data, education: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Graduation Year"
                      value={edu.endDate}
                      onChange={(e) => {
                        const next = [...data.education];
                        next[idx] = { ...edu, endDate: e.target.value };
                        setData({ ...data, education: next });
                      }}
                      className="px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                    />
                  </div>
                  <input
                    placeholder="Relevant coursework, honors, thesis..."
                    value={edu.highlights}
                    onChange={(e) => {
                      const next = [...data.education];
                      next[idx] = { ...edu, highlights: e.target.value };
                      setData({ ...data, education: next });
                    }}
                    className="w-full px-3 py-2 rounded-lg text-xs bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                  />
                </div>
              ))}
              <button
                type="button"
                onClick={() =>
                  setData({
                    ...data,
                    education: [
                      ...data.education,
                      {
                        id: `edu_${Date.now()}`,
                        institution: '',
                        degree: '',
                        field: '',
                        startDate: '',
                        endDate: '',
                        gpa: '',
                        highlights: '',
                      },
                    ],
                  })
                }
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add Education</span>
              </button>
            </div>
          )}

          {activeTab === 'skills' && (
            <div className="space-y-3">
              {data.skills.map((sk, idx) => (
                <div key={sk.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                  <input
                    placeholder="Category (e.g. Languages)"
                    value={sk.category}
                    onChange={(e) => {
                      const next = [...data.skills];
                      next[idx] = { ...sk, category: e.target.value };
                      setData({ ...data, skills: next });
                    }}
                    className="sm:col-span-4 px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  />
                  <input
                    placeholder="Comma-separated skills (Python, TypeScript, SQL...)"
                    value={sk.items}
                    onChange={(e) => {
                      const next = [...data.skills];
                      next[idx] = { ...sk, items: e.target.value };
                      setData({ ...data, skills: next });
                    }}
                    className="sm:col-span-8 px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  />
                </div>
              ))}
              <div className="flex items-center justify-between pt-2">
                <button
                  type="button"
                  onClick={() =>
                    setData({
                      ...data,
                      skills: [...data.skills, { id: `sk_${Date.now()}`, category: 'Tools & Cloud', items: '' }],
                    })
                  }
                  className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Add Skill Group</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    runAiAssist(
                      'action_verbs',
                      `Role: ${data.personal.title || profile.target_role}. Skills: ${data.skills.map((s) => s.items).join(', ')}`
                    )
                  }
                  className="inline-flex items-center gap-1 text-xs font-semibold text-[#6653E8] dark:text-[#A78BFA] cursor-pointer"
                >
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>Suggest Action Verbs</span>
                </button>
              </div>
            </div>
          )}

          {activeTab === 'extras' && (
            <div className="space-y-5">
              {/* Certifications */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold">Certifications</span>
                  <button
                    type="button"
                    onClick={() =>
                      setData({
                        ...data,
                        certifications: [
                          ...data.certifications,
                          { id: `cert_${Date.now()}`, name: '', issuer: '', date: '' },
                        ],
                      })
                    }
                    className="text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] cursor-pointer"
                  >
                    + Add Certification
                  </button>
                </div>
                {data.certifications.map((cert, idx) => (
                  <div key={cert.id} className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
                    <input
                      placeholder="Certification Name"
                      value={cert.name}
                      onChange={(e) => {
                        const next = [...data.certifications];
                        next[idx] = { ...cert, name: e.target.value };
                        setData({ ...data, certifications: next });
                      }}
                      className="px-2.5 py-2 rounded-lg text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Issuer"
                      value={cert.issuer}
                      onChange={(e) => {
                        const next = [...data.certifications];
                        next[idx] = { ...cert, issuer: e.target.value };
                        setData({ ...data, certifications: next });
                      }}
                      className="px-2.5 py-2 rounded-lg text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    />
                    <input
                      placeholder="Date"
                      value={cert.date}
                      onChange={(e) => {
                        const next = [...data.certifications];
                        next[idx] = { ...cert, date: e.target.value };
                        setData({ ...data, certifications: next });
                      }}
                      className="px-2.5 py-2 rounded-lg text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    />
                  </div>
                ))}
              </div>

              {/* Achievements */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold">Achievements (one per line)</label>
                <textarea
                  rows={3}
                  value={data.achievements.join('\n')}
                  onChange={(e) => setData({ ...data, achievements: e.target.value.split('\n') })}
                  placeholder="1st Place Hackathon Winner (2025)&#10;Dean's List 4 consecutive semesters"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>

              {/* Activities */}
              <div className="space-y-2">
                <label className="block text-xs font-semibold">Activities & Leadership (one per line)</label>
                <textarea
                  rows={3}
                  value={data.activities.join('\n')}
                  onChange={(e) => setData({ ...data, activities: e.target.value.split('\n') })}
                  placeholder="Vice President, ACM Student Chapter&#10;Open-source contributor to developer tools"
                  className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                />
              </div>
            </div>
          )}

          {/* AI Assist Suggestions Output */}
          {aiResult && (
            <div className="p-4 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] space-y-3 border border-[#7865F5]/25">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-[#6653E8] dark:text-[#A78BFA]">
                  AI Writing Suggestions (AI-Generated)
                </span>
                <button
                  type="button"
                  onClick={() => setAiResult(null)}
                  className="text-xs text-[#66758D] dark:text-[#9AA8C0] cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
              {aiResult.action_verbs.length > 0 && (
                <p className="text-xs">
                  <span className="font-semibold">Strong Action Verbs: </span>
                  {aiResult.action_verbs.join(' · ')}
                </p>
              )}
              <div className="space-y-2">
                {aiResult.suggestions.map((sug, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-white dark:bg-[#131B2E] text-xs flex items-start justify-between gap-3"
                  >
                    <p className="leading-relaxed">{sug}</p>
                    {aiResult.action === 'summary' && (
                      <button
                        type="button"
                        onClick={() => setData({ ...data, summary: sug })}
                        className="text-[11px] font-semibold text-[#6653E8] dark:text-[#38D9F5] shrink-0 cursor-pointer"
                      >
                        Use
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Live Paper Preview */}
        <div className="xl:col-span-6">
          <div
            className={`rounded-2xl bg-white text-[#182238] border border-[#E5E9F2] shadow-sm ${
              template === 'compact' ? 'p-6 text-[11px]' : 'p-8 text-xs'
            } space-y-4`}
          >
            <header
              className={`pb-3 border-b ${
                template === 'modern'
                  ? 'border-[#6653E8]'
                  : template === 'compact'
                    ? 'border-[#0F766E]'
                    : 'border-[#182238]'
              }`}
            >
              <h3
                className={`${
                  template === 'compact' ? 'text-xl' : 'text-2xl'
                } font-bold tracking-tight text-[#182238]`}
              >
                {data.personal.fullName || 'Your Name'}
              </h3>
              {data.personal.title && (
                <p
                  className={`font-semibold mt-0.5 ${
                    template === 'modern'
                      ? 'text-[#6653E8]'
                      : template === 'compact'
                        ? 'text-[#0F766E]'
                        : 'text-[#475569]'
                  }`}
                >
                  {data.personal.title}
                </p>
              )}
              <p className="text-[11px] text-[#66758D] mt-1.5">
                {[
                  data.personal.email,
                  data.personal.phone,
                  data.personal.location,
                  data.personal.linkedin,
                  data.personal.github,
                  data.personal.website,
                ]
                  .filter(Boolean)
                  .join(' · ') || 'email@example.com · City, Country'}
              </p>
            </header>

            {data.summary.trim() && (
              <section className="space-y-1">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Summary
                </h4>
                <p className="leading-relaxed text-[#334155]">{data.summary}</p>
              </section>
            )}

            {data.experience.some((e) => e.company || e.role) && (
              <section className="space-y-2.5">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Experience
                </h4>
                {data.experience
                  .filter((e) => e.company || e.role)
                  .map((exp) => (
                    <div key={exp.id} className="space-y-1">
                      <div className="flex items-baseline justify-between gap-2">
                        <p className="font-bold">
                          {exp.role}
                          {exp.company ? ` — ${exp.company}` : ''}
                        </p>
                        <span className="text-[10px] text-[#66758D] shrink-0">
                          {[exp.location, [exp.startDate, exp.endDate].filter(Boolean).join(' – ')]
                            .filter(Boolean)
                            .join(' · ')}
                        </span>
                      </div>
                      <ul className="list-disc pl-4 space-y-0.5 text-[#334155]">
                        {exp.bullets.filter(Boolean).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </section>
            )}

            {data.projects.some((p) => p.name) && (
              <section className="space-y-2">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Projects
                </h4>
                {data.projects
                  .filter((p) => p.name)
                  .map((proj) => (
                    <div key={proj.id} className="space-y-0.5">
                      <p className="font-bold">
                        {proj.name}
                        {proj.techStack && (
                          <span className="font-normal text-[#66758D]"> · {proj.techStack}</span>
                        )}
                      </p>
                      {proj.description && <p className="text-[#334155]">{proj.description}</p>}
                      <ul className="list-disc pl-4 space-y-0.5 text-[#334155]">
                        {proj.bullets.filter(Boolean).map((b, i) => (
                          <li key={i}>{b}</li>
                        ))}
                      </ul>
                    </div>
                  ))}
              </section>
            )}

            {data.education.some((e) => e.institution) && (
              <section className="space-y-1.5">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Education
                </h4>
                {data.education
                  .filter((e) => e.institution)
                  .map((edu) => (
                    <div key={edu.id} className="flex items-baseline justify-between gap-2">
                      <div>
                        <p className="font-bold">{edu.institution}</p>
                        <p className="text-[#334155]">
                          {[edu.degree, edu.field, edu.gpa ? `GPA ${edu.gpa}` : ''].filter(Boolean).join(' · ')}
                        </p>
                        {edu.highlights && <p className="text-[11px] text-[#66758D]">{edu.highlights}</p>}
                      </div>
                      <span className="text-[10px] text-[#66758D] shrink-0">
                        {[edu.startDate, edu.endDate].filter(Boolean).join(' – ')}
                      </span>
                    </div>
                  ))}
              </section>
            )}

            {data.skills.some((s) => s.items.trim()) && (
              <section className="space-y-1">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Skills
                </h4>
                {data.skills
                  .filter((s) => s.items.trim())
                  .map((sk) => (
                    <p key={sk.id} className="text-[#334155]">
                      <span className="font-semibold text-[#182238]">{sk.category}: </span>
                      {sk.items}
                    </p>
                  ))}
              </section>
            )}

            {data.certifications.some((c) => c.name.trim()) && (
              <section className="space-y-1">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Certifications
                </h4>
                <ul className="list-disc pl-4 text-[#334155]">
                  {data.certifications
                    .filter((c) => c.name.trim())
                    .map((c) => (
                      <li key={c.id}>
                        {c.name}
                        {c.issuer ? ` — ${c.issuer}` : ''}
                        {c.date ? ` (${c.date})` : ''}
                      </li>
                    ))}
                </ul>
              </section>
            )}

            {data.achievements.some((a) => a.trim()) && (
              <section className="space-y-1">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Achievements
                </h4>
                <ul className="list-disc pl-4 text-[#334155]">
                  {data.achievements.filter(Boolean).map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </section>
            )}

            {data.activities.some((a) => a.trim()) && (
              <section className="space-y-1">
                <h4 className="font-bold tracking-wider uppercase text-[10px] text-[#6653E8]">
                  Activities & Leadership
                </h4>
                <ul className="list-disc pl-4 text-[#334155]">
                  {data.activities.filter(Boolean).map((a, i) => (
                    <li key={i}>{a}</li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
