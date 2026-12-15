import { Router } from 'express';
import multer from 'multer';
import { db, safeJsonParse } from '../db';
import { AuthenticatedRequest, requireAuth } from '../auth';
import { clampInt, cleanString, cleanStringArray, sanitizeHttpUrl } from '../utils/cache';
import {
  AiServiceError,
  analyzeResumeWithAI,
  assistResumeBuilderWithAI,
  chatCareerAssistantWithAI,
  evaluateInterviewAnswerWithAI,
  generateCareerRoadmapWithAI,
  generateInterviewQuestionWithAI,
  withPromiseTimeout,
} from '../services/aiService';
import { searchJobs } from '../services/jobSearchService';
import {
  researchCompany,
  CompanyResearchError,
  normalizeCompanyResearchPayload,
} from '../services/companyResearchService';
import { extractResumeFileText, FileValidationError } from '../services/fileExtractService';
import {
  assistantChatLimiter,
  companyResearchLimiter,
  interviewAiLimiter,
  jobSearchLimiter,
  resumeAnalysisLimiter,
  resumeBuilderAssistLimiter,
  roadmapGenerateLimiter,
} from '../middleware/rateLimiters';
import { APPLICATION_STATUSES, type ApplicationStatus } from '../../src/types/career';

const router = Router();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 8 * 1024 * 1024 },
});

function formatResumeRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    title: String(row.title ?? 'Untitled Resume'),
    source_type: (row.source_type as 'uploaded' | 'builder') || 'builder',
    template_id: (row.template_id as 'modern' | 'classic' | 'compact') || 'modern',
    file_name: row.file_name ? String(row.file_name) : null,
    raw_text: String(row.raw_text ?? ''),
    structured_data: row.structured_json ? safeJsonParse(String(row.structured_json), null) : null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

function formatAnalysisRow(row: Record<string, unknown>) {
  const details = safeJsonParse<Record<string, unknown>>(String(row.analysis_json ?? '{}'), {});
  const rawSections =
    details.section_scores && typeof details.section_scores === 'object'
      ? (details.section_scores as Record<string, unknown>)
      : {};
  const rawJd =
    details.jd_comparison && typeof details.jd_comparison === 'object'
      ? (details.jd_comparison as Record<string, unknown>)
      : null;

  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    resume_id: row.resume_id ? Number(row.resume_id) : null,
    resume_title: String(row.resume_title ?? 'Resume Analysis'),
    target_role: String(row.target_role ?? ''),
    job_description: String(row.job_description ?? ''),
    overall_score: Number(row.overall_score ?? 0),
    ats_score: Number(row.ats_score ?? 0),
    role_match_score: row.role_match_score !== null && row.role_match_score !== undefined ? Number(row.role_match_score) : null,
    section_scores: {
      structure: clampInt(rawSections.structure, 0, 100, 0),
      skills: clampInt(rawSections.skills, 0, 100, 0),
      experience: clampInt(rawSections.experience, 0, 100, 0),
      education: clampInt(rawSections.education, 0, 100, 0),
      projects: clampInt(rawSections.projects, 0, 100, 0),
      keywords: clampInt(rawSections.keywords, 0, 100, 0),
    },
    strengths: Array.isArray(details.strengths) ? details.strengths.map(String) : [],
    weaknesses: Array.isArray(details.weaknesses) ? details.weaknesses.map(String) : [],
    formatting_issues: Array.isArray(details.formatting_issues) ? details.formatting_issues.map(String) : [],
    missing_keywords: Array.isArray(details.missing_keywords) ? details.missing_keywords.map(String) : [],
    improvement_suggestions: Array.isArray(details.improvement_suggestions) ? details.improvement_suggestions.map(String) : [],
    jd_comparison: rawJd
      ? {
          missing_skills: Array.isArray(rawJd.missing_skills) ? rawJd.missing_skills.map(String) : [],
          experience_gaps: Array.isArray(rawJd.experience_gaps) ? rawJd.experience_gaps.map(String) : [],
          suggested_changes: Array.isArray(rawJd.suggested_changes) ? rawJd.suggested_changes.map(String) : [],
          match_summary: typeof rawJd.match_summary === 'string' ? rawJd.match_summary : '',
        }
      : null,
    is_ai_generated: true,
    created_at: String(row.created_at ?? ''),
  };
}

function formatSavedJobRow(row: Record<string, unknown>) {
  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    external_id: String(row.external_id ?? ''),
    title: String(row.title ?? ''),
    company: String(row.company ?? ''),
    location: String(row.location ?? ''),
    salary_text: row.salary_text ? String(row.salary_text) : null,
    work_mode: String(row.work_mode ?? ''),
    employment_type: String(row.employment_type ?? ''),
    skills: safeJsonParse<string[]>(String(row.skills_json ?? '[]'), []),
    posted_date: String(row.posted_date ?? ''),
    apply_url: String(row.apply_url ?? ''),
    description: String(row.description ?? ''),
    source: String(row.source ?? ''),
    created_at: String(row.created_at ?? ''),
  };
}

function formatInterviewSession(sessionRow: Record<string, unknown>) {
  const questions = db
    .prepare('SELECT * FROM interview_questions WHERE session_id = ? ORDER BY question_index ASC')
    .all(Number(sessionRow.id)) as Array<Record<string, unknown>>;

  return {
    id: Number(sessionRow.id),
    user_id: Number(sessionRow.user_id),
    target_role: String(sessionRow.target_role ?? ''),
    company: String(sessionRow.company ?? ''),
    experience_level: String(sessionRow.experience_level ?? ''),
    interview_type: String(sessionRow.interview_type ?? ''),
    difficulty: String(sessionRow.difficulty ?? ''),
    status: (sessionRow.status as 'active' | 'completed') || 'active',
    average_score: sessionRow.average_score !== null && sessionRow.average_score !== undefined ? Number(sessionRow.average_score) : null,
    provider: String(sessionRow.provider ?? 'Gemini'),
    created_at: String(sessionRow.created_at ?? ''),
    questions: questions.map((q) => ({
      id: Number(q.id),
      session_id: Number(q.session_id),
      question_index: Number(q.question_index),
      question_text: String(q.question_text ?? ''),
      category: String(q.category ?? ''),
      user_answer: String(q.user_answer ?? ''),
      relevance_score: q.relevance_score !== null ? Number(q.relevance_score) : null,
      technical_accuracy_score: q.technical_accuracy_score !== null ? Number(q.technical_accuracy_score) : null,
      communication_score: q.communication_score !== null ? Number(q.communication_score) : null,
      completeness_score: q.completeness_score !== null ? Number(q.completeness_score) : null,
      overall_score: q.overall_score !== null ? Number(q.overall_score) : null,
      feedback_summary: String(q.feedback_summary ?? ''),
      improvement_areas: safeJsonParse<string[]>(String(q.improvement_areas_json ?? '[]'), []),
      sample_answer: String(q.sample_answer ?? ''),
      answered_at: q.answered_at ? String(q.answered_at) : null,
    })),
  };
}

