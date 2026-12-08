import React, { useEffect, useRef, useState } from 'react';
import {
  Search,
  Globe,
  ExternalLink,
  MapPin,
  Users,
  Sparkles,
  Newspaper,
  Trash2,
  Building2,
  ShieldCheck,
  Calendar,
  Briefcase,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { apiRequest, isSafeExternalUrl } from '../lib/api';
import type { CompanyResearchRecord } from '../types/career';

interface CompanyResearchViewProps {
  initialCompany?: string;
}

export default function CompanyResearchView({ initialCompany }: CompanyResearchViewProps) {
  const [query, setQuery] = useState(initialCompany || '');
  const [history, setHistory] = useState<CompanyResearchRecord[]>([]);
  const [selected, setSelected] = useState<CompanyResearchRecord | null>(null);
  const [activeSearchName, setActiveSearchName] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlightRef = useRef(false);

  async function loadHistory() {
    try {
      const res = await apiRequest<{ companies: CompanyResearchRecord[] }>('/companies');
      setHistory(res.companies);
      if (res.companies.length > 0 && !selected) {
        setSelected(res.companies[0]);
      }
    } catch {
      // handled cleanly
    }
  }

  useEffect(() => {
    loadHistory();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (initialCompany && initialCompany.trim().length > 1) {
      setQuery(initialCompany);
    }
  }, [initialCompany]);

  async function runCompanyResearch(companyInput: string) {
    if (inFlightRef.current) return;
    const trimmed = companyInput.trim();
    if (!trimmed) {
      setError('Please enter a company name before clicking Research Company.');
      return;
    }
    if (trimmed.length < 2 || !/[a-zA-Z0-9]/.test(trimmed)) {
      setError('Please enter a valid company name (at least 2 letters or numbers).');
      return;
    }

    inFlightRef.current = true;
    setLoading(true);
    setError(null);
    setActiveSearchName(trimmed);
    // Clear previous company's report so stale results never display for a new query
    if (selected && selected.company_name.toLowerCase() !== trimmed.toLowerCase()) {
      setSelected(null);
    }

    try {
      const res = await apiRequest<{ company: CompanyResearchRecord }>('/companies/research', {
        method: 'POST',
        body: { company_name: trimmed },
      });
      if (!res.company || !res.company.company_name) {
        throw new Error('No company details were returned. Please try again.');
      }
      setSelected(res.company);
      setHistory((prev) => [res.company, ...prev.filter((c) => c.id !== res.company.id)]);
    } catch (err: unknown) {
      setSelected(null);
      setError(
        err instanceof Error
          ? err.message
          : 'Unable to research this company right now. Please try again.'
      );
    } finally {
      inFlightRef.current = false;
      setLoading(false);
    }
  }

  async function handleResearch(e: React.FormEvent) {
    e.preventDefault();
    await runCompanyResearch(query);
  }

  async function deleteRecord(id: number) {
    try {
      await apiRequest(`/companies/${id}`, { method: 'DELETE' });
      const next = history.filter((c) => c.id !== id);
      setHistory(next);
      if (selected?.id === id) {
        setSelected(next[0] ?? null);
      }
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Unable to delete research record.');
    }
  }

  const verifiedTech =
    selected?.verified_technologies && selected.verified_technologies.length > 0
      ? selected.verified_technologies
      : selected?.tech_stack ?? [];
  const inferredTech = selected?.ai_inferred_technologies ?? [];
  const importantSkills = selected?.important_technical_skills ?? [];
  const openings = selected?.hiring_opportunities?.current_openings ?? [];
  const suggestedFresherRoles = selected?.hiring_opportunities?.suggested_fresher_roles ?? [];
  const hiringRequiredSkills = selected?.hiring_opportunities?.required_skills ?? [];
  const products = selected?.products ?? [];
  const recentNews = selected?.recent_news ?? [];
  const sources = selected?.sources ?? [];
  const commonlyRequestedSkills = selected?.ai_insights?.commonly_requested_skills ?? [];
  const interviewPrepTopics = selected?.ai_insights?.interview_prep_topics ?? [];
  const recruitmentSignals = selected?.ai_insights?.recruitment_signals ?? [];

  return (
    <div className="space-y-6">
      <div>
        <h2 className="text-xl font-bold tracking-tight">Company Research</h2>
        <p className="text-xs sm:text-sm text-[#66758D] dark:text-[#9AA8C0]">
          Grounded web research and recent employer news paired with clearly separated AI interview insights.
        </p>
      </div>

      {/* Search Form */}
      <form
        onSubmit={handleResearch}
        noValidate
        className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 flex flex-col sm:flex-row gap-3"
      >
        <div className="relative flex-1">
          <Search className="w-4 h-4 text-[#66758D] dark:text-[#9AA8C0] absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              if (error) setError(null);
            }}
            placeholder="Enter company name (e.g., Google, Microsoft, Infosys, TCS, Stripe)"
            className="w-full pl-10 pr-4 py-2.5 rounded-xl text-sm bg-[#F6F7FC] dark:bg-[#1B2640] border border-[#E5E9F2] dark:border-white/10 focus:outline-none focus:ring-2 focus:ring-[#7865F5]"
          />
        </div>
        <button
          type="submit"
          disabled={loading}
          className="px-5 py-2.5 rounded-xl text-sm font-semibold text-white cp-btn-primary hover:opacity-95 disabled:opacity-50 inline-flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
        >
          {loading && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{loading ? 'Researching...' : 'Research Company'}</span>
        </button>
      </form>

      {error && (
        <div
          role="alert"
          className="p-4 rounded-xl bg-[#FF7185]/10 border border-[#FF7185]/30 text-xs text-[#D63354] dark:text-[#FF7185] flex flex-col sm:flex-row sm:items-center justify-between gap-3"
        >
          <span>{error}</span>
          {query.trim().length >= 2 && (
            <button
              type="button"
              disabled={loading}
              onClick={() => runCompanyResearch(query)}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-white dark:bg-[#131B2E] text-[#182238] dark:text-[#F4F6FF] border border-[#E5E9F2] dark:border-white/10 hover:opacity-90 cursor-pointer shrink-0"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>Retry</span>
            </button>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Saved Research History */}
        <aside className="lg:col-span-3 space-y-3">
          <h3 className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0]">
            Saved Research ({history.length})
          </h3>
          {history.length === 0 ? (
            <div className="p-4 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-xs text-[#66758D] dark:text-[#9AA8C0]">
              Your researched employers will appear here for quick revisiting.
            </div>
          ) : (
            <div className="space-y-2">
              {history.map((item) => (
                <div
                  key={item.id}
                  className={`p-3 rounded-xl border transition-colors flex items-center justify-between gap-2 ${
                    selected?.id === item.id
                      ? 'bg-[#6653E8]/10 dark:bg-[#7865F5]/15 border-[#7865F5]/40'
                      : 'bg-white dark:bg-[#131B2E] border-[#E5E9F2] dark:border-white/10'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => {
                      setError(null);
                      setSelected(item);
                      setQuery(item.company_name);
                    }}
                    className="text-left min-w-0 flex-1 cursor-pointer"
                  >
                    <p className="text-xs font-semibold truncate">{item.company_name}</p>
                    <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] font-mono tabular-nums">
                      {(item.fetched_at || '').slice(0, 10)}
                    </p>
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteRecord(item.id)}
                    className="p-1 text-[#66758D] dark:text-[#9AA8C0] hover:text-[#FF7185] cursor-pointer"
                    aria-label={`Delete ${item.company_name}`}
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        {/* Main Research Report */}
        <section className="lg:col-span-9 space-y-6">
          {loading ? (
            <div className="p-10 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-3">
              <Loader2 className="w-6 h-6 mx-auto animate-spin text-[#6653E8] dark:text-[#38D9F5]" />
              <p className="text-sm font-semibold">
                Researching {activeSearchName || 'employer'}...
              </p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                Collecting live search results, recent news, and open roles, then generating a structured company briefing.
              </p>
            </div>
          ) : !selected ? (
            <div className="p-12 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 text-center space-y-2">
              <Building2 className="w-7 h-7 mx-auto text-[#6653E8] dark:text-[#38D9F5]" />
              <p className="text-sm font-semibold">
                {error
                  ? 'No research report generated'
                  : 'Search any employer to build a briefing'}
              </p>
              <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] max-w-md mx-auto">
                {error
                  ? 'Review the message above, check the company name, or click Retry to run the search again.'
                  : 'Inspect official overview, headquarters, products & services, tech stack, culture, hiring opportunities, recent news, and AI career insights.'}
              </p>
            </div>
          ) : (
            <>
              {/* A. Company Overview + B. Products and Services */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                  <div>
                    <div className="flex flex-wrap items-center gap-2 text-xs font-medium text-[#15803D] dark:text-[#46D6A0] mb-1">
                      <ShieldCheck className="w-4 h-4 shrink-0" />
                      <span>
                        Grounded Web Facts · Retrieved {(selected.fetched_at || '').slice(0, 10)}
                        {selected.search_provider && selected.search_provider !== 'None'
                          ? ` · Search: ${selected.search_provider}`
                          : ''}
                        {selected.ai_provider ? ` · Analysis: ${selected.ai_provider}` : ''}
                      </span>
                    </div>
                    <h3 className="text-2xl font-bold tracking-tight">{selected.company_name}</h3>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-[#66758D] dark:text-[#9AA8C0] mt-1.5">
                      <span>{selected.industry}</span>
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5" />
                        {selected.headquarters}
                      </span>
                      {selected.year_founded && (
                        <>
                          <span>·</span>
                          <span className="inline-flex items-center gap-1 font-mono tabular-nums">
                            <Calendar className="w-3.5 h-3.5" />
                            Founded {selected.year_founded}
                          </span>
                        </>
                      )}
                      <span>·</span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5" />
                        {selected.company_size}
                      </span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 shrink-0">
                    {isSafeExternalUrl(selected.website) && (
                      <a
                        href={selected.website}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-medium bg-[#EEF1F8] dark:bg-[#1B2640] hover:opacity-90"
                      >
                        <Globe className="w-3.5 h-3.5" />
                        <span>Website</span>
                      </a>
                    )}
                    {isSafeExternalUrl(selected.career_page) && (
                      <a
                        href={selected.career_page}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-semibold text-white cp-btn-primary hover:opacity-95"
                      >
                        <span>Careers Page</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                </div>

                <p className="text-sm leading-relaxed text-[#182238] dark:text-[#F4F6FF]/90">
                  {selected.overview}
                </p>

                {/* B. Products and Services */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#E5E9F2] dark:border-white/10 text-xs">
                  <div>
                    <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Main Products
                    </p>
                    <p className="text-sm">
                      {products.length > 0 ? products.join(' · ') : 'Not publicly verified'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Services Offered
                    </p>
                    <p className="text-sm">
                      {selected.services && selected.services.length > 0
                        ? selected.services.join(' · ')
                        : 'Not publicly verified'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Major Business Areas
                    </p>
                    <p className="text-sm">
                      {selected.business_areas && selected.business_areas.length > 0
                        ? selected.business_areas.join(' · ')
                        : 'Not publicly verified'}
                    </p>
                  </div>
                </div>

                {/* C. Technology and Skills */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-3 border-t border-[#E5E9F2] dark:border-white/10 text-xs">
                  <div>
                    <p className="font-semibold text-[#15803D] dark:text-[#46D6A0] mb-1">
                      Verified Technologies (Sourced)
                    </p>
                    <p className="text-sm">
                      {verifiedTech.length > 0
                        ? verifiedTech.join(' · ')
                        : 'Not explicitly listed in retrieved sources'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#6653E8] dark:text-[#A78BFA] mb-1">
                      Likely Stack (AI-Inferred)
                    </p>
                    <p className="text-sm">
                      {inferredTech.length > 0
                        ? inferredTech.join(' · ')
                        : 'No additional inferred technologies'}
                    </p>
                  </div>
                  <div>
                    <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-1">
                      Important Technical Skills
                    </p>
                    <p className="text-sm">
                      {importantSkills.length > 0
                        ? importantSkills.join(' · ')
                        : commonlyRequestedSkills.join(' · ') || 'Not publicly verified'}
                    </p>
                  </div>
                </div>
              </div>

              {/* D. Company Culture & E. Hiring and Career Opportunities */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
                  <h4 className="text-sm font-bold">Company Culture</h4>
                  <div className="space-y-3 text-xs">
                    <div>
                      <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-0.5">
                        Work Environment
                      </p>
                      <p className="text-sm leading-relaxed">
                        {selected.company_culture?.work_environment ||
                          selected.ai_insights?.culture_summary ||
                          'Not publicly verified'}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                      <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-0.5">
                        Values & Mission
                      </p>
                      <p className="text-sm leading-relaxed">
                        {selected.company_culture?.values_and_mission || 'Not publicly verified'}
                      </p>
                    </div>
                    <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                      <p className="font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-0.5">
                        Employee Insights (From Available Sources)
                      </p>
                      <p className="text-sm leading-relaxed">
                        {selected.company_culture?.employee_insights || 'Not publicly verified'}
                      </p>
                    </div>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Briefcase className="w-4 h-4 text-[#6653E8] dark:text-[#38D9F5]" />
                      <h4 className="text-sm font-bold">Hiring & Career Opportunities</h4>
                    </div>
                  </div>

                  <p className="text-xs leading-relaxed text-[#66758D] dark:text-[#9AA8C0]">
                    {selected.hiring_trends}
                  </p>

                  <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10 space-y-1.5">
                    <p className="text-xs font-semibold text-[#15803D] dark:text-[#46D6A0]">
                      Current Openings (Verified Search Results)
                    </p>
                    {openings.length === 0 ? (
                      <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                        No live openings were returned by search for this query. Check the official careers page for current vacancies.
                      </p>
                    ) : (
                      <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                        {openings.map((job, idx) => (
                          <div key={idx} className="py-1.5 flex items-center justify-between gap-2 text-xs">
                            <div className="min-w-0">
                              {isSafeExternalUrl(job.url) ? (
                                <a
                                  href={job.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="font-semibold text-[#6653E8] dark:text-[#38D9F5] hover:underline truncate block"
                                >
                                  {job.title}
                                </a>
                              ) : (
                                <p className="font-semibold truncate">{job.title}</p>
                              )}
                              <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0]">
                                {job.location}
                                {job.posted_at ? ` · ${job.posted_at}` : ''}
                                {job.is_internship ? ' · Internship / Early Career' : ''}
                              </p>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>

                  {selected.hiring_opportunities?.internship_opportunities && (
                    <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                      <p className="text-xs font-semibold text-[#66758D] dark:text-[#9AA8C0] mb-0.5">
                        Internship Opportunities
                      </p>
                      <p className="text-xs leading-relaxed">
                        {selected.hiring_opportunities.internship_opportunities}
                      </p>
                    </div>
                  )}

                  {(hiringRequiredSkills.length > 0 || suggestedFresherRoles.length > 0) && (
                    <div className="pt-2 border-t border-[#E5E9F2] dark:border-white/10 space-y-2 text-xs">
                      {hiringRequiredSkills.length > 0 && (
                        <p>
                          <span className="font-semibold text-[#66758D] dark:text-[#9AA8C0]">
                            Required Skills:{' '}
                          </span>
                          {hiringRequiredSkills.join(' · ')}
                        </p>
                      )}
                      {suggestedFresherRoles.length > 0 && (
                        <p>
                          <span className="font-semibold text-[#6653E8] dark:text-[#A78BFA]">
                            Suggested Roles for Students & Freshers (AI-Suggested):{' '}
                          </span>
                          {suggestedFresherRoles.join(' · ')}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* G. AI-Powered Career Insights (Explicitly Labeled) */}
              <div className="p-6 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-5">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-[#6653E8] dark:text-[#A78BFA]" />
                    <h4 className="text-sm font-bold">AI-Powered Career Insights</h4>
                  </div>
                  <span className="text-[11px] text-[#66758D] dark:text-[#9AA8C0]">
                    AI-generated preparation guidance · Distinct from sourced facts
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-2 border-t border-[#E5E9F2] dark:border-white/10">
                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5]">
                      Skills & Technologies to Practice
                    </p>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-[#182238] dark:text-[#F4F6FF]/90 list-disc pl-4">
                      {(
                        selected.ai_insights?.skills_to_learn &&
                        selected.ai_insights.skills_to_learn.length > 0
                          ? selected.ai_insights.skills_to_learn
                          : commonlyRequestedSkills
                      ).map((sk, i) => (
                        <li key={i}>{sk}</li>
                      ))}
                    </ul>
                    {selected.ai_insights?.technologies_to_practice &&
                      selected.ai_insights.technologies_to_practice.length > 0 && (
                        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] pt-1">
                          <span className="font-semibold text-[#182238] dark:text-[#F4F6FF]">
                            Practice Stack:{' '}
                          </span>
                          {selected.ai_insights.technologies_to_practice.join(' · ')}
                        </p>
                      )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#6653E8] dark:text-[#A78BFA]">
                      Interview & Preparation Topics
                    </p>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-[#182238] dark:text-[#F4F6FF]/90 list-disc pl-4">
                      {interviewPrepTopics.map((topic, i) => (
                        <li key={i}>{topic}</li>
                      ))}
                    </ul>
                    {selected.ai_insights?.preparation_topics &&
                      selected.ai_insights.preparation_topics.length > 0 && (
                        <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] pt-1">
                          <span className="font-semibold text-[#182238] dark:text-[#F4F6FF]">
                            Study Focus:{' '}
                          </span>
                          {selected.ai_insights.preparation_topics.join(' · ')}
                        </p>
                      )}
                  </div>

                  <div className="space-y-1.5">
                    <p className="text-xs font-semibold text-[#15803D] dark:text-[#46D6A0]">
                      Application Tips & Hiring Signals
                    </p>
                    <ul className="space-y-1.5 text-xs leading-relaxed text-[#182238] dark:text-[#F4F6FF]/90 list-disc pl-4">
                      {(
                        selected.ai_insights?.fresher_application_tips &&
                        selected.ai_insights.fresher_application_tips.length > 0
                          ? selected.ai_insights.fresher_application_tips
                          : recruitmentSignals
                      ).map((tip, i) => (
                        <li key={i}>{tip}</li>
                      ))}
                    </ul>
                  </div>
                </div>
              </div>

              {/* F. Recent Company News & Verified Source Links */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
                  <div className="flex items-center gap-2">
                    <Newspaper className="w-4 h-4 text-[#38D9F5]" />
                    <h4 className="text-sm font-semibold">Recent Company News</h4>
                  </div>
                  {recentNews.length === 0 ? (
                    <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                      No recent news articles could be verified for this query.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                      {recentNews.map((item, idx) => (
                        <div key={idx} className="py-2.5 space-y-1">
                          {isSafeExternalUrl(item.url) ? (
                            <a
                              href={item.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-xs font-semibold text-[#6653E8] dark:text-[#38D9F5] hover:underline inline-flex items-center gap-1"
                            >
                              <span>{item.title}</span>
                              <ExternalLink className="w-3 h-3 shrink-0" />
                            </a>
                          ) : (
                            <p className="text-xs font-semibold">{item.title}</p>
                          )}
                          <p className="text-[11px] text-[#66758D] dark:text-[#9AA8C0]">
                            {item.source} · {item.date}
                          </p>
                          {item.snippet && (
                            <p className="text-xs text-[#66758D] dark:text-[#9AA8C0] line-clamp-2">
                              {item.snippet}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="p-5 rounded-2xl bg-white dark:bg-[#131B2E] border border-[#E5E9F2] dark:border-white/10 space-y-3">
                  <h4 className="text-sm font-semibold">Verified Source Links</h4>
                  {sources.length === 0 ? (
                    <p className="text-xs text-[#66758D] dark:text-[#9AA8C0]">
                      No external source links were returned for this query.
                    </p>
                  ) : (
                    <div className="divide-y divide-[#E5E9F2] dark:divide-white/10">
                      {sources.map((src, idx) => (
                        <div key={idx} className="py-2 flex items-center justify-between gap-2 text-xs">
                          {isSafeExternalUrl(src.url) ? (
                            <a
                              href={src.url}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="text-[#6653E8] dark:text-[#38D9F5] hover:underline truncate"
                            >
                              {src.title}
                            </a>
                          ) : (
                            <span className="truncate">{src.title}</span>
                          )}
                          <span className="text-[11px] text-[#66758D] dark:text-[#9AA8C0] shrink-0">
                            {src.provider}
                            {src.date ? ` · ${src.date}` : ''}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
