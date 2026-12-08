import { Router } from 'express';
import { db, safeJsonParse } from '../db';
import {
  AuthenticatedRequest,
  CSRF_COOKIE_NAME,
  clearSessionCookie,
  createCsrfTokenForSession,
  createSession,
  ensureUserDefaults,
  getActiveSessionFromCookie,
  hashPassword,
  issueCsrfCookie,
  requireAuth,
  revokeOtherUserSessions,
  revokeSession,
  setSessionCookie,
  verifyPassword,
} from '../auth';
import {
  loginAccountLimiter,
  loginIpLimiter,
  sensitiveAuthLimiter,
  signupLimiter,
} from '../middleware/rateLimiters';
import { cleanString, cleanStringArray } from '../utils/cache';
import { isGeminiConfigured, isGroqConfigured } from '../services/aiService';
import { getJobProviderConfig } from '../services/jobSearchService';

const router = Router();

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function mapProfileRow(user: { id: number; name: string; email: string }, row: Record<string, unknown>) {
  return {
    user_id: user.id,
    name: user.name,
    email: user.email,
    target_role: String(row?.target_role ?? ''),
    headline: String(row?.headline ?? ''),
    education: String(row?.education ?? ''),
    experience_years: String(row?.experience_years ?? ''),
    experience_summary: String(row?.experience_summary ?? ''),
    skills: safeJsonParse<string[]>(String(row?.skills_json ?? '[]'), []),
    career_interests: safeJsonParse<string[]>(String(row?.career_interests_json ?? '[]'), []),
    preferred_location: String(row?.preferred_location ?? ''),
    desired_salary: String(row?.desired_salary ?? ''),
    work_mode: (row?.work_mode as string) || 'Any',
    updated_at: String(row?.updated_at ?? ''),
  };
}

function mapSettingsRow(userId: number, row: Record<string, unknown>) {
  return {
    user_id: userId,
    theme: (row?.theme as string) || 'dark',
    font_size: (row?.font_size as string) || 'default',
    auto_save: Boolean(row?.auto_save ?? 1),
    notify_interviews: Boolean(row?.notify_interviews ?? 1),
    notify_followups: Boolean(row?.notify_followups ?? 1),
    notify_weekly_digest: Boolean(row?.notify_weekly_digest ?? 0),
    ai_use_profile: Boolean(row?.ai_use_profile ?? 1),
    ai_use_resumes: Boolean(row?.ai_use_resumes ?? 1),
    ai_use_roadmaps: Boolean(row?.ai_use_roadmaps ?? 1),
    ai_use_applications: Boolean(row?.ai_use_applications ?? 1),
    dashboard_show_charts: Boolean(row?.dashboard_show_charts ?? 1),
    dashboard_show_insights: Boolean(row?.dashboard_show_insights ?? 1),
    dashboard_show_activity: Boolean(row?.dashboard_show_activity ?? 1),
    updated_at: String(row?.updated_at ?? ''),
  };
}

router.get('/auth/csrf', (req, res) => {
  const activeSession = getActiveSessionFromCookie(req);
  if (activeSession) {
    const csrfToken = issueCsrfCookie(req, res, createCsrfTokenForSession(activeSession.tokenHash));
    res.json({ csrfToken });
    return;
  }

  const existing =
    typeof req.cookies?.[CSRF_COOKIE_NAME] === 'string' && req.cookies[CSRF_COOKIE_NAME].length >= 32
      ? req.cookies[CSRF_COOKIE_NAME]
      : undefined;
  const csrfToken = issueCsrfCookie(req, res, existing);
  res.json({ csrfToken });
});

router.post('/auth/signup', signupLimiter, (req, res) => {
  const name = cleanString(req.body?.name, 100);
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const targetRole = cleanString(req.body?.target_role, 120);

  if (name.length < 2) {
    res.status(400).json({ error: 'Please enter your full name (at least 2 characters).' });
    return;
  }
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: 'Please enter a valid email address.' });
    return;
  }
  if (password.length < 8 || password.length > 128) {
    res.status(400).json({ error: 'Password must be at least 8 characters long.' });
    return;
  }

  const existing = db.prepare('SELECT id FROM users WHERE email = ?').get(email);
  if (existing) {
    res.status(409).json({ error: 'An account with this email already exists. Please sign in.' });
    return;
  }

  const { hash, salt } = hashPassword(password);
  const info = db
    .prepare('INSERT INTO users (name, email, password_hash, password_salt) VALUES (?, ?, ?, ?)')
    .run(name, email, hash, salt);

  const userId = Number(info.lastInsertRowid);
  ensureUserDefaults(userId);
  if (targetRole) {
    db.prepare('UPDATE user_profiles SET target_role = ? WHERE user_id = ?').run(targetRole, userId);
  }

  const { rawToken, tokenHash } = createSession(userId);
  setSessionCookie(req, res, rawToken);
  const csrfToken = issueCsrfCookie(req, res, createCsrfTokenForSession(tokenHash));

  const user = db
    .prepare('SELECT id, name, email, created_at FROM users WHERE id = ?')
    .get(userId) as { id: number; name: string; email: string; created_at: string };
  const profileRow = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(userId) as Record<string, unknown>;
  const settingsRow = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId) as Record<string, unknown>;

  res.status(201).json({
    csrfToken,
    user,
    profile: mapProfileRow(user, profileRow),
    settings: mapSettingsRow(userId, settingsRow),
  });
});