function formatRoadmap(row: Record<string, unknown>) {
  const tasks = db
    .prepare('SELECT * FROM roadmap_tasks WHERE roadmap_id = ? ORDER BY phase_index ASC, sort_order ASC, id ASC')
    .all(Number(row.id)) as Array<Record<string, unknown>>;

  return {
    id: Number(row.id),
    user_id: Number(row.user_id),
    title: String(row.title ?? ''),
    target_role: String(row.target_role ?? ''),
    education: String(row.education ?? ''),
    experience: String(row.experience ?? ''),
    weekly_hours: Number(row.weekly_hours ?? 10),
    current_skills: safeJsonParse<string[]>(String(row.current_skills_json ?? '[]'), []),
    interests: safeJsonParse<string[]>(String(row.interests_json ?? '[]'), []),
    skill_assessment: String(row.skill_assessment ?? ''),
    required_skills: safeJsonParse<string[]>(String(row.required_skills_json ?? '[]'), []),
    phases: safeJsonParse(String(row.phases_json ?? '[]'), []),
    tasks: tasks.map((t) => ({
      id: Number(t.id),
      roadmap_id: Number(t.roadmap_id),
      phase_index: Number(t.phase_index),
      phase_title: String(t.phase_title ?? ''),
      task_type: String(t.task_type ?? 'skill'),
      title: String(t.title ?? ''),
      description: String(t.description ?? ''),
      estimated_hours: Number(t.estimated_hours ?? 2),
      completed: Boolean(t.completed),
      sort_order: Number(t.sort_order ?? 0),
    })),
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? ''),
  };
}

// ============================================================================
// DASHBOARD & NOTIFICATIONS
// ============================================================================

router.get('/dashboard', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;

  const jobsDiscoveredRow = db
    .prepare('SELECT COALESCE(SUM(results_count), 0) AS total FROM job_search_logs WHERE user_id = ?')
    .get(userId) as { total: number };
  const savedJobsCount = (
    db.prepare('SELECT COUNT(*) AS c FROM saved_jobs WHERE user_id = ?').get(userId) as { c: number }
  ).c;
  const applicationsCount = (
    db.prepare('SELECT COUNT(*) AS c FROM applications WHERE user_id = ?').get(userId) as { c: number }
  ).c;
  const interviewsCount = (
    db
      .prepare(
        `SELECT COUNT(*) AS c FROM applications WHERE user_id = ? AND status = 'Interview'`
      )
      .get(userId) as { c: number }
  ).c;
  const practiceSessionsCount = (
    db.prepare('SELECT COUNT(*) AS c FROM interview_sessions WHERE user_id = ?').get(userId) as { c: number }
  ).c;

  const latestAnalysisRow = db
    .prepare('SELECT * FROM resume_analysis WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
    .get(userId) as Record<string, unknown> | undefined;

  const roadmapStats = db
    .prepare(
      `SELECT COUNT(rt.id) AS total, SUM(CASE WHEN rt.completed = 1 THEN 1 ELSE 0 END) AS done
       FROM roadmap_tasks rt
       JOIN career_roadmaps cr ON cr.id = rt.roadmap_id
       WHERE cr.user_id = ?`
    )
    .get(userId) as { total: number; done: number | null };

  const statusRows = db
    .prepare('SELECT status, COUNT(*) AS count FROM applications WHERE user_id = ? GROUP BY status')
    .all(userId) as Array<{ status: string; count: number }>;

  const statusMap = new Map(statusRows.map((r) => [r.status, r.count]));
  const status_distribution = APPLICATION_STATUSES.map((st) => ({
    status: st,
    count: statusMap.get(st) ?? 0,
  })).filter((item) => item.count > 0);

  // Weekly activity over last 7 days from actual DB records
  const weekly_activity: Array<{ label: string; applications: number; interviews: number; searches: number }> = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const dayIso = d.toISOString().slice(0, 10);
    const label = d.toLocaleDateString('en-US', { weekday: 'short' });
    const appsDay = (
      db
        .prepare("SELECT COUNT(*) AS c FROM applications WHERE user_id = ? AND substr(created_at, 1, 10) = ?")
        .get(userId, dayIso) as { c: number }
    ).c;
    const intDay = (
      db
        .prepare("SELECT COUNT(*) AS c FROM interview_sessions WHERE user_id = ? AND substr(created_at, 1, 10) = ?")
        .get(userId, dayIso) as { c: number }
    ).c;
    const searchDay = (
      db
        .prepare("SELECT COUNT(*) AS c FROM job_search_logs WHERE user_id = ? AND substr(created_at, 1, 10) = ?")
        .get(userId, dayIso) as { c: number }
    ).c;
    weekly_activity.push({ label, applications: appsDay, interviews: intDay, searches: searchDay });
  }

  // Application trend over last 14 days (cumulative real applications)
  const trendRows = db
    .prepare(
      `SELECT substr(COALESCE(NULLIF(application_date, ''), created_at), 1, 10) AS day, COUNT(*) AS c
       FROM applications
       WHERE user_id = ?
       GROUP BY day
       ORDER BY day ASC
       LIMIT 14`
    )
    .all(userId) as Array<{ day: string; c: number }>;

  let running = 0;
  const application_trends = trendRows.map((r) => {
    running += r.c;
    return { date: r.day, total: running };
  });

  const recent_saved_jobs = (
    db.prepare('SELECT * FROM saved_jobs WHERE user_id = ? ORDER BY created_at DESC LIMIT 4').all(userId) as Array<
      Record<string, unknown>
    >
  ).map(formatSavedJobRow);

  const recent_applications = db
    .prepare('SELECT * FROM applications WHERE user_id = ? ORDER BY updated_at DESC LIMIT 5')
    .all(userId);

  const todayIso = new Date().toISOString().slice(0, 10);
  const upcoming_interviews = db
    .prepare(
      `SELECT * FROM applications
       WHERE user_id = ? AND interview_date != '' AND interview_date >= ?
       ORDER BY interview_date ASC LIMIT 5`
    )
    .all(userId, todayIso);

  // Real data-driven career insights (zero fabricated claims)
  const profileRow = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
  const profileSkills = safeJsonParse<string[]>(String(profileRow?.skills_json ?? '[]'), []);
  const targetRole = String(profileRow?.target_role ?? '');

  const skillGapSet = new Set<string>();
  const latestAnalysis = latestAnalysisRow ? formatAnalysisRow(latestAnalysisRow) : null;
  if (latestAnalysis) {
    for (const kw of latestAnalysis.missing_keywords.slice(0, 5)) skillGapSet.add(kw);
    if (latestAnalysis.jd_comparison && Array.isArray(latestAnalysis.jd_comparison.missing_skills)) {
      for (const ms of (latestAnalysis.jd_comparison.missing_skills as string[]).slice(0, 5)) {
        skillGapSet.add(ms);
      }
    }
  }
  const latestRoadmapRow = db
    .prepare('SELECT required_skills_json FROM career_roadmaps WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
    .get(userId) as { required_skills_json: string } | undefined;
  if (latestRoadmapRow) {
    const reqSkills = safeJsonParse<string[]>(latestRoadmapRow.required_skills_json, []);
    const lowerProfile = new Set(profileSkills.map((s) => s.toLowerCase()));
    for (const rs of reqSkills) {
      if (!lowerProfile.has(rs.toLowerCase())) skillGapSet.add(rs);
    }
  }

  const recommended_actions: Array<{ title: string; detail: string; page: string }> = [];
  if (!targetRole || profileSkills.length < 3) {
    recommended_actions.push({
      title: 'Complete your Career Profile',
      detail: 'Add your target role and core skills to enable explainable job matching and tailored AI context.',
      page: 'profile',
    });
  }
  if (!latestAnalysis) {
    recommended_actions.push({
      title: 'Run your first Resume Analysis',
      detail: 'Upload a PDF or DOCX resume to measure ATS readiness and surface missing role keywords.',
      page: 'resume-analyzer',
    });
  } else if (latestAnalysis.overall_score < 80) {
    recommended_actions.push({
      title: `Strengthen resume (Latest score: ${latestAnalysis.overall_score}/100)`,
      detail: latestAnalysis.improvement_suggestions[0] || 'Refine bullet impact and missing keywords in Resume Builder.',
      page: 'resume-builder',
    });
  }
  if (savedJobsCount > 0 && applicationsCount === 0) {
    recommended_actions.push({
      title: `Convert ${savedJobsCount} saved job${savedJobsCount > 1 ? 's' : ''} into applications`,
      detail: 'Review your saved listings and move top matches into your application pipeline.',
      page: 'job-management',
    });
  } else if (applicationsCount === 0) {
    recommended_actions.push({
      title: 'Discover live opportunities',
      detail: 'Search live roles filtered by work mode, employment type, and skills.',
      page: 'jobs',
    });
  }
  if (practiceSessionsCount === 0) {
    recommended_actions.push({
      title: 'Start an AI Mock Interview',
      detail: 'Practice technical, HR, or behavioral questions with structured rubric feedback.',
      page: 'interview-prep',
    });
  }
  if (roadmapStats.total === 0) {
    recommended_actions.push({
      title: 'Generate a Personalized Career Roadmap',
      detail: 'Build a phased learning plan aligned to your weekly study availability.',
      page: 'career-roadmap',
    });
  }

  res.json({
    metrics: {
      jobs_discovered: jobsDiscoveredRow.total,
      saved_jobs: savedJobsCount,
      applications: applicationsCount,
      interviews: interviewsCount + practiceSessionsCount,
      latest_resume_score: latestAnalysis ? latestAnalysis.overall_score : null,
      roadmap_completion:
        roadmapStats.total > 0 ? Math.round(((roadmapStats.done ?? 0) / roadmapStats.total) * 100) : null,
    },
    status_distribution,
    weekly_activity,
    application_trends,
    recent_saved_jobs,
    recent_applications,
    upcoming_interviews,
    recent_analysis: latestAnalysis,
    insights: {
      skill_gaps: Array.from(skillGapSet).slice(0, 8),
      recommended_actions: recommended_actions.slice(0, 4),
      source_note:
        skillGapSet.size > 0
          ? 'Derived from your saved Resume Analysis reports and Career Roadmaps.'
          : 'Analyze a resume or generate a Career Roadmap to identify personalized skill gaps.',
    },
  });
});

