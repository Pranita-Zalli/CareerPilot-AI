import React, { useCallback, useEffect, useState } from 'react';
import { Compass } from 'lucide-react';
import { apiRequest, ensureCsrfToken, setCsrfToken } from './lib/api';
import type {
  AppNotification,
  FontSizeMode,
  NavPage,
  ThemeMode,
  UserAccount,
  UserProfile,
  UserSettings,
} from './types/career';
import AuthView from './components/AuthView';
import AppShell from './components/AppShell';
import DashboardView from './components/DashboardView';
import SmartJobSearchView from './components/SmartJobSearchView';
import ResumeAnalyzerView from './components/ResumeAnalyzerView';
import ResumeBuilderView from './components/ResumeBuilderView';
import CompanyResearchView from './components/CompanyResearchView';
import InterviewPrepView from './components/InterviewPrepView';
import CareerRoadmapView from './components/CareerRoadmapView';
import JobManagementView from './components/JobManagementView';
import ProfileView from './components/ProfileView';
import SettingsView from './components/SettingsView';
import AssistantDrawer from './components/AssistantDrawer';

function applyAppearance(theme: ThemeMode, fontSize: FontSizeMode) {
  const root = document.documentElement;
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches;
  const shouldDark = theme === 'dark' || (theme === 'system' && prefersDark);
  root.classList.toggle('dark', shouldDark);
  root.classList.remove('font-compact', 'font-default', 'font-comfortable');
  root.classList.add(`font-${fontSize}`);
}

