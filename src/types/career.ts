export type NavPage =
  | 'dashboard'
  | 'jobs'
  | 'resume-analyzer'
  | 'resume-builder'
  | 'company-research'
  | 'interview-prep'
  | 'career-roadmap'
  | 'job-management'
  | 'profile'
  | 'settings';

export type ThemeMode = 'dark' | 'light' | 'system';
export type FontSizeMode = 'compact' | 'default' | 'comfortable';
export type WorkMode = 'Remote' | 'Hybrid' | 'Onsite' | 'Any';

export type ApplicationStatus =
  | 'Saved'
  | 'Applied'
  | 'Assessment'
  | 'Interview'
  | 'Offer'
  | 'Rejected'
  | 'Withdrawn';

export const APPLICATION_STATUSES: ApplicationStatus[] = [
  'Saved',
  'Applied',
  'Assessment',
  'Interview',
  'Offer',
  'Rejected',
  'Withdrawn',
];

export interface UserAccount {
  id: number;
  name: string;
  email: string;
  created_at: string;
}

export interface UserProfile {
  user_id: number;
  name: string;
  email: string;
  target_role: string;
  headline: string;
  education: string;
  experience_years: string;
  experience_summary: string;
  skills: string[];
  career_interests: string[];
  preferred_location: string;
  desired_salary: string;
  work_mode: WorkMode;
  updated_at: string;
}

export interface UserSettings {
  user_id: number;
  theme: ThemeMode;
  font_size: FontSizeMode;
  auto_save: boolean;
  notify_interviews: boolean;
  notify_followups: boolean;
  notify_weekly_digest: boolean;
  ai_use_profile: boolean;
  ai_use_resumes: boolean;
  ai_use_roadmaps: boolean;
  ai_use_applications: boolean;
  dashboard_show_charts: boolean;
  dashboard_show_insights: boolean;
  dashboard_show_activity: boolean;
  updated_at: string;
}

export interface JobListing {
  external_id: string;
  title: string;
  company: string;
  location: string;
  salary_text: string | null;
  salary_min: number | null;
  salary_max: number | null;
  work_mode: string;
  employment_type: string;
  experience_level: string;
  skills: string[];
  posted_date: string;
  apply_url: string;
  description: string;
  source: string;
  match_estimate?: {
    score: number;
    matched_skills: string[];
    missing_skills: string[];
    explanation: string;
    label: string;
  };
  is_saved?: boolean;
  is_applied?: boolean;
}

export interface SavedJob {
  id: number;
  user_id: number;
  external_id: string;
  title: string;
  company: string;
  location: string;
  salary_text: string | null;
  work_mode: string;
  employment_type: string;
  skills: string[];
  posted_date: string;
  apply_url: string;
  description: string;
  source: string;
  created_at: string;
}

export interface JobApplication {
  id: number;
  user_id: number;
  external_id: string | null;
  company: string;
  role_title: string;
  location: string;
  salary: string;
  work_mode: string;
  status: ApplicationStatus;
  application_date: string;
  interview_date: string;
  follow_up_date: string;
  apply_url: string;
  contact_name: string;
  contact_email: string;
  job_description: string;
  notes: string;
  created_at: string;
  updated_at: string;
}

export interface ResumeBuilderData {
  personal: {
    fullName: string;
    email: string;
    phone: string;
    location: string;
    website: string;
    linkedin: string;
    github: string;
    title: string;
  };
  summary: string;
  education: Array<{
    id: string;
    institution: string;
    degree: string;
    field: string;
    startDate: string;
    endDate: string;
    gpa: string;
    highlights: string;
  }>;
  experience: Array<{
    id: string;
    company: string;
    role: string;
    location: string;
    startDate: string;
    endDate: string;
    bullets: string[];
  }>;
  projects: Array<{
    id: string;
    name: string;
    techStack: string;
    link: string;
    description: string;
    bullets: string[];
  }>;
  skills: Array<{
    id: string;
    category: string;
    items: string;
  }>;
  certifications: Array<{
    id: string;
    name: string;
    issuer: string;
    date: string;
  }>;
  achievements: string[];
  activities: string[];
}

export interface ResumeRecord {
  id: number;
  user_id: number;
  title: string;
  source_type: 'uploaded' | 'builder';
  template_id: 'modern' | 'classic' | 'compact';
  file_name: string | null;
  raw_text: string;
  structured_data: ResumeBuilderData | null;
  created_at: string;
  updated_at: string;
}

