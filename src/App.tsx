import React, { useCallback, useEffect, useState } from 'react';
import { apiRequest, setAuthToken } from './lib/api';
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
    token: string;
    user: UserAccount;
    profile: UserProfile;
    settings: UserSettings;
  }) {
    setAuthToken(payload.token);
    setUser(payload.user);
    setProfile(payload.profile);
    setSettings(payload.settings);
    setActivePage('dashboard');
  }

  async function handleSignOut() {
    try {
      await apiRequest('/auth/logout', { method: 'POST' });
    } catch {
      // ignore if session already ended
    }
    setAuthToken(null);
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
