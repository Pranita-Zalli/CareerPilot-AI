import React, { useEffect, useState } from 'react';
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
} from 'lucide-react';
import { apiRequest, isSafeExternalUrl } from '../lib/api';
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
  const [workMode, setWorkMode] = useState('All');
  const [employmentType, setEmploymentType] = useState('All');
  const [experienceLevel, setExperienceLevel] = useState('All');
  const [minSalary, setMinSalary] = useState('');
  const [skillFilter, setSkillFilter] = useState('');
  const [postedWithinDays, setPostedWithinDays] = useState('');
  const [showFilters, setShowFilters] = useState(false);

  const [jobs, setJobs] = useState<JobListing[]>([]);
  const [savedJobs, setSavedJobs] = useState<SavedJob[]>([]);
  const [providersUsed, setProvidersUsed] = useState<string[]>([]);
  const [notice, setNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [selectedJob, setSelectedJob] = useState<JobListing | SavedJob | null>(null);
  const [actionMessage, setActionMessage] = useState<string | null>(null);

  async function runSearch(e?: React.FormEvent) {
    if (e) e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const qs = new URLSearchParams();
      if (query.trim()) qs.set('q', query.trim());
      if (location.trim()) qs.set('location', location.trim());
      if (workMode !== 'All') qs.set('workMode', workMode);
      if (employmentType !== 'All') qs.set('employmentType', employmentType);
      if (experienceLevel !== 'All') qs.set('experienceLevel', experienceLevel);
      if (minSalary.trim()) qs.set('minSalary', minSalary.trim());
      if (skillFilter.trim()) qs.set('skill', skillFilter.trim());
      if (postedWithinDays.trim()) qs.set('postedWithinDays', postedWithinDays.trim());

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
      setError(err instanceof Error ? err.message : 'Failed to update saved job.');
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
      setError(err instanceof Error ? err.message : 'Could not remove saved job.');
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
      setError(err instanceof Error ? err.message : 'Failed to record application.');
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
            Discover ({jobs.length})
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
                  className="px-3.5 py-2.5 rounded-xl text-xs sm:text-sm font-medium bg-[#EEF1F8] dark:bg-[#1B2640] text-[#182238] dark:text-[#F4F6FF] inline-flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
                >
                  <SlidersHorizontal className="w-4 h-4" />
                  <span>Filters</span>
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
              <div className="pt-3 border-t border-[#E5E9F2] dark:border-white/10 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
                <div>
                  <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                    Work Mode
                  </label>
                  <select
                    value={workMode}
                    onChange={(e) => setWorkMode(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  >
                    <option value="All">All Modes</option>
                    <option value="Remote">Remote</option>
                    <option value="Hybrid">Hybrid</option>
                    <option value="Onsite">Onsite</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                    Employment Type
                  </label>
                  <select
                    value={employmentType}
                    onChange={(e) => setEmploymentType(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  >
                    <option value="All">All Types</option>
                    <option value="Full-Time">Full-Time</option>
                    <option value="Internship">Internship</option>
                    <option value="Part-Time">Part-Time</option>
                    <option value="Contract">Contract</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                    Experience
                  </label>
                  <select
                    value={experienceLevel}
                    onChange={(e) => setExperienceLevel(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  >
                    <option value="All">All Levels</option>
                    <option value="Entry / Intern">Entry / Intern</option>
                    <option value="Mid-Level">Mid-Level</option>
                    <option value="Senior">Senior</option>
                    <option value="Lead / Staff">Lead / Staff</option>
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                    Min Salary (USD)
                  </label>
                  <input
                    type="number"
                    min={0}
                    step={5000}
                    value={minSalary}
                    onChange={(e) => setMinSalary(e.target.value)}
                    placeholder="e.g. 80000"
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                    Required Skill
                  </label>
                  <input
                    type="text"
                    value={skillFilter}
                    onChange={(e) => setSkillFilter(e.target.value)}
                    placeholder="e.g. Python, React"
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#66758D] dark:text-[#9AA8C0] mb-1">
                    Posted Date
                  </label>
                  <select
                    value={postedWithinDays}
                    onChange={(e) => setPostedWithinDays(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl text-xs bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10"
                  >
                    <option value="">Any time</option>
                    <option value="3">Last 3 days</option>
                    <option value="7">Last 7 days</option>
                    <option value="14">Last 14 days</option>
                    <option value="30">Last 30 days</option>
                  </select>
                </div>
              </div>
            )}
          </form>

          {/* Source & Provider Notice */}
          {(notice || providersUsed.length > 0) && (
            <div className="px-4 py-3 rounded-xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-[#66758D] dark:text-[#9AA8C0]">
              <div className="flex items-start gap-2">
                <Info className="w-4 h-4 text-[#38D9F5] shrink-0 mt-0.5" />
                <span>{notice || `Live results retrieved from: ${providersUsed.join(', ')}.`}</span>
              </div>
              {providersUsed.length > 0 && (
                <span className="font-mono tabular-nums shrink-0 text-[#182238] dark:text-[#F4F6FF]">
                  {jobs.length} live roles · {providersUsed.join(' / ')}
                </span>
              )}
            </div>
          )}

          {error && (
            <div className="p-4 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185]">
              {error}
            </div>
          )}

          {/* Results List */}
          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 animate-pulse">
              {[1, 2, 3, 4].map((n) => (
                <div
                  key={n}
                  className="h-48 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10"
                />
              ))}
            </div>
          ) : jobs.length === 0 ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-2">
              <p className="text-sm font-semibold">No matching live job listings found</p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                Try broadening your keywords, removing strict salary or work mode filters, or searching a broader title.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {jobs.map((job) => (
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
