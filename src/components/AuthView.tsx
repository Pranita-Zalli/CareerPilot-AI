import React, { useState } from 'react';
import {
  Compass,
  Briefcase,
  FileSearch,
  Building2,
  MessageSquareText,
  Map,
  ArrowRight,
  Lock,
  Mail,
  User,
  Target,
  Sun,
  Moon,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { ThemeMode, UserAccount, UserProfile, UserSettings } from '../types/career';

interface AuthViewProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  onAuthenticated: (payload: {
    csrfToken?: string;
    user: UserAccount;
    profile: UserProfile;
    settings: UserSettings;
  }) => void;
}

const CAPABILITIES = [
  {
    icon: Briefcase,
    title: 'Smart Job Search & Pipeline',
    detail: 'Search live roles with explainable skill matching and track every application from Saved to Offer.',
  },
  {
    icon: FileSearch,
    title: 'Resume Analyzer & Builder',
    detail: 'Score PDF/DOCX resumes against ATS and target job descriptions, or craft and export tailored PDFs.',
  },
  {
    icon: Building2,
    title: 'Grounded Company Research',
    detail: 'Inspect employer overviews, tech stacks, recent news, and clearly labeled AI interview signals.',
  },
  {
    icon: MessageSquareText,
    title: 'Interactive Mock Interviews',
    detail: 'Practice technical, HR, and behavioral questions with multi-dimensional rubric feedback.',
  },
  {
    icon: Map,
    title: 'Personalized Career Roadmaps',
    detail: 'Turn skill gaps and weekly availability into phased milestones, projects, and certifications.',
  },
];

export default function AuthView({ theme, onToggleTheme, onAuthenticated }: AuthViewProps) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [targetRole, setTargetRole] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const endpoint = mode === 'signup' ? '/auth/signup' : '/auth/login';
      const body =
        mode === 'signup'
          ? { name, email, password, target_role: targetRole }
          : { email, password };

      const res = await apiRequest<{
        csrfToken?: string;
        user: UserAccount;
        profile: UserProfile;
        settings: UserSettings;
      }>(endpoint, { method: 'POST', body });

      onAuthenticated(res);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Authentication failed.');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen bg-[#F6F7FC] dark:bg-[#0B1020] text-[#182238] dark:text-[#F4F6FF] flex flex-col">
      <header className="w-full max-w-[1320px] mx-auto px-6 py-5 flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-9 h-9 rounded-xl cp-btn-primary flex items-center justify-center text-white shadow-sm">
            <Compass className="w-5 h-5" />
          </div>
          <span className="text-lg font-bold tracking-tight whitespace-nowrap">CareerPilot AI</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium border border-[#E5E9F2] dark:border-white/10 bg-white dark:bg-[#131B2E] text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF] transition-colors cursor-pointer"
          aria-label="Toggle color theme"
        >
          {theme === 'light' ? <Moon className="w-4 h-4" /> : <Sun className="w-4 h-4" />}
          <span>{theme === 'light' ? 'Dark Mode' : 'Light Mode'}</span>
        </button>
      </header>

      <main className="flex-1 w-full max-w-[1320px] mx-auto px-6 py-8 lg:py-12 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
        <section className="lg:col-span-7 space-y-8">
          <div className="space-y-4 max-w-2xl">
            <p className="text-sm font-medium text-[#6653E8] dark:text-[#A78BFA]">
              Your AI-Powered Career Companion
            </p>
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight leading-[1.14]">
              One focused workspace for your entire job search.
            </h1>
            <p className="text-[15px] leading-relaxed text-[#66758D] dark:text-[#9AA8C0]">
              CareerPilot AI brings together opportunity discovery, ATS resume evaluation, resume building,
              employer research, interview practice, career roadmaps, and application tracking with private
              account-isolated storage.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            {CAPABILITIES.map((cap) => {
              const Icon = cap.icon;
              return (
                <div
                  key={cap.title}
                  className="p-4 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-1.5"
                >
                  <div className="flex items-center gap-2.5">
                    <Icon className="w-4 h-4 text-[#6653E8] dark:text-[#38D9F5] shrink-0" />
                    <h2 className="text-sm font-semibold">{cap.title}</h2>
                  </div>
                  <p className="text-xs leading-relaxed text-[#66758D] dark:text-[#9AA8C0]">
                    {cap.detail}
                  </p>
                </div>
              );
            })}
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="p-6 sm:p-8 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 shadow-sm space-y-6">
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                    : 'text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF]'
                }`}
              >
                Create Account
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                }}
                className={`flex-1 py-2 text-sm font-semibold rounded-lg transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                    : 'text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF]'
                }`}
              >
                Sign In
              </button>
            </div>

            <div>
              <h2 className="text-xl font-bold tracking-tight">
                {mode === 'signup' ? 'Start your career workspace' : 'Welcome back'}
              </h2>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] mt-1">
                {mode === 'signup'
                  ? 'Your resumes, applications, roadmaps, and chat history stay private to your account.'
                  : 'Sign in with your account credentials to access your saved career data.'}
              </p>
            </div>

            {error && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Alex Rivera"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@example.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 8 characters"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                  />
                </div>
              </div>

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1.5">
                    Target Role (Optional)
                  </label>
                  <div className="relative">
                    <Target className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={targetRole}
                      onChange={(e) => setTargetRole(e.target.value)}
                      placeholder="e.g., Software Engineer, Data Analyst, Product Intern"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full py-2.5 px-4 rounded-xl text-sm font-semibold text-white cp-btn-primary hover:opacity-95 transition-opacity disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{loading ? 'Please wait...' : mode === 'signup' ? 'Create Workspace' : 'Sign In'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        </section>
      </main>
    </div>
  );
}
