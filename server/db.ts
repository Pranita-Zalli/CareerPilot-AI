import Database from 'better-sqlite3';
import fs from 'fs';
import path from 'path';

const DATA_DIR = path.resolve(process.cwd(), 'data');
if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

const DB_PATH = path.join(DATA_DIR, 'careerpilot.db');

export const db = new Database(DB_PATH);
db.pragma('journal_mode = WAL');
db.pragma('foreign_keys = ON');

interface Migration {
  version: number;
  name: string;
  up: string;
}

const MIGRATIONS: Migration[] = [
  {
    version: 1,
    name: 'initial_careerpilot_schema',
    up: `
      CREATE TABLE IF NOT EXISTS users (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT NOT NULL,
        email TEXT NOT NULL UNIQUE COLLATE NOCASE,
        password_hash TEXT NOT NULL,
        password_salt TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now'))
      );

      CREATE TABLE IF NOT EXISTS sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        token_hash TEXT NOT NULL UNIQUE,
        expires_at TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_profiles (
        user_id INTEGER PRIMARY KEY,
        target_role TEXT NOT NULL DEFAULT '',
        headline TEXT NOT NULL DEFAULT '',
        education TEXT NOT NULL DEFAULT '',
        experience_years TEXT NOT NULL DEFAULT '',
        experience_summary TEXT NOT NULL DEFAULT '',
        skills_json TEXT NOT NULL DEFAULT '[]',
        career_interests_json TEXT NOT NULL DEFAULT '[]',
        preferred_location TEXT NOT NULL DEFAULT '',
        desired_salary TEXT NOT NULL DEFAULT '',
        work_mode TEXT NOT NULL DEFAULT 'Any',
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS saved_jobs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        external_id TEXT NOT NULL,
        title TEXT NOT NULL,
        company TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        salary_text TEXT,
        work_mode TEXT NOT NULL DEFAULT '',
        employment_type TEXT NOT NULL DEFAULT '',
        skills_json TEXT NOT NULL DEFAULT '[]',
        posted_date TEXT NOT NULL DEFAULT '',
        apply_url TEXT NOT NULL DEFAULT '',
        description TEXT NOT NULL DEFAULT '',
        source TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        UNIQUE(user_id, external_id),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS applications (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        external_id TEXT,
        company TEXT NOT NULL,
        role_title TEXT NOT NULL,
        location TEXT NOT NULL DEFAULT '',
        salary TEXT NOT NULL DEFAULT '',
        work_mode TEXT NOT NULL DEFAULT '',
        status TEXT NOT NULL DEFAULT 'Saved',
        application_date TEXT NOT NULL DEFAULT '',
        interview_date TEXT NOT NULL DEFAULT '',
        follow_up_date TEXT NOT NULL DEFAULT '',
        apply_url TEXT NOT NULL DEFAULT '',
        contact_name TEXT NOT NULL DEFAULT '',
        contact_email TEXT NOT NULL DEFAULT '',
        job_description TEXT NOT NULL DEFAULT '',
        notes TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS resumes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        source_type TEXT NOT NULL DEFAULT 'builder',
        template_id TEXT NOT NULL DEFAULT 'modern',
        file_name TEXT,
        raw_text TEXT NOT NULL DEFAULT '',
        structured_json TEXT,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS resume_analysis (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        resume_id INTEGER,
        resume_title TEXT NOT NULL DEFAULT '',
        target_role TEXT NOT NULL DEFAULT '',
        job_description TEXT NOT NULL DEFAULT '',
        overall_score INTEGER NOT NULL,
        ats_score INTEGER NOT NULL,
        role_match_score INTEGER,
        analysis_json TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
        FOREIGN KEY (resume_id) REFERENCES resumes(id) ON DELETE SET NULL
      );

      CREATE TABLE IF NOT EXISTS companies (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        company_name TEXT NOT NULL,
        research_json TEXT NOT NULL,
        fetched_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS interview_sessions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        target_role TEXT NOT NULL,
        company TEXT NOT NULL DEFAULT '',
        experience_level TEXT NOT NULL DEFAULT 'Mid-Level',
        interview_type TEXT NOT NULL DEFAULT 'Technical',
        difficulty TEXT NOT NULL DEFAULT 'Medium',
        status TEXT NOT NULL DEFAULT 'active',
        average_score INTEGER,
        provider TEXT NOT NULL DEFAULT 'Gemini',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS interview_questions (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        session_id INTEGER NOT NULL,
        question_index INTEGER NOT NULL,
        question_text TEXT NOT NULL,
        category TEXT NOT NULL DEFAULT '',
        user_answer TEXT NOT NULL DEFAULT '',
        relevance_score INTEGER,
        technical_accuracy_score INTEGER,
        communication_score INTEGER,
        completeness_score INTEGER,
        overall_score INTEGER,
        feedback_summary TEXT NOT NULL DEFAULT '',
        improvement_areas_json TEXT NOT NULL DEFAULT '[]',
        sample_answer TEXT NOT NULL DEFAULT '',
        answered_at TEXT,
        FOREIGN KEY (session_id) REFERENCES interview_sessions(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS career_roadmaps (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        title TEXT NOT NULL,
        target_role TEXT NOT NULL,
        education TEXT NOT NULL DEFAULT '',
        experience TEXT NOT NULL DEFAULT '',
        weekly_hours INTEGER NOT NULL DEFAULT 10,
        current_skills_json TEXT NOT NULL DEFAULT '[]',
        interests_json TEXT NOT NULL DEFAULT '[]',
        skill_assessment TEXT NOT NULL DEFAULT '',
        required_skills_json TEXT NOT NULL DEFAULT '[]',
        phases_json TEXT NOT NULL DEFAULT '[]',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS roadmap_tasks (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        roadmap_id INTEGER NOT NULL,
        phase_index INTEGER NOT NULL DEFAULT 0,
        phase_title TEXT NOT NULL DEFAULT '',
        task_type TEXT NOT NULL DEFAULT 'skill',
        title TEXT NOT NULL,
        description TEXT NOT NULL DEFAULT '',
        estimated_hours INTEGER NOT NULL DEFAULT 2,
        completed INTEGER NOT NULL DEFAULT 0,
        sort_order INTEGER NOT NULL DEFAULT 0,
        FOREIGN KEY (roadmap_id) REFERENCES career_roadmaps(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS conversations (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        role TEXT NOT NULL,
        content TEXT NOT NULL,
        context_used_json TEXT NOT NULL DEFAULT '[]',
        provider TEXT NOT NULL DEFAULT 'Gemini',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS user_settings (
        user_id INTEGER PRIMARY KEY,
        theme TEXT NOT NULL DEFAULT 'dark',
        font_size TEXT NOT NULL DEFAULT 'default',
        auto_save INTEGER NOT NULL DEFAULT 1,
        notify_interviews INTEGER NOT NULL DEFAULT 1,
        notify_followups INTEGER NOT NULL DEFAULT 1,
        notify_weekly_digest INTEGER NOT NULL DEFAULT 0,
        ai_use_profile INTEGER NOT NULL DEFAULT 1,
        ai_use_resumes INTEGER NOT NULL DEFAULT 1,
        ai_use_roadmaps INTEGER NOT NULL DEFAULT 1,
        ai_use_applications INTEGER NOT NULL DEFAULT 1,
        dashboard_show_charts INTEGER NOT NULL DEFAULT 1,
        dashboard_show_insights INTEGER NOT NULL DEFAULT 1,
        dashboard_show_activity INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE TABLE IF NOT EXISTS job_search_logs (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        user_id INTEGER NOT NULL,
        query TEXT NOT NULL,
        results_count INTEGER NOT NULL DEFAULT 0,
        source TEXT NOT NULL DEFAULT '',
        created_at TEXT NOT NULL DEFAULT (datetime('now')),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      );

      CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions(token_hash);
      CREATE INDEX IF NOT EXISTS idx_saved_jobs_user ON saved_jobs(user_id);
      CREATE INDEX IF NOT EXISTS idx_applications_user ON applications(user_id);
      CREATE INDEX IF NOT EXISTS idx_resumes_user ON resumes(user_id);
      CREATE INDEX IF NOT EXISTS idx_analysis_user ON resume_analysis(user_id);
      CREATE INDEX IF NOT EXISTS idx_companies_user ON companies(user_id);
      CREATE INDEX IF NOT EXISTS idx_interviews_user ON interview_sessions(user_id);
      CREATE INDEX IF NOT EXISTS idx_roadmaps_user ON career_roadmaps(user_id);
      CREATE INDEX IF NOT EXISTS idx_conversations_user ON conversations(user_id);
    `,
  },
];

export function runMigrations(): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version INTEGER PRIMARY KEY,
      name TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (datetime('now'))
    );
  `);

  const appliedRows = db.prepare('SELECT version FROM schema_migrations').all() as Array<{ version: number }>;
  const applied = new Set(appliedRows.map((r) => r.version));

  for (const migration of MIGRATIONS) {
    if (!applied.has(migration.version)) {
      const tx = db.transaction(() => {
        db.exec(migration.up);
        db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)').run(
          migration.version,
          migration.name
        );
      });
      tx();
    }
  }
}

export function safeJsonParse<T>(raw: string | null | undefined, fallback: T): T {
  if (!raw) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

runMigrations();