export interface ResumeAnalysisResult {
  id: number;
  user_id: number;
  resume_id: number | null;
  resume_title: string;
  target_role: string;
  job_description: string;
  overall_score: number;
  ats_score: number;
  role_match_score: number | null;
  section_scores: {
    structure: number;
    skills: number;
    experience: number;
    education: number;
    projects: number;
    keywords: number;
  };
  strengths: string[];
  weaknesses: string[];
  formatting_issues: string[];
  missing_keywords: string[];
  improvement_suggestions: string[];
  jd_comparison: {
    missing_skills: string[];
    experience_gaps: string[];
    suggested_changes: string[];
    match_summary: string;
  } | null;
  is_ai_generated: boolean;
  created_at: string;
}

export interface CompanyResearchRecord {
  id: number;
  user_id: number;
  company_name: string;
  overview: string;
  industry: string;
  headquarters: string;
  year_founded?: string;
  website: string;
  career_page: string;
  company_size: string;
  products: string[];
  services?: string[];
  business_areas?: string[];
  tech_stack: string[];
  verified_technologies?: string[];
  ai_inferred_technologies?: string[];
  important_technical_skills?: string[];
  company_culture?: {
    work_environment: string;
    values_and_mission: string;
    employee_insights: string;
  };
  hiring_trends: string;
  hiring_opportunities?: {
    current_openings: Array<{
      title: string;
      location: string;
      url: string;
      posted_at: string;
      is_internship: boolean;
    }>;
    internship_opportunities: string;
    required_skills: string[];
    suggested_fresher_roles: string[];
  };
  recent_news: Array<{
    title: string;
    date: string;
    source: string;
    url: string;
    snippet: string;
  }>;
  ai_insights: {
    culture_summary: string;
    recruitment_signals: string[];
    commonly_requested_skills: string[];
    interview_prep_topics: string[];
    skills_to_learn?: string[];
    technologies_to_practice?: string[];
    preparation_topics?: string[];
    fresher_application_tips?: string[];
  };
  sources: Array<{
    title: string;
    url: string;
    date?: string;
    provider: string;
  }>;
  ai_provider?: string;
  search_provider?: string;
  fetched_at: string;
}

export interface InterviewQuestionRecord {
  id: number;
  session_id: number;
  question_index: number;
  question_text: string;
  category: string;
  user_answer: string;
  relevance_score: number | null;
  technical_accuracy_score: number | null;
  communication_score: number | null;
  completeness_score: number | null;
  overall_score: number | null;
  feedback_summary: string;
  improvement_areas: string[];
  sample_answer: string;
  answered_at: string | null;
}

export interface InterviewSession {
  id: number;
  user_id: number;
  target_role: string;
  company: string;
  experience_level: string;
  interview_type: string;
  difficulty: string;
  status: 'active' | 'completed';
  average_score: number | null;
  provider: string;
  created_at: string;
  questions: InterviewQuestionRecord[];
}

export interface RoadmapTask {
  id: number;
  roadmap_id: number;
  phase_index: number;
  phase_title: string;
  task_type: 'skill' | 'project' | 'certification' | 'practice' | 'interview';
  title: string;
  description: string;
  estimated_hours: number;
  completed: boolean;
  sort_order: number;
}

export interface CareerRoadmap {
  id: number;
  user_id: number;
  title: string;
  target_role: string;
  education: string;
  experience: string;
  weekly_hours: number;
  current_skills: string[];
  interests: string[];
  skill_assessment: string;
  required_skills: string[];
  phases: Array<{
    index: number;
    title: string;
    duration_weeks: number;
    goal: string;
  }>;
  tasks: RoadmapTask[];
  created_at: string;
  updated_at: string;
}

export interface ConversationMessage {
  id: number;
  user_id: number;
  role: 'user' | 'assistant';
  content: string;
  context_used: string[];
  provider: string;
  created_at: string;
}

export interface DashboardData {
  metrics: {
    jobs_discovered: number;
    saved_jobs: number;
    applications: number;
    interviews: number;
    latest_resume_score: number | null;
    roadmap_completion: number | null;
  };
  status_distribution: Array<{ status: string; count: number }>;
  weekly_activity: Array<{ label: string; applications: number; interviews: number; searches: number }>;
  application_trends: Array<{ date: string; total: number }>;
  recent_saved_jobs: SavedJob[];
  recent_applications: JobApplication[];
  upcoming_interviews: JobApplication[];
  recent_analysis: ResumeAnalysisResult | null;
  insights: {
    skill_gaps: string[];
    recommended_actions: Array<{ title: string; detail: string; page: NavPage }>;
    source_note: string;
  };
}

export interface AppNotification {
  id: string;
  type: 'interview' | 'followup' | 'roadmap' | 'saved';
  title: string;
  subtitle: string;
  date: string;
  page: NavPage;
}

export interface ProviderStatus {
  gemini: boolean;
  groq: boolean;
  adzuna: boolean;
  serpapi: boolean;
  public_job_feeds: boolean;
}
