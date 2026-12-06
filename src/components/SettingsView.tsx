import React, { useEffect, useState } from 'react';
import {
  Check,
  Download,
  Trash2,
  Shield,
  Lock,
  LogOut,
} from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { FontSizeMode, ProviderStatus, ThemeMode, UserSettings } from '../types/career';

interface SettingsViewProps {
  settings: UserSettings;
  onSettingsUpdated: (next: UserSettings) => void;
  onSignOut: () => void;
}

export default function SettingsView({
  settings,
  onSettingsUpdated,
  onSignOut,
}: SettingsViewProps) {
  const [local, setLocal] = useState<UserSettings>(settings);
  const [providers, setProviders] = useState<ProviderStatus | null>(null);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [deletePassword, setDeletePassword] = useState('');
  const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

  useEffect(() => {
    setLocal(settings);
  }, [settings]);

  useEffect(() => {
    apiRequest<ProviderStatus>('/providers/status')
      .then(setProviders)
      .catch(() => {});
  }, []);

  async function savePartial(patch: Partial<UserSettings>) {
    const merged = { ...local, ...patch };
    setLocal(merged);
    setSaving(true);
    setError(null);
    try {
      const updated = await apiRequest<UserSettings>('/settings', {
        method: 'PUT',
        body: merged,
      });
      onSettingsUpdated(updated);
      setMessage('Preferences saved.');
      setTimeout(() => setMessage(null), 2200);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save settings.');
    } finally {
      setSaving(false);
    }
  }

  async function handleExportData() {
    setError(null);
    try {
      const payload = await apiRequest<Record<string, unknown>>('/export-data');
      const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `careerpilot-export-${new Date().toISOString().slice(0, 10)}.json`;
      a.click();
      URL.revokeObjectURL(url);
      setMessage('Account data exported as JSON.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to export data.');
    }
  }

  async function handleClearAssistant() {
    try {
      await apiRequest('/assistant/messages', { method: 'DELETE' });
      setMessage('AI Career Assistant conversation history cleared.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to clear chat history.');
    }
  }

  async function handleChangePassword(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setMessage(null);
    try {
      await apiRequest('/auth/change-password', {
        method: 'POST',
        body: { current_password: currentPassword, new_password: newPassword },
      });
      setCurrentPassword('');
      setNewPassword('');
      setMessage('Password updated successfully.');
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to change password.');
    }
  }

  async function handleDeleteAccount(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    try {
      await apiRequest('/auth/account', {
        method: 'DELETE',
        body: { password: deletePassword },
      });
      onSignOut();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Could not delete account.');
    }
  }

  const ToggleRow = ({
    label,
    description,
    checked,
    onChange,
  }: {
    label: string;
    description: string;
    checked: boolean;
    onChange: (val: boolean) => void;
  }) => (
    <div className="flex items-center justify-between gap-4 py-3">
      <div>
        <p className="text-sm font-medium">{label}</p>
        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">{description}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        onClick={() => onChange(!checked)}
        className={`w-11 h-6 rounded-full transition-colors p-0.5 shrink-0 cursor-pointer ${
          checked ? 'bg-[#7865F5]' : 'bg-[#CBD5E1] dark:bg-[#1B2640]'
        }`}
      >
        <span
          className={`block w-5 h-5 rounded-full bg-white shadow-xs transition-transform ${
            checked ? 'translate-x-5' : 'translate-x-0'
          }`}
        />
      </button>
    </div>
  );

  return (
    <div className="max-w-4xl space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Settings</h2>
          <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
            Configure appearance, dashboard preferences, notifications, AI context privacy, and account security.
          </p>
        </div>
        {saving && <span className="text-xs text-[#66758D] dark:text-[#9AA8C0]">Saving...</span>}
      </div>

      {message && (
        <div className="px-4 py-2.5 rounded-xl bg-[#46D6A0]/10 border border-[#46D6A0]/30 text-xs text-[#15803D] dark:text-[#46D6A0] inline-flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          <span>{message}</span>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
          {error}
        </div>
      )}

      {/* Appearance & Dashboard */}
      <section className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
        <h3 className="text-sm font-bold">Appearance & Dashboard Preferences</h3>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0]">
              Color Theme
            </label>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
              {(['dark', 'light', 'system'] as ThemeMode[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  onClick={() => savePartial({ theme: t })}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    local.theme === t
                      ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                      : 'text-[#66758D] dark:text-[#9AA8C0]'
                  }`}
                >
                  {t}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0]">
              Typography Scale
            </label>
            <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640]">
              {(['compact', 'default', 'comfortable'] as FontSizeMode[]).map((f) => (
                <button
                  key={f}
                  type="button"
                  onClick={() => savePartial({ font_size: f })}
                  className={`flex-1 py-2 rounded-lg text-xs font-semibold capitalize cursor-pointer ${
                    local.font_size === f
                      ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                      : 'text-[#66758D] dark:text-[#9AA8C0]'
                  }`}
                >
                  {f}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="divide-y divide-[#E5E9F2] dark:divide-white/10 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
          <ToggleRow
            label="Auto-Save in Resume Builder"
            description="Automatically save edits to existing resume versions after brief pauses."
            checked={local.auto_save}
            onChange={(v) => savePartial({ auto_save: v })}
          />
          <ToggleRow
            label="Show Dashboard Analytics Charts"
            description="Display weekly activity, application status distribution, and trend visualizations."
            checked={local.dashboard_show_charts}
            onChange={(v) => savePartial({ dashboard_show_charts: v })}
          />
          <ToggleRow
            label="Show AI Career Insights on Dashboard"
            description="Surface skill gaps and recommended next actions derived from your saved records."
            checked={local.dashboard_show_insights}
            onChange={(v) => savePartial({ dashboard_show_insights: v })}
          />
          <ToggleRow
            label="Show Recent Activity Panels"
            description="Show recent saved jobs, applications, upcoming interviews, and latest resume analysis."
            checked={local.dashboard_show_activity}
            onChange={(v) => savePartial({ dashboard_show_activity: v })}
          />
        </div>
      </section>

      {/* Notifications */}
      <section className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 divide-y divide-[#E5E9F2] dark:divide-white/10">
        <h3 className="text-sm font-bold pb-3">Notifications</h3>
        <ToggleRow
          label="Interview Reminders"
          description="Highlight upcoming interviews within the next 7 days in your notifications popover."
          checked={local.notify_interviews}
          onChange={(v) => savePartial({ notify_interviews: v })}
        />
        <ToggleRow
          label="Follow-Up Alerts"
          description="Alert when an active application reaches its scheduled follow-up date."
          checked={local.notify_followups}
          onChange={(v) => savePartial({ notify_followups: v })}
        />
        <ToggleRow
          label="Weekly Progress Digest"
          description="Keep weekly summary insights highlighted on your workspace."
          checked={local.notify_weekly_digest}
          onChange={(v) => savePartial({ notify_weekly_digest: v })}
        />
      </section>

      {/* Privacy & AI Context Permissions */}
      <section className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4">
        <div className="flex items-center gap-2">
          <Shield className="w-4 h-4 text-[#6653E8] dark:text-[#38D9F5]" />
          <h3 className="text-sm font-bold">Privacy & AI Context Permissions</h3>
        </div>
        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
          Control which of your stored career records the persistent AI Career Assistant is permitted to reference.
        </p>

        <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
          <ToggleRow
            label="Share Career Profile with AI Assistant"
            description="Target role, skills, education, and work preferences."
            checked={local.ai_use_profile}
            onChange={(v) => savePartial({ ai_use_profile: v })}
          />
          <ToggleRow
            label="Share Latest Resume Analysis with AI Assistant"
            description="Overall score, ATS score, and missing keywords."
            checked={local.ai_use_resumes}
            onChange={(v) => savePartial({ ai_use_resumes: v })}
          />
          <ToggleRow
            label="Share Active Career Roadmap with AI Assistant"
            description="Target roadmap role and upcoming learning milestones."
            checked={local.ai_use_roadmaps}
            onChange={(v) => savePartial({ ai_use_roadmaps: v })}
          />
          <ToggleRow
            label="Share Application Pipeline with AI Assistant"
            description="Recent tracked roles, statuses, and scheduled interview dates."
            checked={local.ai_use_applications}
            onChange={(v) => savePartial({ ai_use_applications: v })}
          />
        </div>

        <div className="pt-3 border-t border-[#E5E9F2] dark:border-white/10 flex flex-wrap gap-3">
          <button
            type="button"
            onClick={handleExportData}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export My Data (JSON)</span>
          </button>
          <button
            type="button"
            onClick={handleClearAssistant}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-[#D63354] dark:text-[#FF7185] bg-[#FF7185]/10 cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" />
            <span>Clear AI Chat History</span>
          </button>
        </div>
      </section>

      {/* Server Integration Status (Read-Only) */}
      {providers && (
        <section className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
          <h3 className="text-sm font-bold">Configured Server Integrations</h3>
          <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
            API credentials are managed strictly via server environment secrets and never exposed to the browser.
          </p>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1 text-xs">
            {[
              ['Google Gemini', providers.gemini],
              ['Groq Fast LLM', providers.groq],
              ['Adzuna Jobs', providers.adzuna],
              ['SerpAPI Search', providers.serpapi],
            ].map(([name, active]) => (
              <div key={String(name)} className="p-3 rounded-xl bg-[#F6F7FC] dark:bg-[#1B2640]">
                <p className="font-semibold">{name}</p>
                <p
                  className={`mt-1 text-[11px] font-medium ${
                    active ? 'text-[#15803D] dark:text-[#46D6A0]' : 'text-[#66758D] dark:text-[#9AA8C0]'
                  }`}
                >
                  {active ? 'Active' : 'Optional / Not set'}
                </p>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Account Management */}
      <section className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
        <div className="flex items-center gap-2">
          <Lock className="w-4 h-4 text-[#6653E8] dark:text-[#A78BFA]" />
          <h3 className="text-sm font-bold">Account Security</h3>
        </div>

        <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Current Password
            </label>
            <input
              type="password"
              required
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              New Password (min 8 chars)
            </label>
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <button
            type="submit"
            className="px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary cursor-pointer"
          >
            Update Password
          </button>
        </form>

        <div className="pt-4 border-t border-[#E5E9F2] dark:border-white/10 flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={onSignOut}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>

          {!showDeleteConfirm ? (
            <button
              type="button"
              onClick={() => setShowDeleteConfirm(true)}
              className="text-xs font-semibold text-[#D63354] dark:text-[#FF7185] hover:underline cursor-pointer"
            >
              Delete Account & All Data
            </button>
          ) : (
            <form onSubmit={handleDeleteAccount} className="flex flex-wrap items-center gap-2">
              <input
                type="password"
                required
                value={deletePassword}
                onChange={(e) => setDeletePassword(e.target.value)}
                placeholder="Confirm password to delete"
                className="px-3 py-1.5 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#FF7185]/40"
              />
              <button
                type="submit"
                className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#FF7185] text-white cursor-pointer"
              >
                Confirm Delete
              </button>
              <button
                type="button"
                onClick={() => setShowDeleteConfirm(false)}
                className="text-xs text-[#66758D] cursor-pointer"
              >
                Cancel
              </button>
            </form>
          )}
        </div>
      </section>
    </div>
  );
}