router.get('/notifications', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const settings = db
    .prepare('SELECT notify_interviews, notify_followups FROM user_settings WHERE user_id = ?')
    .get(userId) as { notify_interviews: number; notify_followups: number } | undefined;

  const notifications: Array<{
    id: string;
    type: 'interview' | 'followup' | 'roadmap' | 'saved';
    title: string;
    subtitle: string;
    date: string;
    page: string;
  }> = [];

  const todayIso = new Date().toISOString().slice(0, 10);
  const nextWeekIso = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);

  if (!settings || settings.notify_interviews) {
    const interviews = db
      .prepare(
        `SELECT id, company, role_title, interview_date FROM applications
         WHERE user_id = ? AND interview_date != '' AND interview_date >= ? AND interview_date <= ?
         ORDER BY interview_date ASC LIMIT 5`
      )
      .all(userId, todayIso, nextWeekIso) as Array<{
      id: number;
      company: string;
      role_title: string;
      interview_date: string;
    }>;

    for (const row of interviews) {
      notifications.push({
        id: `int_${row.id}`,
        type: 'interview',
        title: `Upcoming interview: ${row.company}`,
        subtitle: `${row.role_title} scheduled on ${row.interview_date}`,
        date: row.interview_date,
        page: 'job-management',
      });
    }
  }

  if (!settings || settings.notify_followups) {
    const followups = db
      .prepare(
        `SELECT id, company, role_title, follow_up_date FROM applications
         WHERE user_id = ? AND follow_up_date != '' AND follow_up_date <= ?
         AND status NOT IN ('Rejected', 'Withdrawn', 'Offer')
         ORDER BY follow_up_date ASC LIMIT 5`
      )
      .all(userId, nextWeekIso) as Array<{
      id: number;
      company: string;
      role_title: string;
      follow_up_date: string;
    }>;

    for (const row of followups) {
      notifications.push({
        id: `fup_${row.id}`,
        type: 'followup',
        title: `Follow-up due: ${row.company}`,
        subtitle: `${row.role_title} · Target date ${row.follow_up_date}`,
        date: row.follow_up_date,
        page: 'job-management',
      });
    }
  }

  const pendingTask = db
    .prepare(
      `SELECT rt.id, rt.title, cr.target_role
       FROM roadmap_tasks rt
       JOIN career_roadmaps cr ON cr.id = rt.roadmap_id
       WHERE cr.user_id = ? AND rt.completed = 0
       ORDER BY rt.phase_index ASC, rt.sort_order ASC LIMIT 1`
    )
    .get(userId) as { id: number; title: string; target_role: string } | undefined;

  if (pendingTask) {
    notifications.push({
      id: `rm_${pendingTask.id}`,
      type: 'roadmap',
      title: `Next roadmap milestone (${pendingTask.target_role})`,
      subtitle: pendingTask.title,
      date: todayIso,
      page: 'career-roadmap',
    });
  }

  res.json({ notifications });
});

// ============================================================================
// SMART JOB SEARCH & SAVED JOBS
// ============================================================================

router.get('/jobs/search', requireAuth, jobSearchLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const query = cleanString(req.query.q, 160);
  const location = cleanString(req.query.location, 100);
  const workMode = cleanString(req.query.workMode, 30) || 'All';
  const employmentType = cleanString(req.query.employmentType, 30) || 'All';
  const experienceLevel = cleanString(req.query.experienceLevel, 30) || 'All';
  const skill = cleanString(req.query.skill, 60);
  const minSalary = req.query.minSalary ? clampInt(req.query.minSalary, 0, 1000000, 0) : null;
  const postedWithinDays = req.query.postedWithinDays
    ? clampInt(req.query.postedWithinDays, 1, 90, 0)
    : null;

  try {
    const profileRow = db
      .prepare('SELECT target_role, skills_json FROM user_profiles WHERE user_id = ?')
      .get(userId) as { target_role: string; skills_json: string } | undefined;
    const latestResume = db
      .prepare('SELECT raw_text FROM resumes WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(userId) as { raw_text: string } | undefined;

    const result = await searchJobs(
      {
        query,
        location,
        workMode,
        employmentType,
        minSalary: minSalary || null,
        experienceLevel,
        skill,
        postedWithinDays: postedWithinDays || null,
      },
      {
        skills: safeJsonParse<string[]>(profileRow?.skills_json ?? '[]', []),
        resumeText: latestResume?.raw_text ?? '',
        targetRole: profileRow?.target_role ?? '',
      }
    );

    const savedRows = db
      .prepare('SELECT external_id FROM saved_jobs WHERE user_id = ?')
      .all(userId) as Array<{ external_id: string }>;
    const appliedRows = db
      .prepare('SELECT external_id FROM applications WHERE user_id = ? AND external_id IS NOT NULL')
      .all(userId) as Array<{ external_id: string }>;

    const savedSet = new Set(savedRows.map((r) => r.external_id));
    const appliedSet = new Set(appliedRows.map((r) => r.external_id));

    const annotatedJobs = result.jobs.map((j) => ({
      ...j,
      is_saved: savedSet.has(j.external_id),
      is_applied: appliedSet.has(j.external_id),
    }));

    if (annotatedJobs.length > 0) {
      db.prepare(
        'INSERT INTO job_search_logs (user_id, query, results_count, source) VALUES (?, ?, ?, ?)'
      ).run(userId, query || 'all', annotatedJobs.length, result.providers_used.join(', '));
    }

    res.json({
      jobs: annotatedJobs,
      providers_used: result.providers_used,
      configured_providers: result.configured_providers,
      notice: result.notice,
    });
  } catch (err: unknown) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to reach live job APIs.',
    });
  }
});