router.post('/auth/login', loginIpLimiter, loginAccountLimiter, (req, res) => {
  const email = cleanString(req.body?.email, 160).toLowerCase();
  const password = typeof req.body?.password === 'string' ? req.body.password : '';

  if (!EMAIL_RE.test(email) || !password) {
    res.status(400).json({ error: 'Please enter both email and password.' });
    return;
  }

  const row = db
    .prepare('SELECT id, name, email, password_hash, password_salt, created_at FROM users WHERE email = ?')
    .get(email) as
    | { id: number; name: string; email: string; password_hash: string; password_salt: string; created_at: string }
    | undefined;

  if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
    res.status(401).json({ error: 'Invalid email or password.' });
    return;
  }

  ensureUserDefaults(row.id);
  const { rawToken, tokenHash } = createSession(row.id);
  setSessionCookie(req, res, rawToken);
  const csrfToken = issueCsrfCookie(req, res, createCsrfTokenForSession(tokenHash));

  const user = { id: row.id, name: row.name, email: row.email, created_at: row.created_at };
  const profileRow = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(row.id) as Record<string, unknown>;
  const settingsRow = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(row.id) as Record<string, unknown>;

  res.json({
    csrfToken,
    user,
    profile: mapProfileRow(user, profileRow),
    settings: mapSettingsRow(row.id, settingsRow),
  });
});

router.post('/auth/logout', requireAuth, (req: AuthenticatedRequest, res) => {
  if (req.sessionTokenHash) {
    revokeSession(req.sessionTokenHash);
  }
  clearSessionCookie(req, res);
  const csrfToken = issueCsrfCookie(req, res);
  res.json({ ok: true, csrfToken });
});

router.get('/auth/me', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  ensureUserDefaults(user.id);
  const csrfToken = issueCsrfCookie(req, res, createCsrfTokenForSession(req.sessionTokenHash!));
  const profileRow = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(user.id) as Record<string, unknown>;
  const settingsRow = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(user.id) as Record<string, unknown>;
  res.json({
    csrfToken,
    user,
    profile: mapProfileRow(user, profileRow),
    settings: mapSettingsRow(user.id, settingsRow),
  });
});

router.post('/auth/change-password', requireAuth, sensitiveAuthLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const currentPassword = typeof req.body?.current_password === 'string' ? req.body.current_password : '';
  const newPassword = typeof req.body?.new_password === 'string' ? req.body.new_password : '';

  if (newPassword.length < 8 || newPassword.length > 128) {
    res.status(400).json({ error: 'New password must be at least 8 characters.' });
    return;
  }

  const row = db
    .prepare('SELECT password_hash, password_salt FROM users WHERE id = ?')
    .get(user.id) as { password_hash: string; password_salt: string } | undefined;

  if (!row || !verifyPassword(currentPassword, row.password_salt, row.password_hash)) {
    res.status(401).json({ error: 'Current password is incorrect.' });
    return;
  }

  const { hash, salt } = hashPassword(newPassword);
  db.prepare('UPDATE users SET password_hash = ?, password_salt = ? WHERE id = ?').run(hash, salt, user.id);
  if (req.sessionTokenHash) {
    revokeOtherUserSessions(user.id, req.sessionTokenHash);
  }
  res.json({ ok: true });
});

router.delete('/auth/account', requireAuth, sensitiveAuthLimiter, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const row = db
    .prepare('SELECT password_hash, password_salt FROM users WHERE id = ?')
    .get(user.id) as { password_hash: string; password_salt: string } | undefined;

  if (!row || !verifyPassword(password, row.password_salt, row.password_hash)) {
    res.status(401).json({ error: 'Password confirmation failed.' });
    return;
  }

  db.prepare('DELETE FROM users WHERE id = ?').run(user.id);
  clearSessionCookie(req, res);
  const csrfToken = issueCsrfCookie(req, res);
  res.json({ ok: true, csrfToken });
});

router.get('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  ensureUserDefaults(user.id);
  const row = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(user.id) as Record<string, unknown>;
  res.json(mapProfileRow(user, row));
});

