import React, { useState } from 'react';
import { Save, Plus, X, Check } from 'lucide-react';
import { apiRequest } from '../lib/api';
import type { UserProfile, WorkMode } from '../types/career';

interface ProfileViewProps {
  profile: UserProfile;
  onProfileUpdated: (updated: UserProfile) => void;
}

export default function ProfileView({ profile, onProfileUpdated }: ProfileViewProps) {
  const [name, setName] = useState(profile.name);
  const [targetRole, setTargetRole] = useState(profile.target_role);
  const [headline, setHeadline] = useState(profile.headline);
  const [education, setEducation] = useState(profile.education);
  const [experienceYears, setExperienceYears] = useState(profile.experience_years);
  const [experienceSummary, setExperienceSummary] = useState(profile.experience_summary);
  const [skills, setSkills] = useState<string[]>(profile.skills);
  const [newSkill, setNewSkill] = useState('');
  const [interests, setInterests] = useState<string[]>(profile.career_interests);
  const [newInterest, setNewInterest] = useState('');
  const [preferredLocation, setPreferredLocation] = useState(profile.preferred_location);
  const [desiredSalary, setDesiredSalary] = useState(profile.desired_salary);
  const [workMode, setWorkMode] = useState<WorkMode>(profile.work_mode || 'Any');

  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function addSkill() {
    const cleaned = newSkill.trim();
    if (!cleaned) return;
    if (!skills.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
      setSkills([...skills, cleaned]);
    }
    setNewSkill('');
  }

  function addInterest() {
    const cleaned = newInterest.trim();
    if (!cleaned) return;
    if (!interests.some((i) => i.toLowerCase() === cleaned.toLowerCase())) {
      setInterests([...interests, cleaned]);
    }
    setNewInterest('');
  }

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setError(null);
    setSaved(false);
    try {
      const updated = await apiRequest<UserProfile>('/profile', {
        method: 'PUT',
        body: {
          name,
          target_role: targetRole,
          headline,
          education,
          experience_years: experienceYears,
          experience_summary: experienceSummary,
          skills,
          career_interests: interests,
          preferred_location: preferredLocation,
          desired_salary: desiredSalary,
          work_mode: workMode,
        },
      });
      onProfileUpdated(updated);
      setSaved(true);
      setTimeout(() => setSaved(false), 3000);
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to save profile.');
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Career Profile</h2>
        <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
          Your skills, education, and job preferences power transparent job match estimates, roadmap generation, and authorized AI assistant guidance.
        </p>
      </div>

      {error && (
        <div className="p-3.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
          {error}
        </div>
      )}

      {saved && (
        <div className="px-4 py-2.5 rounded-xl bg-[#46D6A0]/10 border border-[#46D6A0]/30 text-xs text-[#15803D] dark:text-[#46D6A0] inline-flex items-center gap-1.5">
          <Check className="w-4 h-4" />
          <span>Profile saved to database.</span>
        </div>
      )}

      <form
        onSubmit={handleSave}
        className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-6"
      >
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Full Name
            </label>
            <input
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Account Email
            </label>
            <input
              disabled
              value={profile.email}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#EEF1F8] dark:bg-[#1B2640]/50 border border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0]"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Target Role
            </label>
            <input
              value={targetRole}
              onChange={(e) => setTargetRole(e.target.value)}
              placeholder="e.g., Full-Stack Software Engineer"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Professional Headline
            </label>
            <input
              value={headline}
              onChange={(e) => setHeadline(e.target.value)}
              placeholder="e.g., CS Senior building web apps and ML systems"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Education
            </label>
            <input
              value={education}
              onChange={(e) => setEducation(e.target.value)}
              placeholder="e.g., B.S. Computer Science, State University (2026)"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Experience Level / Years
            </label>
            <input
              value={experienceYears}
              onChange={(e) => setExperienceYears(e.target.value)}
              placeholder="e.g., Student / Fresh Grad / 3 years"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Preferred Location
            </label>
            <input
              value={preferredLocation}
              onChange={(e) => setPreferredLocation(e.target.value)}
              placeholder="e.g., San Francisco, Remote US, London"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Desired Salary
            </label>
            <input
              value={desiredSalary}
              onChange={(e) => setDesiredSalary(e.target.value)}
              placeholder="e.g., $95,000 – $120,000"
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
              Preferred Work Mode
            </label>
            <select
              value={workMode}
              onChange={(e) => setWorkMode(e.target.value as WorkMode)}
              className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            >
              <option value="Any">Any Work Mode</option>
              <option value="Remote">Remote</option>
              <option value="Hybrid">Hybrid</option>
              <option value="Onsite">Onsite</option>
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
            Experience Summary
          </label>
          <textarea
            rows={3}
            value={experienceSummary}
            onChange={(e) => setExperienceSummary(e.target.value)}
            placeholder="Briefly summarize your internships, projects, or professional experience..."
            className="w-full px-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
          />
        </div>

        {/* Skills */}
        <div className="space-y-2.5 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
          <label className="block text-xs font-semibold">Core Skills</label>
          <div className="flex gap-2">
            <input
              value={newSkill}
              onChange={(e) => setNewSkill(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addSkill();
                }
              }}
              placeholder="Add a skill (e.g., Python, TypeScript, SQL, Docker)"
              className="flex-1 px-3.5 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
            <button
              type="button"
              onClick={addSkill}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
          {skills.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {skills.map((sk) => (
                <button
                  key={sk}
                  type="button"
                  onClick={() => setSkills(skills.filter((s) => s !== sk))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 hover:border-[#FF7185]/50 cursor-pointer"
                  title="Click to remove"
                >
                  <span>{sk}</span>
                  <X className="w-3 h-3 text-[#66758D] dark:text-[#9AA8C0]" />
                </button>
              ))}
            </div>
          )}
        </div>

        {/* Career Interests */}
        <div className="space-y-2.5 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
          <label className="block text-xs font-semibold">Career Interests & Domains</label>
          <div className="flex gap-2">
            <input
              value={newInterest}
              onChange={(e) => setNewInterest(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  addInterest();
                }
              }}
              placeholder="Add an interest (e.g., AI Engineering, FinTech, Cloud Infrastructure)"
              className="flex-1 px-3.5 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
            />
            <button
              type="button"
              onClick={addInterest}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          </div>
          {interests.length > 0 && (
            <div className="flex flex-wrap gap-2 pt-1">
              {interests.map((item) => (
                <button
                  key={item}
                  type="button"
                  onClick={() => setInterests(interests.filter((i) => i !== item))}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 hover:border-[#FF7185]/50 cursor-pointer"
                  title="Click to remove"
                >
                  <span>{item}</span>
                  <X className="w-3 h-3 text-[#66758D] dark:text-[#9AA8C0]" />
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="pt-2 flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>{saving ? 'Saving...' : 'Save Career Profile'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