router.get('/jobs/saved', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM saved_jobs WHERE user_id = ? ORDER BY created_at DESC')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ jobs: rows.map(formatSavedJobRow) });
});

router.post('/jobs/saved', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const external_id = cleanString(req.body?.external_id, 200);
  const title = cleanString(req.body?.title, 200);
  const company = cleanString(req.body?.company, 160);

  if (!external_id || !title || !company) {
    res.status(400).json({ error: 'Job external_id, title, and company are required.' });
    return;
  }

  db.prepare(
    `INSERT INTO saved_jobs
      (user_id, external_id, title, company, location, salary_text, work_mode, employment_type, skills_json, posted_date, apply_url, description, source)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(user_id, external_id) DO UPDATE SET
       title = excluded.title, company = excluded.company, location = excluded.location`
  ).run(
    userId,
    external_id,
    title,
    company,
    cleanString(req.body?.location, 160),
    req.body?.salary_text ? cleanString(req.body.salary_text, 100) : null,
    cleanString(req.body?.work_mode, 40),
    cleanString(req.body?.employment_type, 40),
    JSON.stringify(cleanStringArray(req.body?.skills, 15, 50)),
    cleanString(req.body?.posted_date, 40),
    sanitizeHttpUrl(req.body?.apply_url),
    cleanString(req.body?.description, 3000),
    cleanString(req.body?.source, 80)
  );

  const row = db
    .prepare('SELECT * FROM saved_jobs WHERE user_id = ? AND external_id = ?')
    .get(userId, external_id) as Record<string, unknown>;
  res.status(201).json({ job: formatSavedJobRow(row) });
});

router.delete('/jobs/saved/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const idParam = String(req.params.id);
  const numericId = Number(idParam);
  if (Number.isInteger(numericId) && numericId > 0) {
    db.prepare('DELETE FROM saved_jobs WHERE user_id = ? AND id = ?').run(req.user!.id, numericId);
  } else {
    db.prepare('DELETE FROM saved_jobs WHERE user_id = ? AND external_id = ?').run(req.user!.id, idParam);
  }
  res.json({ ok: true });
});

// ============================================================================
// JOB MANAGEMENT (APPLICATIONS TRACKER)
// ============================================================================

router.get('/applications', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM applications WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id);
  res.json({ applications: rows });
});

router.post('/applications', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const company = cleanString(req.body?.company, 160);
  const role_title = cleanString(req.body?.role_title, 200);
  if (!company || !role_title) {
    res.status(400).json({ error: 'Company and role title are required.' });
    return;
  }

  const rawStatus = cleanString(req.body?.status, 30) as ApplicationStatus;
  const status: ApplicationStatus = APPLICATION_STATUSES.includes(rawStatus) ? rawStatus : 'Applied';
  const application_date =
    cleanString(req.body?.application_date, 20) ||
    (status !== 'Saved' ? new Date().toISOString().slice(0, 10) : '');

  const info = db
    .prepare(
      `INSERT INTO applications
        (user_id, external_id, company, role_title, location, salary, work_mode, status,
         application_date, interview_date, follow_up_date, apply_url, contact_name, contact_email, job_description, notes)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    )
    .run(
      userId,
      req.body?.external_id ? cleanString(req.body.external_id, 200) : null,
      company,
      role_title,
      cleanString(req.body?.location, 140),
      cleanString(req.body?.salary, 100),
      cleanString(req.body?.work_mode, 40),
      status,
      application_date,
      cleanString(req.body?.interview_date, 20),
      cleanString(req.body?.follow_up_date, 20),
      sanitizeHttpUrl(req.body?.apply_url),
      cleanString(req.body?.contact_name, 120),
      cleanString(req.body?.contact_email, 160),
      cleanString(req.body?.job_description, 8000),
      cleanString(req.body?.notes, 4000)
    );

  const created = db
    .prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?')
    .get(Number(info.lastInsertRowid), userId);
  res.status(201).json({ application: created });
});

router.put('/applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const existing = db
    .prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?')
    .get(id, userId) as Record<string, unknown> | undefined;

  if (!existing) {
    res.status(404).json({ error: 'Application not found.' });
    return;
  }

  const rawStatus = cleanString(req.body?.status, 30) as ApplicationStatus;
  const status = APPLICATION_STATUSES.includes(rawStatus)
    ? rawStatus
    : (String(existing.status) as ApplicationStatus);

  db.prepare(
    `UPDATE applications
     SET company = ?, role_title = ?, location = ?, salary = ?, work_mode = ?, status = ?,
         application_date = ?, interview_date = ?, follow_up_date = ?, apply_url = ?,
         contact_name = ?, contact_email = ?, job_description = ?, notes = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(
    cleanString(req.body?.company, 160) || String(existing.company),
    cleanString(req.body?.role_title, 200) || String(existing.role_title),
    req.body?.location !== undefined ? cleanString(req.body.location, 140) : String(existing.location),
    req.body?.salary !== undefined ? cleanString(req.body.salary, 100) : String(existing.salary),
    req.body?.work_mode !== undefined ? cleanString(req.body.work_mode, 40) : String(existing.work_mode),
    status,
    req.body?.application_date !== undefined ? cleanString(req.body.application_date, 20) : String(existing.application_date),
    req.body?.interview_date !== undefined ? cleanString(req.body.interview_date, 20) : String(existing.interview_date),
    req.body?.follow_up_date !== undefined ? cleanString(req.body.follow_up_date, 20) : String(existing.follow_up_date),
    req.body?.apply_url !== undefined ? sanitizeHttpUrl(req.body.apply_url) : String(existing.apply_url),
    req.body?.contact_name !== undefined ? cleanString(req.body.contact_name, 120) : String(existing.contact_name),
    req.body?.contact_email !== undefined ? cleanString(req.body.contact_email, 160) : String(existing.contact_email),
    req.body?.job_description !== undefined ? cleanString(req.body.job_description, 8000) : String(existing.job_description),
    req.body?.notes !== undefined ? cleanString(req.body.notes, 4000) : String(existing.notes),
    id,
    userId
  );

  const updated = db.prepare('SELECT * FROM applications WHERE id = ? AND user_id = ?').get(id, userId);
  res.json({ application: updated });
});

router.delete('/applications/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM applications WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

// ============================================================================
// RESUMES & RESUME BUILDER + ANALYZER
// ============================================================================

router.get('/resumes', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM resumes WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ resumes: rows.map(formatResumeRow) });
});