router.put('/profile', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  ensureUserDefaults(user.id);

  const name = cleanString(req.body?.name, 100) || user.name;
  const target_role = cleanString(req.body?.target_role, 120);
  const headline = cleanString(req.body?.headline, 180);
  const education = cleanString(req.body?.education, 300);
  const experience_years = cleanString(req.body?.experience_years, 60);
  const experience_summary = cleanString(req.body?.experience_summary, 2000);
  const skills = cleanStringArray(req.body?.skills, 50, 60);
  const career_interests = cleanStringArray(req.body?.career_interests, 30, 80);
  const preferred_location = cleanString(req.body?.preferred_location, 120);
  const desired_salary = cleanString(req.body?.desired_salary, 80);
  const rawWorkMode = cleanString(req.body?.work_mode, 20);
  const work_mode = ['Remote', 'Hybrid', 'Onsite', 'Any'].includes(rawWorkMode) ? rawWorkMode : 'Any';

  db.prepare('UPDATE users SET name = ? WHERE id = ?').run(name, user.id);
  db.prepare(
    `UPDATE user_profiles
     SET target_role = ?, headline = ?, education = ?, experience_years = ?,
         experience_summary = ?, skills_json = ?, career_interests_json = ?,
         preferred_location = ?, desired_salary = ?, work_mode = ?, updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    target_role,
    headline,
    education,
    experience_years,
    experience_summary,
    JSON.stringify(skills),
    JSON.stringify(career_interests),
    preferred_location,
    desired_salary,
    work_mode,
    user.id
  );

  const updatedUser = { ...user, name };
  const row = db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(user.id) as Record<string, unknown>;
  res.json(mapProfileRow(updatedUser, row));
});

router.get('/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  ensureUserDefaults(user.id);
  const row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(user.id) as Record<string, unknown>;
  res.json(mapSettingsRow(user.id, row));
});

router.put('/settings', requireAuth, (req: AuthenticatedRequest, res) => {
  const user = req.user!;
  ensureUserDefaults(user.id);
  const current = mapSettingsRow(
    user.id,
    db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(user.id) as Record<string, unknown>
  );

  const rawTheme = cleanString(req.body?.theme, 16);
  const theme = ['dark', 'light', 'system'].includes(rawTheme) ? rawTheme : current.theme;
  const rawFont = cleanString(req.body?.font_size, 16);
  const font_size = ['compact', 'default', 'comfortable'].includes(rawFont) ? rawFont : current.font_size;

  const b = (key: keyof typeof current) =>
    typeof req.body?.[key] === 'boolean' ? (req.body[key] ? 1 : 0) : current[key] ? 1 : 0;

  db.prepare(
    `UPDATE user_settings
     SET theme = ?, font_size = ?, auto_save = ?, notify_interviews = ?,
         notify_followups = ?, notify_weekly_digest = ?, ai_use_profile = ?,
         ai_use_resumes = ?, ai_use_roadmaps = ?, ai_use_applications = ?,
         dashboard_show_charts = ?, dashboard_show_insights = ?, dashboard_show_activity = ?,
         updated_at = datetime('now')
     WHERE user_id = ?`
  ).run(
    theme,
    font_size,
    b('auto_save'),
    b('notify_interviews'),
    b('notify_followups'),
    b('notify_weekly_digest'),
    b('ai_use_profile'),
    b('ai_use_resumes'),
    b('ai_use_roadmaps'),
    b('ai_use_applications'),
    b('dashboard_show_charts'),
    b('dashboard_show_insights'),
    b('dashboard_show_activity'),
    user.id
  );

  const row = db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(user.id) as Record<string, unknown>;
  res.json(mapSettingsRow(user.id, row));
});

router.get('/export-data', requireAuth, (req: AuthenticatedRequest, res) => {
  const userId = req.user!.id;
  const payload = {
    exported_at: new Date().toISOString(),
    account: req.user,
    profile: db.prepare('SELECT * FROM user_profiles WHERE user_id = ?').get(userId),
    settings: db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(userId),
    saved_jobs: db.prepare('SELECT * FROM saved_jobs WHERE user_id = ?').all(userId),
    applications: db.prepare('SELECT * FROM applications WHERE user_id = ?').all(userId),
    resumes: db.prepare('SELECT id, title, source_type, template_id, file_name, created_at, updated_at FROM resumes WHERE user_id = ?').all(userId),
    resume_analyses: db.prepare('SELECT * FROM resume_analysis WHERE user_id = ?').all(userId),
    companies: db.prepare('SELECT * FROM companies WHERE user_id = ?').all(userId),
    interview_sessions: db.prepare('SELECT * FROM interview_sessions WHERE user_id = ?').all(userId),
    career_roadmaps: db.prepare('SELECT * FROM career_roadmaps WHERE user_id = ?').all(userId),
    conversations: db.prepare('SELECT * FROM conversations WHERE user_id = ?').all(userId),
  };
  res.json(payload);
});

router.get('/providers/status', requireAuth, (_req, res) => {
  const jobProviders = getJobProviderConfig();
  res.json({
    gemini: isGeminiConfigured(),
    groq: isGroqConfigured(),
    adzuna: jobProviders.adzuna,
    serpapi: jobProviders.serpapi,
    public_job_feeds: true,
  });
});

export default router;
