import React, { useEffect, useMemo, useState } from 'react';
import {
  Search,
  MapPin,
  Bookmark,
  BookmarkCheck,
  ExternalLink,
  CheckCircle2,
  SlidersHorizontal,
  X,
  Info,
  Building2,
  RotateCcw,
  Plus,
  AlertCircle,
} from 'lucide-react';
import { apiRequest, isSafeExternalUrl } from '../lib/api';
import {
  EMPLOYMENT_TYPE_OPTIONS,
  EXPERIENCE_LEVEL_OPTIONS,
  INITIAL_JOB_FILTERS,
  POSTED_DATE_OPTIONS,
  WORK_MODE_OPTIONS,
  countActiveFilterCategories,
  filterJobListings,
  getActiveFilterChips,
  mergeUniqueSkills,
  parseSkillTerms,
  type ActiveFilterChip,
  type JobFilterState,
} from '../lib/jobFilters';
import type { JobListing, SavedJob, UserProfile } from '../types/career';

interface SmartJobSearchViewProps {
  profile: UserProfile;
  onDataChanged: () => void;
  onResearchCompany: (companyName: string) => void;
}

export default function SmartJobSearchView({
  profile,
  onDataChanged,
  onResearchCompany,
}: SmartJobSearchViewProps) {
  const [tab, setTab] = useState<'discover' | 'saved'>('discover');
  const [query, setQuery] = useState(profile.target_role || 'Software Engineer');
  const [location, setLocation] = useState(profile.preferred_location || '');
  const [filters, setFilters] = useState<JobFilterState>(INITIAL_JOB_FILTERS);
  const [skillInput, setSkillInput] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [providersUsed, setProvidersUsed] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<JobListing | SavedJob | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  const filteredJobs = useMemo(
    () => filterJobListings(jobs, filters, skillInput),
    [jobs, filters, skillInput]
  );

  const activeChips = useMemo(
    () => getActiveFilterChips(filters, skillInput),
    [filters, skillInput]
  );

  const activeCategoryCount = useMemo(
    () => countActiveFilterCategories(filters, skillInput),
    [filters, skillInput]
  );

  const hasActiveFilters = activeChips.length > 0;

  async function runSearch(e?: React.FormEvent, overrides?: { q?: string; loc?: string }) {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    const searchQ = (overrides?.q ?? query).trim();
    const searchLoc = (overrides?.loc ?? location).trim();
    try {
      const qs = new URLSearchParams();
      if (searchQ) qs.set('q', searchQ);
      if (searchLoc) qs.set('location', searchLoc);

      const res = await apiRequest<{
        jobs: JobListing[];
        providers_used: string[];
        notice: string | null;
      }>(`/jobs/search?${qs.toString()}`);

      setJobs(res.jobs);
      setProvidersUsed(res.providers_used);
      setNotice(res.notice);
      onDataChanged();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to fetch job listings.');
    } finally {
      setLoading(false);
    }
  }

  function toggleCategoryOption(
    field: 'workModes' | 'employmentTypes' | 'experienceLevels',
    value: string
  ) {
    setFilters((prev) => {
      const exists = prev[field].includes(value);
      return {
        ...prev,
        [field]: exists ? prev[field].filter((item) => item !== value) : [...prev[field], value],
      };
    });
  }

  function commitSkillInput() {
    const terms = parseSkillTerms(skillInput);
    if (terms.length === 0) return;
    setFilters((prev) => ({
      ...prev,
      skills: mergeUniqueSkills(prev.skills, terms),
    }));
    setSkillInput('');
  }

  function removeFilterChip(chip: ActiveFilterChip) {
    switch (chip.category) {
      case 'workMode':
        setFilters((prev) => ({
          ...prev,
          workModes: prev.workModes.filter((m) => m !== chip.value),
        }));
        break;
      case 'employmentType':
        setFilters((prev) => ({
          ...prev,
          employmentTypes: prev.employmentTypes.filter((t) => t !== chip.value),
        }));
        break;
      case 'experienceLevel':
        setFilters((prev) => ({
          ...prev,
          experienceLevels: prev.experienceLevels.filter((l) => l !== chip.value),
        }));
        break;
      case 'minSalary':
        setFilters((prev) => ({ ...prev, minSalary: '' }));
        break;
      case 'postedWithinDays':
        setFilters((prev) => ({ ...prev, postedWithinDays: '' }));
        break;
      case 'skill':
        if (chip.fromPendingInput) {
          const remaining = parseSkillTerms(skillInput).filter(
            (term) => term.toLowerCase() !== chip.value.toLowerCase()
          );
          setSkillInput(remaining.join(', '));
        } else {
          setFilters((prev) => ({
            ...prev,
            skills: prev.skills.filter((s) => s.toLowerCase() !== chip.value.toLowerCase()),
          }));
        }
        break;
    }
  }

  function clearAllFilters() {
    setFilters((prev) => ({ ...INITIAL_JOB_FILTERS, matchMode: prev.matchMode }));
    setSkillInput('');
  }

  async function loadSavedJobs() {
    try {
      const res = await apiRequest<{ jobs: SavedJob[] }>('/jobs/saved');
      setSavedJobs(res.jobs);
    } catch {
      // handled silently on secondary tab
    }
  }

  useEffect(() => {
    runSearch();
    loadSavedJobs();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function toggleSaveJob(job: JobListing) {
    try {
      if (job.is_saved) {
        await apiRequest(`/jobs/saved/${encodeURIComponent(job.external_id)}`, { method: 'DELETE' });
        setJobs((prev) =>
          prev.map((j) => (j.external_id === job.external_id ? { ...j, is_saved: false } : j))
        );
        setActionMessage(`Removed "${job.title}" from saved jobs.`);
      } else {
        await apiRequest('/jobs/saved', {
          method: 'POST',
          body: {
            external_id: job.external_id,
            title: job.title,
            company: job.company,
            location: job.location,
            salary_text: job.salary_text,
            work_mode: job.work_mode,
            employment_type: job.employment_type,
            skills: job.skills,
            posted_date: job.posted_date,
            apply_url: job.apply_url,
            description: job.description,
            source: job.source,
          },
        });
        setJobs((prev) =>
          prev.map((j) => (j.external_id === job.external_id ? { ...j, is_saved: true } : j))
        );
        setActionMessage(`Saved "${job.title}" at ${job.company}.`);
      }
      await loadSavedJobs();
      onDataChanged();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to update saved job.');
    }
  }

  async function removeSavedJob(id: number) {
    try {
      const target = savedJobs.find((s) => s.id === id);
      await apiRequest(`/jobs/saved/${id}`, { method: 'DELETE' });
      setSavedJobs((prev) => prev.filter((j) => j.id !== id));
      if (target) {
        setJobs((prev) =>
          prev.map((j) => (j.external_id === target.external_id ? { ...j, is_saved: false } : j))
        );
      }
      onDataChanged();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Could not remove saved job.');
    }
  }

  async function markAsApplied(job: {
    external_id: string;
    title: string;
    company: string;
    location: string;
    salary_text: string | null;
    work_mode: string;
    apply_url: string;
    description: string;
  }) {
    try {
      await apiRequest('/applications', {
        method: 'POST',
        body: {
          external_id: job.external_id,
          company: job.company,
          role_title: job.title,
          location: job.location,
          salary: job.salary_text ?? '',
          work_mode: job.work_mode,
          status: 'Applied',
          application_date: new Date().toISOString().slice(0, 10),
          apply_url: job.apply_url,
          job_description: job.description,
        },
      });
      setJobs((prev) =>
        prev.map((j) => (j.external_id === job.external_id ? { ...j, is_applied: true } : j))
      );
      setActionMessage(`Added "${job.title}" at ${job.company} to Job Management as Applied.`);
      onDataChanged();
    } catch (err: unknown) {
      setActionError(err instanceof Error ? err.message : 'Failed to record application.');
    }
  }

  return (
    <div className="space-y-6">
      {/* Mode Switch & Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold tracking-tight">Smart Job Search</h2>
          <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
            Real live job listings with transparent, profile-based skill match estimates.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setTab('discover')}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'discover'
                ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                : 'text-[#66758D] dark:text-[#9AA8C0]'
            }`}
          >
            Discover ({filteredJobs.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setTab('saved');
              loadSavedJobs();
            }}
            className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
              tab === 'saved'
                ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                : 'text-[#66758D] dark:text-[#9AA8C0]'
            }`}
          >
            Saved Jobs ({savedJobs.length})
          </button>
        </div>
      </div>

      {actionMessage && (
        <div className="px-4 py-2.5 rounded-xl bg-[#46D6A0]/10 border border-[#46D6A0]/30 text-xs text-[#15803D] dark:text-[#46D6A0] flex items-center justify-between gap-3">
          <span>{actionMessage}</span>
          <button type="button" onClick={() => setActionMessage(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {actionError && (
        <div
          role="alert"
          className="px-4 py-2.5 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185] flex items-center justify-between gap-3"
        >
          <span>{actionError}</span>
          <button type="button" onClick={() => setActionError(null)} className="cursor-pointer">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {tab === 'discover' ? (
        <>
          {/* Search & Filter Bar */}
          <form
            onSubmit={runSearch}
            className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-4"
          >
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Job title, company, skills, or keywords"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                />
              </div>
              <div className="md:col-span-4 relative">
                <MapPin className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  placeholder="Location (e.g., Remote, USA, Berlin)"
                  className="w-full pl-10 pr-3.5 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
                />
              </div>
              <div className="md:col-span-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setShowFilters((s) => !s)}
                  aria-expanded={showFilters}
                  className={`px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap border transition-colors ${
                    hasActiveFilters || showFilters
                      ? 'bg-[#6653E8]/10 dark:bg-[#7865F5]/20 border-[#6653E8]/40 dark:border-[#7865F5]/50 text-[#6653E8] dark:text-[#A78BFA]'
                      : 'bg-[#EEF1F8] dark:bg-[#1B2640] border-transparent text-[#182238] dark:text-[#F4F6FF]'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>{hasActiveFilters ? `Filters (${activeChips.length})` : 'Filters'}</span>
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="flex-1 px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 cursor-pointer whitespace-nowrap"
                >
                  {loading ? 'Searching...' : 'Search'}
                </button>
              </div>
            </div>

            {showFilters && (
              <div className="pt-3.5 border-t border-[#E5E9F2] dark:border-white/10 space-y-4">
                {/* Multi-select Categories (OR within each category) */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0]">
                        Work Mode
                      </span>
                      {filters.workModes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFilters((prev) => ({ ...prev, workModes: [] }))}
                          className="text-[11px] text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                        >
                          Any
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {WORK_MODE_OPTIONS.map((mode) => {
                        const selected = filters.workModes.includes(mode);
                        return (
                          <button
                            key={mode}
                            type="button"
                            onClick={() => toggleCategoryOption('workModes', mode)}
                            aria-pressed={selected}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#6653E8] dark:bg-[#7865F5] border-[#6653E8] dark:border-[#7865F5] text-white'
                                : 'bg-[#F6F7FC] dark:bg-[#1B2640] border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF]'
                            }`}
                          >
                            {mode}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0]">
                        Employment Type
                      </span>
                      {filters.employmentTypes.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFilters((prev) => ({ ...prev, employmentTypes: [] }))}
                          className="text-[11px] text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                        >
                          Any
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {EMPLOYMENT_TYPE_OPTIONS.map((type) => {
                        const selected = filters.employmentTypes.includes(type);
                        return (
                          <button
                            key={type}
                            type="button"
                            onClick={() => toggleCategoryOption('employmentTypes', type)}
                            aria-pressed={selected}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#6653E8] dark:bg-[#7865F5] border-[#6653E8] dark:border-[#7865F5] text-white'
                                : 'bg-[#F6F7FC] dark:bg-[#1B2640] border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF]'
                            }`}
                          >
                            {type}
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0]">
                        Experience Level
                      </span>
                      {filters.experienceLevels.length > 0 && (
                        <button
                          type="button"
                          onClick={() => setFilters((prev) => ({ ...prev, experienceLevels: [] }))}
                          className="text-[11px] text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer"
                        >
                          Any
                        </button>
                      )}
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {EXPERIENCE_LEVEL_OPTIONS.map((level) => {
                        const selected = filters.experienceLevels.includes(level);
                        return (
                          <button
                            key={level}
                            type="button"
                            onClick={() => toggleCategoryOption('experienceLevels', level)}
                            aria-pressed={selected}
                            className={`px-2.5 py-1.5 rounded-lg text-xs font-medium border transition-colors cursor-pointer ${
                              selected
                                ? 'bg-[#6653E8] dark:bg-[#7865F5] border-[#6653E8] dark:border-[#7865F5] text-white'
                                : 'bg-[#F6F7FC] dark:bg-[#1B2640] border-[#E5E9F2] dark:border-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF]'
                            }`}
                          >
                            {level}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Numeric / Skill / Date / Match Mode Row */}
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-1">
                  <div>
                    <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Min Salary (USD)
                    </label>
                    <input
                      type="number"
                      min={0}
                      step={5000}
                      value={filters.minSalary}
                      onChange={(e) => setFilters((prev) => ({ ...prev, minSalary: e.target.value }))}
                      placeholder="e.g. 80000"
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Required Skills
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        value={skillInput}
                        onChange={(e) => setSkillInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            commitSkillInput();
                          }
                        }}
                        placeholder="e.g. Python, React"
                        className="w-full min-w-0 px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                      />
                      <button
                        type="button"
                        onClick={commitSkillInput}
                        disabled={!skillInput.trim()}
                        aria-label="Add skill filter"
                        title="Add skill filter"
                        className="p-2 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 text-[#182238] dark:text-[#F4F6FF] disabled:opacity-40 cursor-pointer shrink-0"
                      >
                        <Plus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Posted Date
                    </label>
                    <select
                      value={filters.postedWithinDays}
                      onChange={(e) =>
                        setFilters((prev) => ({ ...prev, postedWithinDays: e.target.value }))
                      }
                      className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                    >
                      <option value="">Any time</option>
                      {POSTED_DATE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Category Matching
                    </label>
                    <div
                      className="flex items-center gap-1 p-0.5 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                      role="group"
                      aria-label="Filter matching mode"
                    >
                      <button
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, matchMode: 'all' }))}
                        aria-pressed={filters.matchMode === 'all'}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filters.matchMode === 'all'
                            ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                            : 'text-[#66758D] dark:text-[#9AA8C0]'
                        }`}
                      >
                        Match All
                      </button>
                      <button
                        type="button"
                        onClick={() => setFilters((prev) => ({ ...prev, matchMode: 'any' }))}
                        aria-pressed={filters.matchMode === 'any'}
                        className={`flex-1 py-1.5 px-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                          filters.matchMode === 'any'
                            ? 'bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] shadow-xs'
                            : 'text-[#66758D] dark:text-[#9AA8C0]'
                        }`}
                      >
                        Match Any
                      </button>
                    </div>
                  </div>
                </div>

                {/* Filter Panel Footer */}
                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E9F2] dark:border-white/10 text-[11px] text-[#66758D] dark:text-[#9AA8C0]">
                  <span>
                    {filters.matchMode === 'all'
                      ? 'Multiple selections inside a category match any of them; separate categories must all match.'
                      : 'Showing live jobs that match at least one active filter category.'}
                  </span>
                  {hasActiveFilters && (
                    <button
                      type="button"
                      onClick={clearAllFilters}
                      className="inline-flex items-center gap-1 text-xs font-semibold text-[#D63354] dark:text-[#FF7185] hover:underline cursor-pointer"
                    >
                      <RotateCcw className="w-3 h-3" />
                      <span>Clear All Filters</span>
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* Active Filters Summary Strip (always visible when filters are active) */}
            {hasActiveFilters && (
              <div className="pt-3 border-t border-[#E5E9F2] dark:border-white/10 flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-[#66758D] dark:text-[#9AA8C0] mr-0.5">
                  Active filters{filters.matchMode === 'any' ? ' (Match Any)' : ''}:
                </span>
                {activeChips.map((chip) => (
                  <span
                    key={chip.id}
                    className="inline-flex items-center gap-1.5 pl-2.5 pr-1.5 py-1 rounded-lg text-xs bg-[#EEF1F8] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 text-[#182238] dark:text-[#F4F6FF]"
                  >
                    <span className="text-[#66758D] dark:text-[#9AA8C0]">{chip.categoryLabel}:</span>
                    <span className="font-medium">{chip.displayLabel}</span>
                    <button
                      type="button"
                      onClick={() => removeFilterChip(chip)}
                      aria-label={`Remove ${chip.categoryLabel} filter ${chip.displayLabel}`}
                      className="p-0.5 rounded hover:bg-black/10 dark:hover:bg-white/10 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF] cursor-pointer"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </span>
                ))}
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] hover:underline cursor-pointer whitespace-nowrap"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Clear All Filters</span>
                </button>
              </div>
            )}
          </form>

          {/* Source & Provider Notice */}
          {!error && (notice || providersUsed.length > 0) && (
            <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#66758D] dark:text-[#9AA8C0]">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 text-[#38D9F5] shrink-0 mt-0.5" />
                <span>{notice || `Live results retrieved from: ${providersUsed.join(', ')}.`}</span>
              </div>
              {providersUsed.length > 0 && (
                <span className="font-mono tabular-nums shrink-0 text-[#182238] dark:text-[#F4F6FF]">
                  {hasActiveFilters
                    ? `${filteredJobs.length} of ${jobs.length} live roles`
                    : `${jobs.length} live roles`}{' '}
                  · {providersUsed.join(' / ')}
                </span>
              )}
            </div>
          )}

          {/* Mutually Exclusive Results States: Loading | API Error | Empty API Results | Filtered Empty | Results */}
          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-48 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                />
              ))}
            </div>
          ) : error ? (
            <div
              role="alert"
              className="p-6 sm:p-8 rounded-2xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-center space-y-3"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FF7185]/15 text-[#D63354] dark:text-[#FF7185] mx-auto flex items-center justify-center">
                <AlertCircle className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[#D63354] dark:text-[#FF7185]">
                  Unable to load job listings
                </p>
                <p className="text-xs text-[#D63354]/90 dark:text-[#FF7185]/90 max-w-md mx-auto">
                  {error}
                </p>
              </div>
              <button
                type="button"
                onClick={() => runSearch()}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-white dark:bg-[#131B2E] border border-[#FF7185]/30 text-[#182238] dark:text-[#F4F6FF] hover:opacity-90 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Try Again</span>
              </button>
            </div>
          ) : jobs.length === 0 ? (
            <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-3">
              <div className="w-10 h-10 rounded-xl bg-[#EEF1F8] dark:bg-[#1B2640] text-[#66758D] dark:text-[#9AA8C0] mx-auto flex items-center justify-center">
                <Search className="w-5 h-5" />
              </div>
              <div className="space-y-1">
                <p className="text-sm font-semibold">No live job listings found for this search</p>
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                  The job providers returned no listings for your current title or location. Try a broader job title or remove the location filter.
                </p>
              </div>
              {location.trim() && (
                <div className="pt-1">
                  <button
                    type="button"
                    onClick={() => {
                      setLocation('');
                      runSearch(undefined, { loc: '' });
                    }}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] text-[#182238] dark:text-[#F4F6FF] hover:opacity-90 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>Clear Location & Search Again</span>
                  </button>
                </div>
              )}
            </div>
          ) : filteredJobs.length === 0 ? (
            <div className="p-8 sm:p-10 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-4">
              <div className="w-10 h-10 rounded-xl bg-[#6653E8]/10 dark:bg-[#7865F5]/15 text-[#6653E8] dark:text-[#A78BFA] mx-auto flex items-center justify-center">
                <SlidersHorizontal className="w-5 h-5" />
              </div>
              <div className="space-y-1.5">
                <p className="text-sm font-semibold">
                  {filters.matchMode === 'all'
                    ? 'No jobs match all your selected filters. Try adjusting or removing some filters.'
                    : 'No jobs match any of your selected filters. Try adjusting or clearing your filters.'}
                </p>
                <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                  {jobs.length} live {jobs.length === 1 ? 'role was' : 'roles were'} found for this search before filters were applied. Remove an individual filter below or reset all filters.
                </p>
              </div>

              {activeChips.length > 0 && (
                <div className="flex flex-wrap items-center justify-center gap-2 max-w-2xl mx-auto pt-1">
                  {activeChips.map((chip) => (
                    <button
                      key={chip.id}
                      type="button"
                      onClick={() => removeFilterChip(chip)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs bg-[#EEF1F8] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 text-[#182238] dark:text-[#F4F6FF] hover:border-[#FF7185]/50 cursor-pointer"
                      title={`Remove ${chip.categoryLabel}: ${chip.displayLabel}`}
                    >
                      <span className="text-[#66758D] dark:text-[#9AA8C0]">{chip.categoryLabel}:</span>
                      <span className="font-medium">{chip.displayLabel}</span>
                      <X className="w-3 h-3 text-[#66758D] dark:text-[#9AA8C0]" />
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                <button
                  type="button"
                  onClick={clearAllFilters}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary hover:opacity-95 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Clear All Filters</span>
                </button>
                {filters.matchMode === 'all' && activeCategoryCount >= 2 && (
                  <button
                    type="button"
                    onClick={() => setFilters((prev) => ({ ...prev, matchMode: 'any' }))}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] text-[#182238] dark:text-[#F4F6FF] hover:opacity-90 cursor-pointer"
                  >
                    <span>Switch to Match Any</span>
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredJobs.map((job) => (
                <article
                  key={job.external_id}
                  className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 flex flex-col justify-between gap-4 hover:border-[#7865F5]/40 transition-colors"
                >
                  <div className="space-y-2.5">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-base font-bold leading-snug">{job.title}</h3>
                        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] mt-0.5">
                          <span className="font-semibold text-[#182238] dark:text-[#F4F6FF]">{job.company}</span>
                          {' · '}
                          {job.location}
                        </p>
                      </div>

                      {job.match_estimate && job.match_estimate.score > 0 && (
                        <div className="text-right shrink-0">
                          <p className="font-mono tabular-nums text-sm font-bold text-[#15803D] dark:text-[#46D6A0]">
                            ~{job.match_estimate.score}%
                          </p>
                          <p className="text-[10px] text-[#66758D] dark:text-[#9AA8C0]">Est. match</p>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#66758D] dark:text-[#9AA8C0]">
                      <span>{job.work_mode || 'Unspecified mode'}</span>
                      <span aria-hidden="true">·</span>
                      <span>{job.employment_type || 'Full-Time'}</span>
                      {job.salary_text && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums text-[#182238] dark:text-[#F4F6FF]">
                            {job.salary_text}
                          </span>
                        </>
                      )}
                      {job.posted_date && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="font-mono tabular-nums">Posted {job.posted_date}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span>{job.source}</span>
                    </div>

                    {job.skills.length > 0 && (
                      <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] line-clamp-1">
                        <span className="font-medium text-[#182238] dark:text-[#F4F6FF]">Skills: </span>
                        {job.skills.join(', ')}
                      </p>
                    )}

                    {job.match_estimate && (
                      <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10 space-y-1 text-xs">
                        <p className="text-[#66758D] dark:text-[#9AA8C0]">
                          <span className="font-medium text-[#6653E8] dark:text-[#A78BFA]">
                            {job.match_estimate.label}:{' '}
                          </span>
                          {job.match_estimate.explanation}
                        </p>
                        {job.match_estimate.missing_skills.length > 0 && (
                          <p className="text-[#B45309] dark:text-[#F5B84B]">
                            Missing skills to highlight: {job.match_estimate.missing_skills.join(', ')}
                          </p>
                        )}
                      </div>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleSaveJob(job)}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        {job.is_saved ? (
                          <BookmarkCheck className="w-3.5 h-3.5 text-[#46D6A0]" />
                        ) : (
                          <Bookmark className="w-3.5 h-3.5" />
                        )}
                        <span>{job.is_saved ? 'Saved' : 'Save'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] hover:opacity-90 cursor-pointer whitespace-nowrap"
                      >
                        Details
                      </button>

                      <button
                        type="button"
                        onClick={() => onResearchCompany(job.company)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl text-xs font-medium text-[#66758D] dark:text-[#9AA8C0] hover:text-[#182238] dark:hover:text-[#F4F6FF] cursor-pointer whitespace-nowrap"
                        title={`Research ${job.company}`}
                      >
                        <Building2 className="w-3.5 h-3.5" />
                        <span>Research</span>
                      </button>
                    </div>

                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        disabled={job.is_applied}
                        onClick={() => markAsApplied(job)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold cursor-pointer whitespace-nowrap ${
                          job.is_applied
                            ? 'bg-[#46D6A0]/15 text-[#15803D] dark:text-[#46D6A0]'
                            : 'bg-[#EEF1F8] dark:bg-[#1B2640] hover:bg-[#7865F5]/20'
                        }`}
                      >
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        <span>{job.is_applied ? 'Applied' : 'Mark Applied'}</span>
                      </button>

                      {isSafeExternalUrl(job.apply_url) && (
                        <a
                          href={job.apply_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cp-btn-primary hover:opacity-95 whitespace-nowrap"
                        >
                          <span>Apply</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </>
      ) : (
        /* Saved Jobs Tab */
        <div className="space-y-4">
          {savedJobs.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-2">
              <p className="text-sm font-semibold">No saved jobs yet</p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                Save promising roles from the Discover tab to compare them and track applications.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {savedJobs.map((job) => (
                <article
                  key={job.id}
                  className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3"
                >
                  <div>
                    <h3 className="text-base font-bold">{job.title}</h3>
                    <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] mt-0.5">
                      {job.company} · {job.location} · {job.work_mode}
                      {job.salary_text ? ` · ${job.salary_text}` : ''}
                    </p>
                  </div>
                  <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] line-clamp-3">
                    {job.description}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => removeSavedJob(job.id)}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium text-[#D63354] dark:text-[#FF7185] hover:bg-[#FF7185]/10 cursor-pointer"
                      >
                        Remove
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedJob(job)}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
                      >
                        Details
                      </button>
                    </div>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => markAsApplied(job)}
                        className="px-3 py-1.5 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
                      >
                        Mark Applied
                      </button>
                      {isSafeExternalUrl(job.apply_url) && (
                        <a
                          href={job.apply_url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold text-white cp-btn-primary"
                        >
                          <span>Original Link</span>
                          <ExternalLink className="w-3.5 h-3.5" />
                        </a>
                      )}
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Job Details Modal */}
      {selectedJob && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
          <div className="w-full max-w-2xl max-h-[85vh] overflow-y-auto rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 p-6 space-y-4 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div>
                <h3 className="text-lg font-bold">{selectedJob.title}</h3>
                <p className="text-sm text-[#66758D] dark:text-[#9AA8C0]">
                  {selectedJob.company} · {selectedJob.location}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setSelectedJob(null)}
                className="p-2 rounded-xl hover:bg-[#EEF1F8] dark:hover:bg-[#1B2640] cursor-pointer"
                aria-label="Close job details"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[#66758D] dark:text-[#9AA8C0] pb-3 border-b border-[#E5E9F2] dark:border-white/10">
              <span>Mode: {selectedJob.work_mode || 'Not specified'}</span>
              <span>·</span>
              <span>Type: {selectedJob.employment_type || 'Not specified'}</span>
              {selectedJob.salary_text && (
                <>
                  <span>·</span>
                  <span>Salary: {selectedJob.salary_text}</span>
                </>
              )}
              {selectedJob.posted_date && (
                <>
                  <span>·</span>
                  <span>Posted: {selectedJob.posted_date}</span>
                </>
              )}
              <span>·</span>
              <span>Source: {selectedJob.source}</span>
            </div>

            {selectedJob.skills.length > 0 && (
              <div className="text-xs">
                <span className="font-semibold">Detected Skills: </span>
                <span className="text-[#66758D] dark:text-[#9AA8C0]">{selectedJob.skills.join(', ')}</span>
              </div>
            )}

            <div className="text-sm leading-relaxed text-[#182238] dark:text-[#F4F6FF]/90 whitespace-pre-line">
              {selectedJob.description || 'No description provided by source API.'}
            </div>

            <div className="pt-4 border-t border-[#E5E9F2] dark:border-white/10 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => {
                  onResearchCompany(selectedJob.company);
                  setSelectedJob(null);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
              >
                Research {selectedJob.company}
              </button>
              <button
                type="button"
                onClick={() => {
                  markAsApplied(selectedJob);
                  setSelectedJob(null);
                }}
                className="px-3.5 py-2 rounded-xl text-xs font-semibold bg-[#EEF1F8] dark:bg-[#1B2640] cursor-pointer"
              >
                Mark as Applied
              </button>
              {isSafeExternalUrl(selectedJob.apply_url) && (
                <a
                  href={selectedJob.apply_url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary"
                >
                  <span>Open Original Listing</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