router.post('/resumes', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const title = cleanString(req.body?.title, 140) || 'My Resume';
  const template_id = ['modern', 'classic', 'compact'].includes(req.body?.template_id)
    ? req.body.template_id
    : 'modern';
  const structured_data = req.body?.structured_data ?? null;
  const raw_text = cleanString(req.body?.raw_text, 30000);

  const info = db
    .prepare(
      `INSERT INTO resumes (user_id, title, source_type, template_id, raw_text, structured_json)
       VALUES (?, ?, 'builder', ?, ?, ?)`
    )
    .run(userId, title, template_id, raw_text, structured_data ? JSON.stringify(structured_data) : null);

  const row = db
    .prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?')
    .get(Number(info.lastInsertRowid), userId) as Record<string, unknown>;
  res.status(201).json({ resume: formatResumeRow(row) });
});

router.put('/resumes/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(id, userId);
  if (!existing) {
    res.status(404).json({ error: 'Resume version not found.' });
    return;
  }

  const title = cleanString(req.body?.title, 140) || 'Untitled Resume';
  const template_id = ['modern', 'classic', 'compact'].includes(req.body?.template_id)
    ? req.body.template_id
    : 'modern';
  const raw_text = cleanString(req.body?.raw_text, 30000);
  const structured_json = req.body?.structured_data ? JSON.stringify(req.body.structured_data) : null;

  db.prepare(
    `UPDATE resumes
     SET title = ?, template_id = ?, raw_text = ?, structured_json = ?, updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`
  ).run(title, template_id, raw_text, structured_json, id, userId);

  const row = db.prepare('SELECT * FROM resumes WHERE id = ? AND user_id = ?').get(id, userId) as Record<string, unknown>;
  res.json({ resume: formatResumeRow(row) });
});

