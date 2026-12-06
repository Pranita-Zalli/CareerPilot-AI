import React, { useEffect, useState } from 'react';
import {
  Search,
  FileCheck2,
  FilePenLine,
  MessagesSquare,
  Map,
  ArrowUpRight,
  Calendar,
  Briefcase,
  Sparkles,
  RefreshCw,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  AreaChart,
  Area,
  CartesianGrid,
  PieChart,
  Pie,
  Cell,
} from 'recharts';
import { apiRequest } from '../lib/api';
import type { DashboardData, NavPage, UserAccount, UserProfile, UserSettings } from '../types/career';

interface DashboardViewProps {
  user: UserAccount;
  profile: UserProfile;
  settings: UserSettings;
  onNavigate: (page: NavPage) => void;
  onOpenAssistant: (prompt?: string) => void;
}

const STATUS_COLORS: Record<string, string> = {
  Saved: '#9AA8C0',
  Applied: '#7865F5',
  Assessment: '#38D9F5',
  Interview: '#A78BFA',
  Offer: '#46D6A0',
  Rejected: '#FF7185',
  Withdrawn: '#F5B84B',
};

function getTimeGreeting(): string {
  const hour = new Date().getHours();
  if (hour < 12) return 'Good morning';
  if (hour < 18) return 'Good afternoon';
  return 'Good evening';
}

