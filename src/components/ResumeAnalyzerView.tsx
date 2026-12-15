import React, { useEffect, useRef, useState } from 'react';
import {
  Upload,
  FileText,
  Sparkles,
  Download,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  Target,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { jsPDF } from 'jspdf';
import { apiRequest } from '../lib/api';
import type { ResumeAnalysisResult, ResumeRecord, UserProfile } from '../types/career';

const MAX_UPLOAD_BYTES = 8 * 1024 * 1024; // 8 MB
const ANALYZE_CLIENT_TIMEOUT_MS = 65000;

interface ResumeAnalyzerViewProps {
  profile: UserProfile;
  onDataChanged: () => void;
}

export default function ResumeAnalyzerView({ profile, onDataChanged }: ResumeAnalyzerViewProps) {
  const [analyses, setAnalyses] = useState<ResumeAnalysisResult[]>([]);
  const [savedResumes, setSavedResumes] = useState<ResumeRecord[]>([]);
  const [selected, setSelected] = useState<ResumeAnalysisResult | null>(null);

  const [inputMode, setInputMode] = useState<'upload' | 'saved' | 'paste'>('upload');
  const [file, setFile] = useState<File | null>(null);
  const [selectedResumeId, setSelectedResumeId] = useState<string>('');
  const [pastedText, setPastedText] = useState('');
  const [targetRole, setTargetRole] = useState(profile.target_role || '');
  const [jobDescription, setJobDescription] = useState('');

  const [loading, setLoading] = useState(false);
  const [loadingStage, setLoadingStage] = useState<string>('');
  const [error, setError] = useState<string | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const inFlightRef = useRef(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const stageTimersRef = useRef<number[]>([]);

  async function loadData() {
    try {
      const [anRes, resRes] = await Promise.all([
        apiRequest<{ analyses: ResumeAnalysisResult[] }>('/resumes/analyses'),
        apiRequest<{ resumes: ResumeRecord[] }>('/resumes'),
      ]);
      setAnalyses(anRes.analyses);
      setSavedResumes(resRes.resumes);
      if (anRes.analyses.length > 0 && !selected) {
        setSelected(anRes.analyses[0]);
      }
      if (resRes.resumes.length > 0 && !selectedResumeId) {
        setSelectedResumeId(String(resRes.resumes[0].id));
      }
    } catch {
      // ignore initial empty load
    }
  }

  function clearStageTimers() {
    for (const id of stageTimersRef.current) {
      window.clearTimeout(id);
    }
    stageTimersRef.current = [];
  }

  useEffect(() => {
    loadData();
    return () => {
      clearStageTimers();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function validateSelectedFile(selectedFile: File): string | null {
    if (selectedFile.size === 0) {
      return 'The selected file is empty. Please choose a valid PDF, DOCX, or TXT resume.';
    }
    if (selectedFile.size > MAX_UPLOAD_BYTES) {
      return 'File exceeds the 8 MB maximum size limit. Please upload a smaller resume file.';
    }
    const lower = selectedFile.name.toLowerCase().trim();
    if (lower.endsWith('.doc') && !lower.endsWith('.docx')) {
      return 'Legacy .doc files are not supported. Please save your resume as .docx or .pdf and upload again.';
    }
    const allowedExt = lower.endsWith('.pdf') || lower.endsWith('.docx') || lower.endsWith('.txt');
    const allowedMime =
      selectedFile.type === 'application/pdf' ||
      selectedFile.type === 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' ||
      selectedFile.type === 'text/plain';
    if (!allowedExt && !allowedMime) {
      return 'Unsupported file type. Please upload a PDF, DOCX, or TXT resume.';
    }
    return null;
  }

  async function runAnalysis() {
    if (inFlightRef.current) return;

    setError(null);
    setCanRetry(false);

    if (inputMode === 'upload') {
      if (!file) {
        setError('Please choose a PDF, DOCX, or TXT resume file to upload.');
        return;
      }
      const fileError = validateSelectedFile(file);
      if (fileError) {
        setError(fileError);
        return;
      }
    } else if (inputMode === 'saved') {
      if (!selectedResumeId) {
        setError('Please select a saved resume.');
        return;
      }
    } else if (pastedText.trim().length < 40) {
      setError('Please paste at least 40 characters of resume text.');
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    clearStageTimers();

    if (inputMode === 'upload') {
      setLoadingStage('Extracting resume content...');
      stageTimersRef.current.push(
        window.setTimeout(() => {
          setLoadingStage('Analyzing resume for ATS compatibility...');
        }, 1200)
      );
    } else {
      setLoadingStage('Analyzing resume for ATS compatibility...');
    }

    stageTimersRef.current.push(
      window.setTimeout(() => {
        setLoadingStage('Still analyzing resume — complex resumes can take a few extra seconds...');
      }, 16000)
    );

    try {
      let res: { analysis: ResumeAnalysisResult };
      if (inputMode === 'upload' && file) {
        const fd = new FormData();
        fd.append('file', file);
        if (targetRole.trim()) fd.append('target_role', targetRole.trim());
        if (jobDescription.trim()) fd.append('job_description', jobDescription.trim());
        res = await apiRequest<{ analysis: ResumeAnalysisResult }>('/resumes/analyze', {
          method: 'POST',
          formData: fd,
          timeoutMs: ANALYZE_CLIENT_TIMEOUT_MS,
        });
      } else if (inputMode === 'saved') {
        res = await apiRequest<{ analysis: ResumeAnalysisResult }>('/resumes/analyze', {
          method: 'POST',
          body: {
            resume_id: Number(selectedResumeId),
            target_role: targetRole.trim(),
            job_description: jobDescription.trim(),
          },
          timeoutMs: ANALYZE_CLIENT_TIMEOUT_MS,
        });
      } else {
        res = await apiRequest<{ analysis: ResumeAnalysisResult }>('/resumes/analyze', {
          method: 'POST',
          body: {
            resume_title: targetRole ? `${targetRole} Resume` : 'Pasted Resume',
            resume_text: pastedText.trim(),
            target_role: targetRole.trim(),
            job_description: jobDescription.trim(),
          },
          timeoutMs: ANALYZE_CLIENT_TIMEOUT_MS,
        });
      }

      if (!res || !res.analysis || typeof res.analysis.overall_score !== 'number') {
        throw new Error('The server returned an incomplete analysis report. Please retry.');
      }

      setSelected(res.analysis);
      setAnalyses((prev) => [res.analysis, ...prev.filter((a) => a.id !== res.analysis.id)]);
      if (inputMode === 'upload') {
        setFile(null);
        if (fileInputRef.current) {
          fileInputRef.current.value = '';
        }
        // Keep saved resume dropdown updated with the newly uploaded resume
        apiRequest<{ resumes: ResumeRecord[] }>('/resumes')
          .then((resRes) => {
            setSavedResumes(resRes.resumes);
            if (resRes.resumes.length > 0 && !selectedResumeId) {
              setSelectedResumeId(String(resRes.resumes[0].id));
            }
          })
          .catch(() => {
            // non-fatal
          });
      }
      onDataChanged();
    } catch (err: unknown) {
      setError(
        err instanceof Error
          ? err.message
          : 'Resume analysis failed right now. Please try again.'
      );
      setCanRetry(true);
    } finally {
      clearStageTimers();
      inFlightRef.current = false;
      setLoading(false);
      setLoadingStage('');
    }
  }

  async function handleAnalyze(e: React.FormEvent) {
    e.preventDefault();
    await runAnalysis();
  }

  async function handleDelete(id: number) {
    try {
      await apiRequest(`/resumes/analyses/${id}`, { method: 'DELETE' });
      const next = analyses.filter((a) => a.id !== id);
      setAnalyses(next);
      if (selected?.id === id) setSelected(next[0] ?? null);
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete report.');
    }
  }

  function downloadPdfReport(report: ResumeAnalysisResult) {
    const doc = new jsPDF({ unit: 'pt', format: 'letter' });
    let y = 48;
    const margin = 48;
    const maxW = 516;

    const addHeading = (text: string) => {
      if (y > 700) {
        doc.addPage();
        y = 48;
      }
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.setTextColor(30, 41, 59);
      doc.text(text, margin, y);
      y += 18;
    };

    const addBullets = (items: string[]) => {
      doc.setFont('helvetica', 'normal');
      doc.setFontSize(10);
      doc.setTextColor(51, 65, 85);
      for (const item of items) {
        const lines = doc.splitTextToSize(`• ${item}`, maxW);
        if (y + lines.length * 14 > 740) {
          doc.addPage();
          y = 48;
        }
        doc.text(lines, margin, y);
        y += lines.length * 14 + 4;
      }
      y += 8;
    };

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(18);
    doc.setTextColor(102, 83, 232);
    doc.text('CareerPilot AI — Resume Analysis Report', margin, y);
    y += 22;

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);
    doc.text(
      `Resume: ${report.resume_title}  |  Date: ${report.created_at.slice(0, 10)}${report.target_role ? `  |  Target: ${report.target_role}` : ''}`,
      margin,
      y
    );
    y += 22;

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.setTextColor(15, 23, 42);
    doc.text(
      `Overall Score: ${report.overall_score}/100    ATS Compatibility: ${report.ats_score}/100${
        report.role_match_score !== null ? `    Role Match: ${report.role_match_score}/100` : ''
      }`,
      margin,
      y
    );
    y += 24;

    addHeading('Strengths');
    addBullets(report.strengths);
    addHeading('Weaknesses');
    addBullets(report.weaknesses);
    addHeading('Formatting Issues');
    addBullets(report.formatting_issues.length ? report.formatting_issues : ['No critical formatting issues detected.']);
    addHeading('Missing Keywords');
    addBullets(report.missing_keywords.length ? [report.missing_keywords.join(', ')] : ['None identified.']);
    addHeading('Improvement Suggestions');
    addBullets(report.improvement_suggestions);

    if (report.jd_comparison) {
      addHeading('Job Description Comparison');
      addBullets([
        report.jd_comparison.match_summary,
        ...report.jd_comparison.experience_gaps.map((g) => `Experience Gap: ${g}`),
        ...report.jd_comparison.suggested_changes.map((c) => `Suggested Change: ${c}`),
      ]);
    }

    doc.save(`resume-analysis-${report.id}.pdf`);
  }

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Resume Analyzer</h2>
        <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
          Upload PDF or DOCX resumes for ATS scoring, structural review, and optional Job Description comparison.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Input & Past Reports */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleAnalyze}
            className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4"
          >
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
              {(['upload', 'saved', 'paste'] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setInputMode(m)}
                  className={`flex-1 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    inputMode === m
                      ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                      : 'text-[#66758D] dark:text-[#9AA8C0]'
                  }`}
                >
                  {m === 'upload' ? 'Upload File' : m === 'saved' ? 'Saved Resume' : 'Paste Text'}
                </button>
              ))}
            </div>

            {inputMode === 'upload' && (
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                  Resume File (PDF, DOCX, or TXT · Max 8 MB)
                </label>
                <label className="flex flex-col items-center justify-center p-6 rounded-xl border border-dashed border-[#CBD5E1] dark:border-white/20 bg-[#F6F7FC] dark:bg-[#1B2640]/60 hover:border-[#7865F5] transition-colors cursor-pointer text-center">
                  <Upload className="w-5 h-5 text-[#6653E8] dark:text-[#38D9F5] mb-2" />
                  <span className="text-xs font-semibold">
                    {file ? file.name : 'Click to select PDF or DOCX file'}
                  </span>
                  <span className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] mt-0.5">
                    {file ? `${(file.size / 1024).toFixed(1)} KB ready for extraction` : 'Validated server-side text extraction'}
                  </span>
                  <input
                    ref={fileInputRef}
                    type="file"
                    accept=".pdf,.docx,.txt,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document,text/plain"
                    className="hidden"
                    disabled={loading}
                    onChange={(e) => {
                      const picked = e.target.files?.[0] ?? null;
                      setFile(picked);
                      setError(null);
                      setCanRetry(false);
                      if (picked) {
                        const fileErr = validateSelectedFile(picked);
                        if (fileErr) setError(fileErr);
                      }
                    }}
                  />
                </label>
              </div>
            )}

            {inputMode === 'saved' && (
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                  Select Saved Resume
                </label>
                {savedResumes.length === 0 ? (
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                    No saved resumes yet. Upload a file or create one in Resume Builder.
                  </p>
                ) : (
                  <select
                    value={selectedResumeId}
                    onChange={(e) => setSelectedResumeId(e.target.value)}
                    className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  >
                    {savedResumes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {r.title} ({r.source_type})
                      </option>
                    ))}
                  </select>
                )}
              </div>
            )}

            {inputMode === 'paste' && (
              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                  Paste Resume Content
                </label>
                <textarea
                  rows={6}
                  value={pastedText}
                  onChange={(e) => setPastedText(e.target.value)}
                  placeholder="Paste your full resume text here..."
                  className="w-full px-3.5 py-2.5 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Target Role (Optional)
              </label>
              <input
                type="text"
                value={targetRole}
                onChange={(e) => setTargetRole(e.target.value)}
                placeholder="e.g., Frontend Engineer, Data Science Intern"
                className="w-full px-3.5 py-2 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                Target Job Description (Optional — enables role match & gap analysis)
              </label>
              <textarea
                rows={4}
                value={jobDescription}
                onChange={(e) => setJobDescription(e.target.value)}
                placeholder="Paste a job description to compare required skills, experience gaps, and tailored edits..."
                className="w-full px-3.5 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
              />
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185] flex flex-col sm:flex-row sm:items-center justify-between gap-2.5"
              >
                <span>{error}</span>
                {canRetry && (
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => {
                      void runAnalysis();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] border border-[#E5E9F2] dark:border-white/10 hover:opacity-90 disabled:opacity-50 cursor-pointer shrink-0 self-start sm:self-auto"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                    <span>Retry</span>
                  </button>
                )}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{loading ? loadingStage || 'Analyzing Resume...' : 'Run ATS & AI Analysis'}</span>
            </button>
          </form>

          {/* Report History */}
          <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
            <h3 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
              Saved Analysis Reports ({analyses.length})
            </h3>
            {analyses.length === 0 ? (
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                Past evaluations will be saved here so you can track improvements over time.
              </p>
            ) : (
              <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                {analyses.map((a) => (
                  <div
                    key={a.id}
                    className={`py-2.5 flex items-center justify-between gap-2 ${
                      selected?.id === a.id ? 'text-[#6653E8] dark:text-[#A78BFA]' : ''
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => setSelected(a)}
                      className="text-left min-w-0 flex-1 cursor-pointer"
                    >
                      <p className="text-xs font-semibold truncate">{a.resume_title}</p>
                      <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums">
                        Score {a.overall_score}/100 · ATS {a.ats_score} · {a.created_at.slice(0, 10)}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDelete(a.id)}
                      className="p-1 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                      aria-label="Delete analysis report"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Report Viewer */}
        <div className="lg:col-span-7">
          {loading ? (
            <div className="p-12 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-3">
              <Loader2 className="w-7 h-7 mx-auto animate-spin text-[#6653E8] dark:text-[#38D9F5]" />
              <p className="text-sm font-semibold">
                {loadingStage || 'Analyzing resume...'}
              </p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                Evaluating ATS compatibility, section scores, missing keywords, and improvement suggestions. Your report will appear automatically as soon as analysis completes.
              </p>
            </div>
          ) : !selected ? (
            <div className="p-12 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-2">
              <FileText className="w-7 h-7 mx-auto text-[#6653E8] dark:text-[#38D9F5]" />
              <p className="text-sm font-semibold">No analysis report selected</p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                Upload a PDF or DOCX resume on the left to inspect ATS readiness, section breakdowns, missing keywords, and job description match insights.
              </p>
            </div>
          ) : (
            <div className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-6">
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3 pb-4 border-b border-[#E5E9F2] dark:border-white/10">
                <div>
                  <p className="text-[11px] font-medium text-[#6653E8] dark:text-[#A78BFA]">
                    AI-Generated Evaluation · {selected.created_at.slice(0, 10)}
                  </p>
                  <h3 className="text-lg font-bold mt-0.5">{selected.resume_title}</h3>
                  {selected.target_role && (
                    <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                      Target Role: {selected.target_role}
                    </p>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => downloadPdfReport(selected)}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] hover:opacity-90 cursor-pointer shrink-0"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download PDF Report</span>
                </button>
              </div>

              {/* Score Strip */}
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]">
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Overall Score</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#15803D] dark:text-[#46D6A0]">
                    {selected.overall_score}/100
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]">
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">ATS Compatibility</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#0284C7] dark:text-[#38D9F5]">
                    {selected.ats_score}/100
                  </p>
                </div>
                <div className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640] col-span-2 sm:col-span-1">
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">JD Role Match</p>
                  <p className="text-2xl font-bold font-mono tabular-nums mt-1 text-[#6653E8] dark:text-[#A78BFA]">
                    {selected.role_match_score !== null ? `${selected.role_match_score}/100` : 'No JD'}
                  </p>
                </div>
              </div>

              {/* Section Breakdown */}
              <div className="space-y-2.5">
                <h4 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                  Section Breakdown
                </h4>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {Object.entries(selected.section_scores || {}).map(([key, val]) => (
                    <div key={key} className="space-y-1">
                      <div className="flex items-center justify-between text-xs">
                        <span className="capitalize font-medium">{key}</span>
                        <span className="font-mono tabular-nums">{val}%</span>
                      </div>
                      <div className="h-1.5 rounded-full bg-[#EEF1F8] dark:bg-[#1B2640] overflow-hidden">
                        <div
                          className="h-full rounded-full cp-btn-primary"
                          style={{ width: `${Math.min(100, Math.max(0, Number(val)))}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Strengths & Weaknesses */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#15803D] dark:text-[#46D6A0] inline-flex items-center gap-1.5">
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>Strengths</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs leading-relaxed list-disc pl-4">
                    {(selected.strengths ?? []).map((s, i) => (
                      <li key={i}>{s}</li>
                    ))}
                  </ul>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold text-[#B45309] dark:text-[#F5B84B] inline-flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5" />
                    <span>Areas to Strengthen</span>
                  </h4>
                  <ul className="space-y-1.5 text-xs leading-relaxed list-disc pl-4">
                    {(selected.weaknesses ?? []).map((w, i) => (
                      <li key={i}>{w}</li>
                    ))}
                  </ul>
                </div>
              </div>

              {/* Formatting & Missing Keywords */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-5 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                    Formatting & ATS Checks
                  </h4>
                  {(selected.formatting_issues ?? []).length === 0 ? (
                    <p className="text-xs text-[#15803D] dark:text-[#46D6A0]">
                      No major ATS formatting issues detected.
                    </p>
                  ) : (
                    <ul className="space-y-1 text-xs list-disc pl-4">
                      {(selected.formatting_issues ?? []).map((f, i) => (
                        <li key={i}>{f}</li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="space-y-1.5">
                  <h4 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                    Missing Keywords
                  </h4>
                  <p className="text-xs leading-relaxed">
                    {(selected.missing_keywords ?? []).length > 0
                      ? (selected.missing_keywords ?? []).join(' · ')
                      : 'Strong keyword coverage detected.'}
                  </p>
                </div>
              </div>

              {/* Improvement Suggestions */}
              <div className="pt-3 border-t border-[#E5E9F2] dark:border-white/10 space-y-2">
                <h4 className="text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5]">
                  Actionable Improvement Suggestions
                </h4>
                <ol className="space-y-1.5 text-xs leading-relaxed list-decimal pl-4">
                  {(selected.improvement_suggestions ?? []).map((sug, i) => (
                    <li key={i}>{sug}</li>
                  ))}
                </ol>
              </div>

              {/* Job Description Comparison */}
              {selected.jd_comparison && (
                <div className="p-4 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640] space-y-3">
                  <div className="flex items-center gap-2 text-xs font-bold text-[#6653E8] dark:text-[#A78BFA]">
                    <Target className="w-4 h-4" />
                    <span>Job Description Comparison</span>
                  </div>
                  <p className="text-xs leading-relaxed">{selected.jd_comparison.match_summary}</p>
                  {(selected.jd_comparison.missing_skills ?? []).length > 0 && (
                    <p className="text-xs">
                      <span className="font-semibold">Missing JD Skills: </span>
                      {(selected.jd_comparison.missing_skills ?? []).join(' · ')}
                    </p>
                  )}
                  {(selected.jd_comparison.experience_gaps ?? []).length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold">Experience Gaps:</p>
                      <ul className="list-disc pl-4 text-xs space-y-1">
                        {(selected.jd_comparison.experience_gaps ?? []).map((gap, i) => (
                          <li key={i}>{gap}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                  {(selected.jd_comparison.suggested_changes ?? []).length > 0 && (
                    <div className="space-y-1">
                      <p className="text-xs font-semibold">Tailored Edits for This Role:</p>
                      <ul className="list-disc pl-4 text-xs space-y-1">
                        {(selected.jd_comparison.suggested_changes ?? []).map((ch, i) => (
                          <li key={i}>{ch}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