router.delete('/resumes/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM resumes WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

router.post('/resumes/builder/assist', requireAuth, resumeBuilderAssistLimiter, async (req: AuthenticatedRequest, res) => {
  const action = cleanString(req.body?.action, 40) as
    | 'summary'
    | 'project_description'
    | 'improve_bullet'
    | 'action_verbs';
  const context = cleanString(req.body?.context, 5000);
  const targetRole = cleanString(req.body?.target_role, 120);

  if (!['summary', 'project_description', 'improve_bullet', 'action_verbs'].includes(action)) {
    res.status(400).json({ error: 'Invalid AI assist action.' });
    return;
  }
  if (context.length < 10) {
    res.status(400).json({ error: 'Please provide a brief draft or background details first.' });
    return;
  }

  try {
    const result = await assistResumeBuilderWithAI({ action, context, targetRole });
    res.json({ ...result, is_ai_generated: true });
  } catch (err: unknown) {
    res.status(502).json({ error: err instanceof Error ? err.message : 'AI assist failed.' });
  }
});

router.post('/resumes/analyze', requireAuth, resumeAnalysisLimiter, upload.single('file'), async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const targetRole = cleanString(req.body?.target_role, 120);
  const jobDescription = cleanString(req.body?.job_description, 10000);
  let resumeText = cleanString(req.body?.resume_text, 30000);
  let resumeTitle = cleanString(req.body?.resume_title, 140) || 'Uploaded Resume';
  let resumeId: number | null = req.body?.resume_id ? Number(req.body.resume_id) : null;

  try {
    if (req.file) {
      const extracted = await extractResumeFileText(req.file);
      resumeText = extracted.text;
      resumeTitle = req.file.originalname.slice(0, 140);
      const safeFileName = req.file.originalname.slice(0, 200);
      // Avoid creating duplicate uploaded resume records when a user retries the same file
      const recentDuplicate = db
        .prepare(
          `SELECT id FROM resumes
           WHERE user_id = ? AND source_type = 'uploaded' AND file_name = ? AND raw_text = ?
           ORDER BY id DESC LIMIT 1`
        )
        .get(userId, safeFileName, resumeText) as { id: number } | undefined;

      if (recentDuplicate) {
        resumeId = recentDuplicate.id;
      } else {
        const info = db
          .prepare(
            `INSERT INTO resumes (user_id, title, source_type, file_name, raw_text)
             VALUES (?, ?, 'uploaded', ?, ?)`
          )
          .run(userId, resumeTitle, safeFileName, resumeText);
        resumeId = Number(info.lastInsertRowid);
      }
    } else if (resumeId) {
      const existing = db
        .prepare('SELECT id, title, raw_text FROM resumes WHERE id = ? AND user_id = ?')
        .get(resumeId, userId) as { id: number; title: string; raw_text: string } | undefined;
      if (!existing) {
        res.status(404).json({ error: 'Selected resume not found.' });
        return;
      }
      resumeText = existing.raw_text;
      resumeTitle = existing.title;
    }

    if (resumeText.length < 40) {
      res.status(400).json({
        error: 'Please upload a PDF/DOCX file, select a saved resume, or paste at least 40 characters of resume text.',
      });
      return;
    }

    const aiResult = await withPromiseTimeout(
      analyzeResumeWithAI({
        resumeText,
        jobDescription,
        targetRole,
      }),
      55000,
      'ATS resume analysis'
    );

    const overallScore = clampInt(aiResult.overall_score, 0, 100, 70);
    const atsScore = clampInt(aiResult.ats_score, 0, 100, 70);
    const roleMatchScore =
      aiResult.role_match_score !== null && aiResult.role_match_score !== undefined
        ? clampInt(aiResult.role_match_score, 0, 100, 70)
        : null;

    const info = db
      .prepare(
        `INSERT INTO resume_analysis
          (user_id, resume_id, resume_title, target_role, job_description, overall_score, ats_score, role_match_score, analysis_json)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
      )
      .run(
        userId,
        resumeId,
        resumeTitle,
        targetRole,
        jobDescription,
        overallScore,
        atsScore,
        roleMatchScore,
        JSON.stringify(aiResult)
      );

    const row = db
      .prepare('SELECT * FROM resume_analysis WHERE id = ? AND user_id = ?')
      .get(Number(info.lastInsertRowid), userId) as Record<string, unknown>;

    if (!res.headersSent) {
      res.status(201).json({ analysis: formatAnalysisRow(row), extracted_text: resumeText });
    }
  } catch (err: unknown) {
    if (res.headersSent) return;
    if (err instanceof FileValidationError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    if (err instanceof AiServiceError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    const rawMsg = err instanceof Error ? err.message : 'Resume analysis failed.';
    if (rawMsg.toLowerCase().includes('timed out')) {
      res.status(504).json({
        error: 'Resume analysis timed out due to high AI demand. Please click Retry to try again.',
      });
      return;
    }
    const isClientValidation =
      rawMsg.includes('Unsupported') ||
      rawMsg.includes('Invalid') ||
      rawMsg.includes('exceeds') ||
      rawMsg.includes('extract');
    res.status(isClientValidation ? 400 : 502).json({ error: rawMsg });
  }
});

router.get('/resumes/analyses', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM resume_analysis WHERE user_id = ? ORDER BY created_at DESC LIMIT 30')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ analyses: rows.map(formatAnalysisRow) });
});

router.delete('/resumes/analyses/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM resume_analysis WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

// ============================================================================
// COMPANY RESEARCH
// ============================================================================

router.get('/companies', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM companies WHERE user_id = ? ORDER BY fetched_at DESC LIMIT 20')
    .all(req.user!.id) as Array<Record<string, unknown>>;

  const companies = rows.map((row) => {
    const parsed = safeJsonParse<Record<string, unknown>>(String(row.research_json ?? '{}'), {});
    const normalized = normalizeCompanyResearchPayload(
      { ...parsed, fetched_at: String(row.fetched_at ?? parsed.fetched_at ?? '') },
      String(row.company_name ?? 'Unknown Company')
    );
    return {
      id: Number(row.id),
      user_id: Number(row.user_id),
      ...normalized,
    };
  });
  res.json({ companies });
});

router.post('/companies/research', requireAuth, companyResearchLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const companyName = cleanString(req.body?.company_name, 120);

  try {
    const data = await researchCompany(companyName);
    const info = db
      .prepare('INSERT INTO companies (user_id, company_name, research_json, fetched_at) VALUES (?, ?, ?, ?)')
      .run(userId, data.company_name, JSON.stringify(data), data.fetched_at);

    res.status(201).json({
      company: {
        id: Number(info.lastInsertRowid),
        user_id: userId,
        ...data,
      },
    });
  } catch (err: unknown) {
    if (err instanceof CompanyResearchError) {
      res.status(err.statusCode).json({ error: err.message });
      return;
    }
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to research company right now.',
    });
  }
});

router.delete('/companies/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM companies WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

// ============================================================================
// INTERVIEW PREPARATION
// ============================================================================

router.get('/interviews', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM interview_sessions WHERE user_id = ? ORDER BY created_at DESC LIMIT 25')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ sessions: rows.map(formatInterviewSession) });
});

router.post('/interviews/sessions', requireAuth, interviewAiLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const targetRole = cleanString(req.body?.target_role, 120);
  const company = cleanString(req.body?.company, 120);
  const experienceLevel = cleanString(req.body?.experience_level, 40) || 'Mid-Level';
  const interviewType = cleanString(req.body?.interview_type, 40) || 'Technical';
  const difficulty = cleanString(req.body?.difficulty, 20) || 'Medium';

  if (targetRole.length < 2) {
    res.status(400).json({ error: 'Please specify a target role for the interview session.' });
    return;
  }

  try {
    const firstQuestion = await generateInterviewQuestionWithAI({
      targetRole,
      company,
      experienceLevel,
      interviewType,
      difficulty,
      previousQuestions: [],
    });

    const sessionInfo = db
      .prepare(
        `INSERT INTO interview_sessions
          (user_id, target_role, company, experience_level, interview_type, difficulty, provider)
         VALUES (?, ?, ?, ?, ?, ?, ?)`
      )
      .run(userId, targetRole, company, experienceLevel, interviewType, difficulty, firstQuestion.provider);

    const sessionId = Number(sessionInfo.lastInsertRowid);
    db.prepare(
      `INSERT INTO interview_questions (session_id, question_index, question_text, category)
       VALUES (?, 1, ?, ?)`
    ).run(sessionId, firstQuestion.question_text, firstQuestion.category || interviewType);

    const sessionRow = db
      .prepare('SELECT * FROM interview_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, userId) as Record<string, unknown>;

    res.status(201).json({ session: formatInterviewSession(sessionRow) });
  } catch (err: unknown) {
    const status = err instanceof AiServiceError ? err.statusCode : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Unable to start interview session.',
    });
  }
});

router.post('/interviews/sessions/:id/next', requireAuth, interviewAiLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const sessionId = Number(req.params.id);
  const sessionRow = db
    .prepare('SELECT * FROM interview_sessions WHERE id = ? AND user_id = ?')
    .get(sessionId, userId) as Record<string, unknown> | undefined;

  if (!sessionRow) {
    res.status(404).json({ error: 'Interview session not found.' });
    return;
  }

  const prev = db
    .prepare('SELECT question_text FROM interview_questions WHERE session_id = ? ORDER BY question_index ASC')
    .all(sessionId) as Array<{ question_text: string }>;

  try {
    const nextQ = await generateInterviewQuestionWithAI({
      targetRole: String(sessionRow.target_role),
      company: String(sessionRow.company),
      experienceLevel: String(sessionRow.experience_level),
      interviewType: String(sessionRow.interview_type),
      difficulty: String(sessionRow.difficulty),
      previousQuestions: prev.map((p) => p.question_text),
    });

    db.prepare(
      `INSERT INTO interview_questions (session_id, question_index, question_text, category)
       VALUES (?, ?, ?, ?)`
    ).run(sessionId, prev.length + 1, nextQ.question_text, nextQ.category || String(sessionRow.interview_type));

    const updatedRow = db
      .prepare('SELECT * FROM interview_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, userId) as Record<string, unknown>;
    res.json({ session: formatInterviewSession(updatedRow) });
  } catch (err: unknown) {
    const status = err instanceof AiServiceError ? err.statusCode : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Could not generate next question.',
    });
  }
});

router.post('/interviews/questions/:id/answer', requireAuth, interviewAiLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const questionId = Number(req.params.id);
  const userAnswer = cleanString(req.body?.answer, 8000);

  if (userAnswer.length < 10) {
    res.status(400).json({ error: 'Please write a more complete answer (at least 10 characters) for evaluation.' });
    return;
  }

  const row = db
    .prepare(
      `SELECT iq.*, isess.target_role, isess.company, isess.experience_level, isess.interview_type, isess.difficulty, isess.user_id
       FROM interview_questions iq
       JOIN interview_sessions isess ON isess.id = iq.session_id
       WHERE iq.id = ? AND isess.user_id = ?`
    )
    .get(questionId, userId) as Record<string, unknown> | undefined;

  if (!row) {
    res.status(404).json({ error: 'Interview question not found.' });
    return;
  }

  try {
    const evalResult = await evaluateInterviewAnswerWithAI({
      targetRole: String(row.target_role),
      company: String(row.company),
      experienceLevel: String(row.experience_level),
      interviewType: String(row.interview_type),
      difficulty: String(row.difficulty),
      questionText: String(row.question_text),
      userAnswer,
    });

    db.prepare(
      `UPDATE interview_questions
       SET user_answer = ?, relevance_score = ?, technical_accuracy_score = ?,
           communication_score = ?, completeness_score = ?, overall_score = ?,
           feedback_summary = ?, improvement_areas_json = ?, sample_answer = ?,
           answered_at = datetime('now')
       WHERE id = ?`
    ).run(
      userAnswer,
      clampInt(evalResult.relevance_score, 0, 100, 70),
      clampInt(evalResult.technical_accuracy_score, 0, 100, 70),
      clampInt(evalResult.communication_score, 0, 100, 70),
      clampInt(evalResult.completeness_score, 0, 100, 70),
      clampInt(evalResult.overall_score, 0, 100, 70),
      cleanString(evalResult.feedback_summary, 2000),
      JSON.stringify(cleanStringArray(evalResult.improvement_areas, 8, 300)),
      cleanString(evalResult.sample_answer, 3000),
      questionId
    );

    const sessionId = Number(row.session_id);
    const avgRow = db
      .prepare('SELECT ROUND(AVG(overall_score)) AS avg FROM interview_questions WHERE session_id = ? AND overall_score IS NOT NULL')
      .get(sessionId) as { avg: number | null };

    db.prepare('UPDATE interview_sessions SET average_score = ? WHERE id = ?').run(avgRow.avg, sessionId);

    const updatedSession = db
      .prepare('SELECT * FROM interview_sessions WHERE id = ? AND user_id = ?')
      .get(sessionId, userId) as Record<string, unknown>;

    res.json({ session: formatInterviewSession(updatedSession) });
  } catch (err: unknown) {
    const status = err instanceof AiServiceError ? err.statusCode : 502;
    res.status(status).json({
      error: err instanceof Error ? err.message : 'Unable to evaluate answer right now.',
    });
  }
});

router.delete('/interviews/sessions/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM interview_sessions WHERE id = ? AND user_id = ?').run(
    Number(req.params.id),
    req.user!.id
  );
  res.json({ ok: true });
});

// ============================================================================
// AI CAREER ROADMAP
// ============================================================================

router.get('/roadmaps', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM career_roadmaps WHERE user_id = ? ORDER BY updated_at DESC')
    .all(req.user!.id) as Array<Record<string, unknown>>;
  res.json({ roadmaps: rows.map(formatRoadmap) });
});

router.post('/roadmaps/generate', requireAuth, roadmapGenerateLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const targetRole = cleanString(req.body?.target_role, 120);
  const education = cleanString(req.body?.education, 240);
  const experience = cleanString(req.body?.experience, 240);
  const currentSkills = cleanStringArray(req.body?.current_skills, 40, 60);
  const interests = cleanStringArray(req.body?.interests, 20, 80);
  const weeklyHours = clampInt(req.body?.weekly_hours, 1, 60, 10);

  if (targetRole.length < 2) {
    res.status(400).json({ error: 'Please specify a target role to generate a career roadmap.' });
    return;
  }

  try {
    const generated = await generateCareerRoadmapWithAI({
      targetRole,
      education,
      experience,
      currentSkills,
      interests,
      weeklyHours,
    });

    const tx = db.transaction(() => {
      const info = db
        .prepare(
          `INSERT INTO career_roadmaps
            (user_id, title, target_role, education, experience, weekly_hours,
             current_skills_json, interests_json, skill_assessment, required_skills_json, phases_json)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
        )
        .run(
          userId,
          cleanString(generated.title, 180) || `${targetRole} Career Roadmap`,
          targetRole,
          education,
          experience,
          weeklyHours,
          JSON.stringify(currentSkills),
          JSON.stringify(interests),
          cleanString(generated.skill_assessment, 2000),
          JSON.stringify(cleanStringArray(generated.required_skills, 30, 80)),
          JSON.stringify(Array.isArray(generated.phases) ? generated.phases : [])
        );

      const roadmapId = Number(info.lastInsertRowid);
      const insertTask = db.prepare(
        `INSERT INTO roadmap_tasks
          (roadmap_id, phase_index, phase_title, task_type, title, description, estimated_hours, completed, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`
      );

      const allowedTypes = new Set(['skill', 'project', 'certification', 'practice', 'interview']);
      const tasks = Array.isArray(generated.tasks) ? generated.tasks : [];
      tasks.forEach((t: Record<string, unknown>, idx: number) => {
        const rawType = cleanString(t.task_type, 24).toLowerCase();
        const taskType = allowedTypes.has(rawType) ? rawType : 'skill';
        insertTask.run(
          roadmapId,
          clampInt(t.phase_index, 0, 10, 0),
          cleanString(t.phase_title, 120) || 'Phase 1',
          taskType,
          cleanString(t.title, 200) || `Milestone ${idx + 1}`,
          cleanString(t.description, 1000),
          clampInt(t.estimated_hours, 1, 200, 4),
          idx
        );
      });

      return roadmapId;
    });

    const roadmapId = tx();
    const row = db
      .prepare('SELECT * FROM career_roadmaps WHERE id = ? AND user_id = ?')
      .get(roadmapId, userId) as Record<string, unknown>;
    res.status(201).json({ roadmap: formatRoadmap(row) });
  } catch (err: unknown) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to generate career roadmap.',
    });
  }
});