export default function DashboardView({
  user,
  profile,
  settings,
  onNavigate,
  onOpenAssistant,
}: DashboardViewProps) {
  const [data, setData] = useState<DashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadDashboard() {
    setLoading(true);
    setError(null);
    try {
      const res = await apiRequest<DashboardData>('/dashboard');
      setData(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to load dashboard metrics.');
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadDashboard();
  }, []);

  if (loading && !data) {
    return (
      <div className="space-y-6 animate-pulse">
        <div className="h-36 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10" />
        <div className="grid grid-cols-2 lg:grid-cols-5 gap-4">
          {[1, 2, 3, 4, 5].map((n) => (
            <div
              key={n}
              className="h-24 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
            />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="h-72 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 lg:col-span-2" />
          <div className="h-72 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10" />
        </div>
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="p-8 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-3">
        <p className="text-sm text-[#D63354] dark:text-[#FF7185]">{error ?? 'Dashboard data unavailable.'}</p>
        <button
          type="button"
          onClick={loadDashboard}
          className="px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  const firstName = user.name.split(/\s+/)[0] || user.name;
  const metrics = [
    {
      label: 'Jobs Discovered',
      value: String(data.metrics.jobs_discovered),
      sub: 'From live searches',
      page: 'jobs' as NavPage,
    },
    {
      label: 'Saved Jobs',
      value: String(data.metrics.saved_jobs),
      sub: 'Bookmarked roles',
      page: 'jobs' as NavPage,
    },
    {
      label: 'Applications',
      value: String(data.metrics.applications),
      sub: 'Tracked in pipeline',
      page: 'job-management' as NavPage,
    },
    {
      label: 'Interviews & Prep',
      value: String(data.metrics.interviews),
      sub: 'Scheduled + mock sessions',
      page: 'interview-prep' as NavPage,
    },
    {
      label: 'Latest Resume Score',
      value: data.metrics.latest_resume_score !== null ? `${data.metrics.latest_resume_score}/100` : '—',
      sub: data.metrics.latest_resume_score !== null ? 'From latest ATS report' : 'No analysis yet',
      page: 'resume-analyzer' as NavPage,
    },
  ];

  return (
    <div className="space-y-6">
      {/* Hero Greeting Banner */}
      <section className="cp-hero-gradient rounded-2xl p-6 sm:p-7 border border-[#E5E9F2] dark:border-white/10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
        <div className="space-y-2 max-w-2xl">
          <div className="flex items-center gap-2 text-xs text-[#6653E8] dark:text-[#A78BFA] font-medium">
            <span>{new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' })}</span>
            {profile.target_role && (
              <>
                <span aria-hidden="true">·</span>
                <span>Target: {profile.target_role}</span>
              </>
            )}
          </div>
          <h2 className="text-2xl sm:text-3xl font-bold tracking-tight">
            {getTimeGreeting()}, {firstName}
          </h2>
          <p className="text-sm text-[#66758D] dark:text-[#9AA8C0]">
            {profile.target_role
              ? `Keep momentum toward ${profile.target_role}. All counts and charts below reflect your saved database records.`
              : 'Set your target role and skills in Profile to personalize job match estimates, roadmaps, and AI insights.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => onNavigate('jobs')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cp-btn-primary hover:opacity-95 transition-opacity cursor-pointer whitespace-nowrap"
          >
            <Search className="w-4 h-4" />
            <span>Search Jobs</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('resume-analyzer')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-white/80 dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 hover:border-[#7865F5]/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <FileCheck2 className="w-4 h-4 text-[#6653E8] dark:text-[#38D9F5]" />
            <span>Analyze Resume</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('interview-prep')}
            className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-white/80 dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 hover:border-[#7865F5]/40 transition-colors cursor-pointer whitespace-nowrap"
          >
            <MessagesSquare className="w-4 h-4 text-[#6653E8] dark:text-[#A78BFA]" />
            <span>Practice Interview</span>
          </button>
          <button
            type="button"
            onClick={loadDashboard}
            className="p-2.5 rounded-xl bg-white/80 dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF] cursor-pointer"
            title="Refresh dashboard"
            aria-label="Refresh dashboard"
          >
            <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </section>

      {/* KPI Metrics Row */}
      <section className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-4">
        {metrics.map((m) => (
          <button
            key={m.label}
            type="button"
            onClick={() => onNavigate(m.page)}
            className="text-left p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 hover:border-[#7865F5]/45 transition-colors cursor-pointer"
          >
            <p className="text-xs font-medium text-[#66758D] dark:text-[#9AA8C0]">{m.label}</p>
            <p className="text-2xl sm:text-3xl font-bold font-mono tabular-nums mt-2 tracking-tight">
              {m.value}
            </p>
            <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] mt-1">{m.sub}</p>
          </button>
        ))}
      </section>

      {/* Charts Section */}
      {settings.dashboard_show_charts && (
        <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          {/* Weekly Activity */}
          <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <div>
                <h3 className="text-sm font-semibold">Weekly Activity</h3>
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                  Searches, applications, and interview sessions (last 7 days)
                </p>
              </div>
            </div>
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.weekly_activity}>
                  <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,168,192,0.14)" vertical={false} />
                  <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#9AA8C0' }} axisLine={false} tickLine={false} />
                  <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#9AA8C0' }} axisLine={false} tickLine={false} width={28} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#131B2E',
                      border: '1px solid rgba(255,255,255,0.12)',
                      borderRadius: '12px',
                      color: '#F4F6FF',
                      fontSize: '12px',
                    }}
                  />
                  <Bar dataKey="searches" name="Job Searches" fill="#38D9F5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="applications" name="Applications" fill="#7865F5" radius={[4, 4, 0, 0]} />
                  <Bar dataKey="interviews" name="Mock Interviews" fill="#46D6A0" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Application Status Distribution */}
          <div className="lg:col-span-3 p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Application Status</h3>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Current pipeline mix</p>
            </div>
            {data.status_distribution.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-center px-4 space-y-2">
                <Briefcase className="w-6 h-6 text-[#9AA8C0]" />
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                  No tracked applications yet. Add a role in Job Management to see distribution.
                </p>
                <button
                  type="button"
                  onClick={() => onNavigate('job-management')}
                  className="text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                >
                  Open Job Management
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={data.status_distribution}
                        dataKey="count"
                        nameKey="status"
                        innerRadius={38}
                        outerRadius={64}
                        paddingAngle={2}
                      >
                        {data.status_distribution.map((entry) => (
                          <Cell key={entry.status} fill={STATUS_COLORS[entry.status] ?? '#7865F5'} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{
                          backgroundColor: '#131B2E',
                          border: '1px solid rgba(255,255,255,0.12)',
                          borderRadius: '10px',
                          color: '#F4F6FF',
                          fontSize: '12px',
                        }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
                <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-xs">
                  {data.status_distribution.map((item) => (
                    <div key={item.status} className="flex items-center justify-between">
                      <span className="text-[#66758D] dark:text-[#9AA8C0] truncate">{item.status}</span>
                      <span className="font-mono tabular-nums font-semibold">{item.count}</span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Application Trends */}
          <div className="lg:col-span-4 p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
            <div>
              <h3 className="text-sm font-semibold">Application Trends</h3>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Cumulative applications over time</p>
            </div>
            {data.application_trends.length === 0 ? (
              <div className="h-56 flex flex-col items-center justify-center text-center px-4 space-y-2">
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                  Application trend line will populate automatically as you log applications.
                </p>
              </div>
            ) : (
              <div className="h-56 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.application_trends}>
                    <defs>
                      <linearGradient id="cpTrendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#7865F5" stopOpacity={0.35} />
                        <stop offset="95%" stopColor="#7865F5" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(154,168,192,0.14)" vertical={false} />
                    <XAxis dataKey="date" tick={{ fontSize: 10, fill: '#9AA8C0' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11, fill: '#9AA8C0' }} axisLine={false} tickLine={false} width={28} />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: '#131B2E',
                        border: '1px solid rgba(255,255,255,0.12)',
                        borderRadius: '10px',
                        color: '#F4F6FF',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="total"
                      name="Cumulative Applications"
                      stroke="#7865F5"
                      strokeWidth={2}
                      fill="url(#cpTrendFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
          </div>
        </section>
      )}

      {/* AI Career Insights + Recent Activity */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {settings.dashboard_show_insights && (
          <div className="lg:col-span-5 p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#6653E8] dark:text-[#38D9F5]" />
                <h3 className="text-sm font-semibold">AI Career Insights</h3>
              </div>
              <button
                type="button"
                onClick={() =>
                  onOpenAssistant('Review my profile, skill gaps, and applications, then suggest my top 3 actions this week.')
                }
                className="text-xs font-medium text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
              >
                Ask AI Assistant
              </button>
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                Identified Skill Gaps
              </p>
              {data.insights.skill_gaps.length > 0 ? (
                <p className="text-sm leading-relaxed">
                  {data.insights.skill_gaps.join(' · ')}
                </p>
              ) : (
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                  {data.insights.source_note}
                </p>
              )}
            </div>

            <div className="space-y-2.5 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
              <p className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                Recommended Next Actions
              </p>
              <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                {data.insights.recommended_actions.map((act) => (
                  <button
                    key={act.title}
                    type="button"
                    onClick={() => onNavigate(act.page)}
                    className="w-full py-2.5 flex items-start justify-between gap-3 text-left hover:opacity-85 transition-opacity cursor-pointer"
                  >
                    <div className="space-y-0.5">
                      <p className="text-xs sm:text-sm font-semibold">{act.title}</p>
                      <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">{act.detail}</p>
                    </div>
                    <ArrowUpRight className="w-4 h-4 text-[#6653E8] dark:text-[#38D9F5] shrink-0 mt-0.5" />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}

        {settings.dashboard_show_activity && (
          <div
            className={`${
              settings.dashboard_show_insights ? 'lg:col-span-7' : 'lg:col-span-12'
            } grid grid-cols-1 md:grid-cols-2 gap-6`}
          >
            {/* Upcoming Interviews & Recent Applications */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Applications & Interviews</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('job-management')}
                  className="text-xs font-medium text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                >
                  View all
                </button>
              </div>

              {data.upcoming_interviews.length > 0 && (
                <div className="p-3 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] space-y-1.5">
                  <div className="flex items-center gap-1.5 text-xs font-semibold text-[#6653E8] dark:text-[#A78BFA]">
                    <Calendar className="w-3.5 h-3.5" />
                    <span>Upcoming Interviews</span>
                  </div>
                  {data.upcoming_interviews.map((app) => (
                    <div key={app.id} className="flex items-center justify-between text-xs gap-2">
                      <span className="truncate font-medium">
                        {app.role_title} · {app.company}
                      </span>
                      <span className="font-mono tabular-nums text-[#66758D] dark:text-[#9AA8C0] shrink-0">
                        {app.interview_date}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {data.recent_applications.length === 0 ? (
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] py-4">
                  No applications logged yet. Save roles from Smart Job Search or add entries manually.
                </p>
              ) : (
                <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                  {data.recent_applications.map((app) => (
                    <div key={app.id} className="py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-xs sm:text-sm font-semibold truncate">{app.role_title}</p>
                        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] truncate">
                          {app.company}
                          {app.location ? ` · ${app.location}` : ''}
                        </p>
                      </div>
                      <span className="text-xs font-medium text-[#6653E8] dark:text-[#A78BFA] shrink-0">
                        {app.status}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Recent Saved Jobs & Latest Resume Analysis */}
            <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-semibold">Saved Jobs & Resume</h3>
                <button
                  type="button"
                  onClick={() => onNavigate('resume-builder')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                >
                  <FilePenLine className="w-3.5 h-3.5" />
                  <span>Resume Builder</span>
                </button>
              </div>

              {data.recent_analysis ? (
                <button
                  type="button"
                  onClick={() => onNavigate('resume-analyzer')}
                  className="w-full text-left p-3.5 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] hover:opacity-90 transition-opacity cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold truncate">{data.recent_analysis.resume_title}</span>
                    <span className="font-mono tabular-nums text-sm font-bold text-[#16A34A] dark:text-[#46D6A0]">
                      {data.recent_analysis.overall_score}/100
                    </span>
                  </div>
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                    ATS Score: <span className="font-mono tabular-nums">{data.recent_analysis.ats_score}</span>
                    {data.recent_analysis.target_role ? ` · Target: ${data.recent_analysis.target_role}` : ''}
                  </p>
                </button>
              ) : (
                <div className="p-3.5 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] flex items-center justify-between gap-3">
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">No resume analysis saved yet.</p>
                  <button
                    type="button"
                    onClick={() => onNavigate('resume-analyzer')}
                    className="text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] shrink-0 cursor-pointer"
                  >
                    Analyze now
                  </button>
                </div>
              )}

              <div className="space-y-1">
                <p className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">Recent Saved Jobs</p>
                {data.recent_saved_jobs.length === 0 ? (
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] py-2">
                    Bookmark listings in Smart Job Search to review them here.
                  </p>
                ) : (
                  <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                    {data.recent_saved_jobs.map((job) => (
                      <div key={job.id} className="py-2 flex items-center justify-between gap-2">
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{job.title}</p>
                          <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] truncate">
                            {job.company} · {job.work_mode || job.location}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onNavigate('jobs')}
                          className="text-xs text-[#6653E8] dark:text-[#38D9F5] shrink-0 cursor-pointer"
                        >
                          Open
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {data.metrics.roadmap_completion !== null && (
                <button
                  type="button"
                  onClick={() => onNavigate('career-roadmap')}
                  className="w-full pt-3 border-t border-[#E5E9F2] dark:border-white/10 flex items-center justify-between text-xs cursor-pointer"
                >
                  <span className="inline-flex items-center gap-1.5 text-[#66758D] dark:text-[#9AA8C0]">
                    <Map className="w-3.5 h-3.5 text-[#46D6A0]" />
                    <span>Career Roadmap Progress</span>
                  </span>
                  <span className="font-mono tabular-nums font-semibold text-[#16A34A] dark:text-[#46D6A0]">
                    {data.metrics.roadmap_completion}%
                  </span>
                </button>
              )}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