export default function App() {
  const [authChecking, setAuthChecking] = useState(true);
  const [user, setUser] = useState<UserAccount | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [settings, setSettings] = useState<UserSettings | null>(null);
  const [guestTheme, setGuestTheme] = useState<ThemeMode>('dark');

  const [activePage, setActivePage] = useState<NavPage>('dashboard');
  const [notifications, setNotifications] = useState<AppNotification[]>([]);
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [assistantInitialPrompt, setAssistantInitialPrompt] = useState<string | null>(null);
  const [researchTargetCompany, setResearchTargetCompany] = useState<string>('');
  const [refreshCounter, setRefreshCounter] = useState(0);

  const effectiveTheme: ThemeMode = settings?.theme ?? guestTheme;
  const effectiveFont: FontSizeMode = settings?.font_size ?? 'default';

  useEffect(() => {
    applyAppearance(effectiveTheme, effectiveFont);
    if (effectiveTheme === 'system') {
      const mq = window.matchMedia('(prefers-color-scheme: dark)');
      const handler = () => applyAppearance('system', effectiveFont);
      mq.addEventListener('change', handler);
      return () => mq.removeEventListener('change', handler);
    }
  }, [effectiveTheme, effectiveFont]);

  useEffect(() => {
    let active = true;
    async function restoreSession() {
      try {
        const res = await apiRequest<{
          csrfToken?: string;
          user: UserAccount;
          profile: UserProfile;
          settings: UserSettings;
        }>('/auth/me');
        if (!active) return;
        if (res.csrfToken) setCsrfToken(res.csrfToken);
        setUser(res.user);
        setProfile(res.profile);
        setSettings(res.settings);
      } catch {
        if (!active) return;
        setUser(null);
        setProfile(null);
        setSettings(null);
        await ensureCsrfToken(true);
      } finally {
        if (active) setAuthChecking(false);
      }
    }
    restoreSession();
    return () => {
      active = false;
    };
  }, []);

  const refreshNotifications = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiRequest<{ notifications: AppNotification[] }>('/notifications');
      setNotifications(res.notifications);
    } catch {
      // ignore transient error
    }
  }, [user]);

  useEffect(() => {
    if (user) {
      refreshNotifications();
    }
  }, [user, refreshCounter, refreshNotifications]);

  function handleAuthenticated(payload: {
    csrfToken?: string;
    user: UserAccount;
    profile: UserProfile;
    settings: UserSettings;
  }) {
    if (payload.csrfToken) setCsrfToken(payload.csrfToken);
    setUser(payload.user);
    setProfile(payload.profile);
    setSettings(payload.settings);
    setActivePage('dashboard');
  }

  async function handleSignOut() {
    try {
      const res = await apiRequest<{ ok: boolean; csrfToken?: string }>('/auth/logout', {
        method: 'POST',
      });
      if (res.csrfToken) {
        setCsrfToken(res.csrfToken);
      } else {
        setCsrfToken(null);
      }
    } catch {
      setCsrfToken(null);
      await ensureCsrfToken(true);
    }
    setUser(null);
    setProfile(null);
    setSettings(null);
    setNotifications([]);
    setAssistantOpen(false);
    setActivePage('dashboard');
  }

  async function handleQuickThemeToggle() {
    const nextTheme: ThemeMode = effectiveTheme === 'light' ? 'dark' : 'light';
    if (!user || !settings) {
      setGuestTheme(nextTheme);
      return;
    }
    const optimistic = { ...settings, theme: nextTheme };
    setSettings(optimistic);
    try {
      const updated = await apiRequest<UserSettings>('/settings', {
        method: 'PUT',
        body: optimistic,
      });
      setSettings(updated);
    } catch {
      // keep visual toggle even if offline
    }
  }

  function handleDataChanged() {
    setRefreshCounter((c) => c + 1);
  }

  function handleOpenAssistant(prompt?: string) {
    if (prompt) setAssistantInitialPrompt(prompt);
    setAssistantOpen(true);
  }

  function handleResearchCompany(companyName: string) {
    setResearchTargetCompany(companyName);
    setActivePage('company-research');
  }

  if (authChecking) {
    return (
      <div className="min-h-screen bg-[#F6F7FC] dark:bg-[#0B1020] text-[#182238] dark:text-[#F4F6FF] flex items-center justify-center px-4">
        <div className="flex flex-col items-center gap-3 text-center">
          <div className="w-11 h-11 rounded-2xl cp-btn-primary flex items-center justify-center text-white shadow-sm animate-pulse">
            <Compass className="w-6 h-6" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-semibold tracking-tight">CareerPilot AI</p>
            <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
              Restoring your workspace session...
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (!user || !profile || !settings) {
    return (
      <AuthView
        theme={guestTheme}
        onToggleTheme={handleQuickThemeToggle}
        onAuthenticated={handleAuthenticated}
      />
    );
  }

  return (
    <>
      <AppShell
        activePage={activePage}
        onNavigate={setActivePage}
        user={user}
        profile={profile}
        theme={effectiveTheme}
        onQuickThemeToggle={handleQuickThemeToggle}
        notifications={notifications}
        assistantOpen={assistantOpen}
        onToggleAssistant={() => setAssistantOpen((o) => !o)}
        onSignOut={handleSignOut}
      >
        {activePage === 'dashboard' && (
          <DashboardView
            key={refreshCounter}
            user={user}
            profile={profile}
            settings={settings}
            onNavigate={setActivePage}
            onOpenAssistant={handleOpenAssistant}
          />
        )}

        {activePage === 'jobs' && (
          <SmartJobSearchView
            profile={profile}
            onDataChanged={handleDataChanged}
            onResearchCompany={handleResearchCompany}
          />
        )}

        {activePage === 'resume-analyzer' && (
          <ResumeAnalyzerView profile={profile} onDataChanged={handleDataChanged} />
        )}

        {activePage === 'resume-builder' && (
          <ResumeBuilderView
            profile={profile}
            autoSave={settings.auto_save}
            onDataChanged={handleDataChanged}
          />
        )}

        {activePage === 'company-research' && (
          <CompanyResearchView initialCompany={researchTargetCompany} />
        )}

        {activePage === 'interview-prep' && (
          <InterviewPrepView profile={profile} onDataChanged={handleDataChanged} />
        )}

        {activePage === 'career-roadmap' && (
          <CareerRoadmapView profile={profile} onDataChanged={handleDataChanged} />
        )}

        {activePage === 'job-management' && (
          <JobManagementView onDataChanged={handleDataChanged} />
        )}

        {activePage === 'profile' && (
          <ProfileView
            profile={profile}
            onProfileUpdated={(updated) => {
              setProfile(updated);
              setUser((u) => (u ? { ...u, name: updated.name } : u));
              handleDataChanged();
            }}
          />
        )}

        {activePage === 'settings' && (
          <SettingsView
            settings={settings}
            onSettingsUpdated={setSettings}
            onSignOut={handleSignOut}
          />
        )}
      </AppShell>

      <AssistantDrawer
        open={assistantOpen}
        initialPrompt={assistantInitialPrompt}
        onConsumeInitialPrompt={() => setAssistantInitialPrompt(null)}
        onClose={() => setAssistantOpen(false)}
      />
    </>
  );
}