router.put('/roadmaps/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const id = Number(req.params.id);
  const existing = db.prepare('SELECT id FROM career_roadmaps WHERE id = ? AND user_id = ?').get(id, userId);
  if (!existing) {
    res.status(404).json({ error: 'Roadmap not found.' });
    return;
  }

  db.prepare(
    `UPDATE career_roadmaps SET title = ?, weekly_hours = ?, updated_at = datetime('now') WHERE id = ? AND user_id = ?`
  ).run(cleanString(req.body?.title, 180) || 'Career Roadmap', clampInt(req.body?.weekly_hours, 1, 60, 10), id, userId);

  const row = db.prepare('SELECT * FROM career_roadmaps WHERE id = ? AND user_id = ?').get(id, userId) as Record<string, unknown>;
  res.json({ roadmap: formatRoadmap(row) });
});

router.delete('/roadmaps/:id', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM career_roadmaps WHERE id = ? AND user_id = ?').run(Number(req.params.id), req.user!.id);
  res.json({ ok: true });
});

router.post('/roadmaps/:id/tasks', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const roadmapId = Number(req.params.id);
  const owner = db.prepare('SELECT id FROM career_roadmaps WHERE id = ? AND user_id = ?').get(roadmapId, userId);
  if (!owner) {
    res.status(404).json({ error: 'Roadmap not found.' });
    return;
  }

  const title = cleanString(req.body?.title, 200);
  if (!title) {
    res.status(400).json({ error: 'Task title is required.' });
    return;
  }

  const allowedTypes = new Set(['skill', 'project', 'certification', 'practice', 'interview']);
  const rawType = cleanString(req.body?.task_type, 24).toLowerCase();
  const taskType = allowedTypes.has(rawType) ? rawType : 'practice';

  db.prepare(
    `INSERT INTO roadmap_tasks (roadmap_id, phase_index, phase_title, task_type, title, description, estimated_hours, completed, sort_order)
     VALUES (?, ?, ?, ?, ?, ?, ?, 0, 99)`
  ).run(
    roadmapId,
    clampInt(req.body?.phase_index, 0, 10, 0),
    cleanString(req.body?.phase_title, 120) || 'Custom Milestone',
    taskType,
    title,
    cleanString(req.body?.description, 1000),
    clampInt(req.body?.estimated_hours, 1, 200, 3)
  );
  db.prepare("UPDATE career_roadmaps SET updated_at = datetime('now') WHERE id = ?").run(roadmapId);

  const row = db.prepare('SELECT * FROM career_roadmaps WHERE id = ? AND user_id = ?').get(roadmapId, userId) as Record<string, unknown>;
  res.status(201).json({ roadmap: formatRoadmap(row) });
});

router.put('/roadmaps/tasks/:taskId', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const taskId = Number(req.params.taskId);
  const task = db
    .prepare(
      `SELECT rt.*, cr.user_id FROM roadmap_tasks rt
       JOIN career_roadmaps cr ON cr.id = rt.roadmap_id
       WHERE rt.id = ? AND cr.user_id = ?`
    )
    .get(taskId, userId) as Record<string, unknown> | undefined;

  if (!task) {
    res.status(404).json({ error: 'Roadmap task not found.' });
    return;
  }

  const completed = typeof req.body?.completed === 'boolean' ? (req.body.completed ? 1 : 0) : Number(task.completed);
  const title = req.body?.title !== undefined ? cleanString(req.body.title, 200) || String(task.title) : String(task.title);
  const description = req.body?.description !== undefined ? cleanString(req.body.description, 1000) : String(task.description);

  db.prepare('UPDATE roadmap_tasks SET completed = ?, title = ?, description = ? WHERE id = ?').run(
    completed,
    title,
    description,
    taskId
  );
  db.prepare("UPDATE career_roadmaps SET updated_at = datetime('now') WHERE id = ?").run(Number(task.roadmap_id));

  const roadmapRow = db
    .prepare('SELECT * FROM career_roadmaps WHERE id = ? AND user_id = ?')
    .get(Number(task.roadmap_id), userId) as Record<string, unknown>;
  res.json({ roadmap: formatRoadmap(roadmapRow) });
});

router.delete('/roadmaps/tasks/:taskId', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const taskId = Number(req.params.taskId);
  const task = db
    .prepare(
      `SELECT rt.roadmap_id FROM roadmap_tasks rt
       JOIN career_roadmaps cr ON cr.id = rt.roadmap_id
       WHERE rt.id = ? AND cr.user_id = ?`
    )
    .get(taskId, userId) as { roadmap_id: number } | undefined;

  if (!task) {
    res.status(404).json({ error: 'Roadmap task not found.' });
    return;
  }

  db.prepare('DELETE FROM roadmap_tasks WHERE id = ?').run(taskId);
  const roadmapRow = db
    .prepare('SELECT * FROM career_roadmaps WHERE id = ? AND user_id = ?')
    .get(task.roadmap_id, userId) as Record<string, unknown>;
  res.json({ roadmap: formatRoadmap(roadmapRow) });
});

// ============================================================================
// PERSISTENT AI CAREER ASSISTANT
// ============================================================================

router.get('/assistant/messages', requireAuth, (req: AuthenticatedRequest, res) => {
  const rows = db
    .prepare('SELECT * FROM conversations WHERE user_id = ? ORDER BY id ASC LIMIT 60')
    .all(req.user!.id) as Array<Record<string, unknown>>;

  res.json({
    messages: rows.map((r) => ({
      id: Number(r.id),
      user_id: Number(r.user_id),
      role: r.role as 'user' | 'assistant',
      content: String(r.content ?? ''),
      context_used: safeJsonParse<string[]>(String(r.context_used_json ?? '[]'), []),
      provider: String(r.provider ?? 'Gemini'),
      created_at: String(r.created_at ?? ''),
    })),
  });
});

router.post('/assistant/chat', requireAuth, assistantChatLimiter, async (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const message = cleanString(req.body?.message, 3000);
  if (!message) {
    res.status(400).json({ error: 'Please enter a message.' });
    return;
  }

  const settings = db
    .prepare('SELECT ai_use_profile, ai_use_resumes, ai_use_roadmaps, ai_use_applications FROM user_settings WHERE user_id = ?')
    .get(userId) as
    | {
        ai_use_profile: number;
        ai_use_resumes: number;
        ai_use_roadmaps: number;
        ai_use_applications: number;
      }
    | undefined;

  const contextParts: string[] = [];
  const contextUsed: string[] = [];

  if (!settings || settings.ai_use_profile) {
    const prof = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(userId) as Record<string, unknown> | undefined;
    if (prof) {
      const skills = safeJsonParse<string[]>(String(prof.skills_json ?? '[]'), []);
      contextParts.push(
        `Profile: Name=${req.user!.name}, Target Role=${prof.target_role || 'Not set'}, Education=${prof.education || 'Not set'}, Experience=${prof.experience_years || 'Not set'}, Skills=${skills.join(', ') || 'None'}, Preferred Location=${prof.preferred_location || 'Any'}, Work Mode=${prof.work_mode || 'Any'}.`
      );
      contextUsed.push('Profile');
    }
  }

  if (!settings || settings.ai_use_resumes) {
    const latestAnalysis = db
      .prepare('SELECT resume_title, overall_score, ats_score, analysis_json FROM resume_analysis WHERE user_id = ? ORDER BY created_at DESC LIMIT 1')
      .get(userId) as Record<string, unknown> | undefined;
    if (latestAnalysis) {
      const parsed = safeJsonParse<Record<string, unknown>>(String(latestAnalysis.analysis_json ?? '{}'), {});
      contextParts.push(
        `Latest Resume Analysis (${latestAnalysis.resume_title}): Overall=${latestAnalysis.overall_score}/100, ATS=${latestAnalysis.ats_score}/100, Missing Keywords=${(parsed.missing_keywords as string[] | undefined)?.slice(0, 8).join(', ') || 'None'}.`
      );
      contextUsed.push('Resume');
    }
  }

  if (!settings || settings.ai_use_roadmaps) {
    const rm = db
      .prepare('SELECT id, title, target_role, required_skills_json FROM career_roadmaps WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1')
      .get(userId) as { id: number; title: string; target_role: string; required_skills_json: string } | undefined;
    if (rm) {
      const pending = db
        .prepare('SELECT title FROM roadmap_tasks WHERE roadmap_id = ? AND completed = 0 LIMIT 5')
        .all(rm.id) as Array<{ title: string }>;
      contextParts.push(
        `Active Career Roadmap (${rm.title} for ${rm.target_role}): Upcoming tasks: ${pending.map((p) => p.title).join('; ') || 'All complete'}.`
      );
      contextUsed.push('Roadmap');
    }
  }

  if (!settings || settings.ai_use_applications) {
    const apps = db
      .prepare('SELECT company, role_title, status, interview_date FROM applications WHERE user_id = ? ORDER BY updated_at DESC LIMIT 6')
      .all(userId) as Array<{ company: string; role_title: string; status: string; interview_date: string }>;
    if (apps.length > 0) {
      contextParts.push(
        `Recent Applications: ${apps.map((a) => `${a.role_title} @ ${a.company} (${a.status}${a.interview_date ? `, interview ${a.interview_date}` : ''})`).join('; ')}.`
      );
      contextUsed.push('Applications');
    }
  }

  const historyRows = db
    .prepare('SELECT role, content FROM conversations WHERE user_id = ? ORDER BY id DESC LIMIT 10')
    .all(userId) as Array<{ role: 'user' | 'assistant'; content: string }>;
  const history = historyRows.reverse();

  try {
    const aiReply = await chatCareerAssistantWithAI({
      history,
      message,
      contextBlock: contextParts.join('\n'),
    });

    const userMsgInfo = db
      .prepare('INSERT INTO conversations (user_id, role, content, context_used_json, provider) VALUES (?, ?, ?, ?, ?)')
      .run(userId, 'user', message, JSON.stringify([]), 'User');

    const aiMsgInfo = db
      .prepare('INSERT INTO conversations (user_id, role, content, context_used_json, provider) VALUES (?, ?, ?, ?, ?)')
      .run(userId, 'assistant', aiReply.reply, JSON.stringify(contextUsed), aiReply.provider);

    const userRow = db.prepare('SELECT * FROM conversations WHERE id = ?').get(Number(userMsgInfo.lastInsertRowid)) as Record<string, unknown>;
    const aiRow = db.prepare('SELECT * FROM conversations WHERE id = ?').get(Number(aiMsgInfo.lastInsertRowid)) as Record<string, unknown>;

    res.json({
      userMessage: {
        id: Number(userRow.id),
        user_id: userId,
        role: 'user',
        content: String(userRow.content),
        context_used: [],
        provider: 'User',
        created_at: String(userRow.created_at),
      },
      assistantMessage: {
        id: Number(aiRow.id),
        user_id: userId,
        role: 'assistant',
        content: String(aiRow.content),
        context_used: contextUsed,
        provider: aiReply.provider,
        created_at: String(aiRow.created_at),
      },
    });
  } catch (err: unknown) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'AI Assistant could not respond right now.',
    });
  }
});

router.delete('/assistant/messages', requireAuth, (req: AuthenticatedRequest, res) => {
  db.prepare('DELETE FROM conversations WHERE user_id = ?').run(req.user!.id);
  res.json({ ok: true });
});

export default router;
