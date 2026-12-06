import type { JobListing } from '../../src/types/career';
import { TtlCache, sanitizeHttpUrl } from '../utils/cache';

const jobCache = new TtlCache<{ jobs: JobListing[]; providers: string[] }>(60);

const KNOWN_SKILLS = [
  'JavaScript', 'TypeScript', 'Python', 'Java', 'C++', 'Go', 'Rust', 'SQL', 'React', 'Next.js',
  'Vue', 'Angular', 'Node.js', 'Express', 'Django', 'FastAPI', 'Flask', 'Spring Boot', 'PostgreSQL',
  'MySQL', 'MongoDB', 'Redis', 'AWS', 'GCP', 'Azure', 'Docker', 'Kubernetes', 'Terraform', 'GraphQL',
  'REST', 'Git', 'CI/CD', 'Machine Learning', 'Deep Learning', 'PyTorch', 'TensorFlow', 'NLP', 'LLM',
  'Data Science', 'Pandas', 'Spark', 'Tableau', 'Power BI', 'Figma', 'Product Management', 'Agile',
  'Scrum', 'Linux', 'Cybersecurity', 'Swift', 'Kotlin', 'Flutter', 'React Native', 'HTML', 'CSS',
  'Tailwind', 'Snowflake', 'Airflow', 'Kafka', 'Scala', 'Ruby', 'PHP', 'C#', '.NET',
];

function extractSkills(text: string): string[] {
  const lower = text.toLowerCase();
  const found: string[] = [];
  for (const skill of KNOWN_SKILLS) {
    const escaped = skill.toLowerCase().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regex = new RegExp(`(^|[^a-z0-9+#])${escaped}([^a-z0-9+#]|$)`, 'i');
    if (regex.test(lower)) {
      found.push(skill);
    }
    if (found.length >= 8) break;
  }
  return found;
}

function inferWorkMode(title: string, location: string, description: string): string {
  const combined = `${title} ${location} ${description}`.toLowerCase();
  if (combined.includes('hybrid')) return 'Hybrid';
  if (combined.includes('remote') || combined.includes('anywhere') || combined.includes('work from home')) {
    return 'Remote';
  }
  if (combined.includes('on-site') || combined.includes('onsite') || combined.includes('in-office')) {
    return 'Onsite';
  }
  return location && location.toLowerCase() !== 'worldwide' ? 'Onsite' : 'Remote';
}

function inferEmploymentType(rawType: string, title: string, description: string): string {
  const combined = `${rawType} ${title} ${description}`.toLowerCase();
  if (combined.includes('intern')) return 'Internship';
  if (combined.includes('part-time') || combined.includes('part time')) return 'Part-Time';
  if (combined.includes('contract') || combined.includes('freelance')) return 'Contract';
  return 'Full-Time';
}

function inferExperienceLevel(title: string, description: string): string {
  const combined = `${title} ${description}`.toLowerCase();
  if (combined.includes('intern') || combined.includes('entry') || combined.includes('junior') || combined.includes('graduate') || combined.includes('new grad')) {
    return 'Entry / Intern';
  }
  if (combined.includes('staff') || combined.includes('principal') || combined.includes('lead') || combined.includes('director')) {
    return 'Lead / Staff';
  }
  if (combined.includes('senior') || combined.includes('sr.')) {
    return 'Senior';
  }
  return 'Mid-Level';
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\s+/g, ' ')
    .trim();
}

export interface JobSearchParams {
  query: string;
  location: string;
  workMode: string;
  employmentType: string;
  minSalary: number | null;
  experienceLevel: string;
  skill: string;
  postedWithinDays: number | null;
}

export function getJobProviderConfig() {
  const adzuna = Boolean(process.env.ADZUNA_APP_ID?.trim() && process.env.ADZUNA_APP_KEY?.trim());
  const serpapi = Boolean(process.env.SERPAPI_KEY?.trim());
  return { adzuna, serpapi };
}

async function fetchAdzunaJobs(query: string, location: string): Promise<JobListing[]> {
  const appId = process.env.ADZUNA_APP_ID?.trim();
  const appKey = process.env.ADZUNA_APP_KEY?.trim();
  if (!appId || !appKey) return [];

  const url = new URL('https://api.adzuna.com/v1/api/jobs/us/search/1');
  url.searchParams.set('app_id', appId);
  url.searchParams.set('app_key', appKey);
  url.searchParams.set('results_per_page', '20');
  if (query) url.searchParams.set('what', query);
  if (location) url.searchParams.set('where', location);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      results?: Array<{
        id?: string;
        title?: string;
        company?: { display_name?: string };
        location?: { display_name?: string };
        salary_min?: number;
        salary_max?: number;
        contract_time?: string;
        created?: string;
        redirect_url?: string;
        description?: string;
      }>;
    };

    return (data.results ?? []).map((item) => {
      const desc = stripHtml(item.description ?? '');
      const title = stripHtml(item.title ?? 'Untitled Role');
      const loc = item.location?.display_name ?? 'United States';
      const salaryMin = typeof item.salary_min === 'number' ? Math.round(item.salary_min) : null;
      const salaryMax = typeof item.salary_max === 'number' ? Math.round(item.salary_max) : null;
      const salaryText =
        salaryMin && salaryMax
          ? `$${salaryMin.toLocaleString()} – $${salaryMax.toLocaleString()}`
          : salaryMin
            ? `$${salaryMin.toLocaleString()}+`
            : null;

      return {
        external_id: `adzuna_${item.id ?? `${title}_${loc}`}`,
        title,
        company: item.company?.display_name ?? 'Company listed on Adzuna',
        location: loc,
        salary_text: salaryText,
        salary_min: salaryMin,
        salary_max: salaryMax,
        work_mode: inferWorkMode(title, loc, desc),
        employment_type: inferEmploymentType(item.contract_time ?? '', title, desc),
        experience_level: inferExperienceLevel(title, desc),
        skills: extractSkills(`${title} ${desc}`),
        posted_date: item.created ? item.created.slice(0, 10) : '',
        apply_url: sanitizeHttpUrl(item.redirect_url),
        description: desc.slice(0, 1400),
        source: 'Adzuna',
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchSerpApiJobs(query: string, location: string): Promise<JobListing[]> {
  const apiKey = process.env.SERPAPI_KEY?.trim();
  if (!apiKey) return [];

  const url = new URL('https://serpapi.com/search.json');
  url.searchParams.set('engine', 'google_jobs');
  url.searchParams.set('q', query || 'software engineer');
  if (location) url.searchParams.set('location', location);
  url.searchParams.set('api_key', apiKey);

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      jobs_results?: Array<{
        job_id?: string;
        title?: string;
        company_name?: string;
        location?: string;
        description?: string;
        detected_extensions?: {
          posted_at?: string;
          schedule_type?: string;
          salary?: string;
          work_from_home?: boolean;
        };
        apply_options?: Array<{ link?: string }>;
        share_link?: string;
      }>;
    };

    return (data.jobs_results ?? []).slice(0, 20).map((item, idx) => {
      const desc = stripHtml(item.description ?? '');
      const title = item.title ?? 'Untitled Role';
      const loc = item.location ?? 'Location listed on posting';
      const applyUrl = sanitizeHttpUrl(item.apply_options?.[0]?.link ?? item.share_link ?? '');

      return {
        external_id: `serpapi_${item.job_id ?? idx}`,
        title,
        company: item.company_name ?? 'Employer',
        location: loc,
        salary_text: item.detected_extensions?.salary ?? null,
        salary_min: null,
        salary_max: null,
        work_mode: item.detected_extensions?.work_from_home
          ? 'Remote'
          : inferWorkMode(title, loc, desc),
        employment_type: inferEmploymentType(
          item.detected_extensions?.schedule_type ?? '',
          title,
          desc
        ),
        experience_level: inferExperienceLevel(title, desc),
        skills: extractSkills(`${title} ${desc}`),
        posted_date: item.detected_extensions?.posted_at ?? '',
        apply_url: applyUrl,
        description: desc.slice(0, 1400),
        source: 'SerpAPI (Google Jobs)',
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchRemotiveJobs(query: string): Promise<JobListing[]> {
  const url = new URL('https://remotive.com/api/remote-jobs');
  if (query) url.searchParams.set('search', query);
  url.searchParams.set('limit', '25');

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch(url.toString(), { signal: controller.signal });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      jobs?: Array<{
        id?: number;
        title?: string;
        company_name?: string;
        candidate_required_location?: string;
        salary?: string;
        job_type?: string;
        tags?: string[];
        publication_date?: string;
        url?: string;
        description?: string;
      }>;
    };

    return (data.jobs ?? []).slice(0, 25).map((item) => {
      const desc = stripHtml(item.description ?? '');
      const title = item.title ?? 'Untitled Role';
      const loc = item.candidate_required_location || 'Remote';
      const salaryText = item.salary && item.salary.trim().length > 0 ? item.salary.trim() : null;
      const numericMatches = salaryText ? salaryText.match(/\d[\d,]{3,}/g) : null;
      const parsedNums = numericMatches
        ? numericMatches.map((m) => Number(m.replace(/,/g, ''))).filter((n) => n >= 15000 && n <= 1000000)
        : [];
      const extracted = extractSkills(`${title} ${desc}`);
      const tags = (item.tags ?? []).slice(0, 6);
      const mergedSkills = Array.from(new Set([...extracted, ...tags])).slice(0, 8);

      return {
        external_id: `remotive_${item.id}`,
        title,
        company: item.company_name ?? 'Employer',
        location: loc,
        salary_text: salaryText,
        salary_min: parsedNums.length > 0 ? Math.min(...parsedNums) : null,
        salary_max: parsedNums.length > 1 ? Math.max(...parsedNums) : null,
        work_mode: 'Remote',
        employment_type: inferEmploymentType(item.job_type ?? '', title, desc),
        experience_level: inferExperienceLevel(title, desc),
        skills: mergedSkills,
        posted_date: item.publication_date ? item.publication_date.slice(0, 10) : '',
        apply_url: sanitizeHttpUrl(item.url),
        description: desc.slice(0, 1400),
        source: 'Remotive API',
      };
    });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchArbeitnowJobs(query: string): Promise<JobListing[]> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 9000);
  try {
    const res = await fetch('https://www.arbeitnow.com/api/job-board-api', {
      signal: controller.signal,
    });
    if (!res.ok) return [];
    const data = (await res.json()) as {
      data?: Array<{
        slug?: string;
        company_name?: string;
        title?: string;
        description?: string;
        remote?: boolean;
        url?: string;
        tags?: string[];
        job_types?: string[];
        location?: string;
        created_at?: number;
      }>;
    };

    const qLower = query.trim().toLowerCase();
    const tokens = qLower.split(/\s+/).filter(Boolean);

    return (data.data ?? [])
      .filter((item) => {
        if (tokens.length === 0) return true;
        const hay = `${item.title ?? ''} ${item.company_name ?? ''} ${item.location ?? ''} ${(item.tags ?? []).join(' ')} ${item.description ?? ''}`.toLowerCase();
        return tokens.some((tok) => hay.includes(tok));
      })
      .slice(0, 20)
      .map((item) => {
        const desc = stripHtml(item.description ?? '');
        const title = item.title ?? 'Untitled Role';
        const loc = item.location ?? 'Europe / Remote';
        const createdIso =
          typeof item.created_at === 'number'
            ? new Date(item.created_at * 1000).toISOString().slice(0, 10)
            : '';
        const mergedSkills = Array.from(
          new Set([...extractSkills(`${title} ${desc}`), ...(item.tags ?? []).slice(0, 5)])
        ).slice(0, 8);

        return {
          external_id: `arbeitnow_${item.slug}`,
          title,
          company: item.company_name ?? 'Employer',
          location: loc,
          salary_text: null,
          salary_min: null,
          salary_max: null,
          work_mode: item.remote ? 'Remote' : inferWorkMode(title, loc, desc),
          employment_type: inferEmploymentType((item.job_types ?? []).join(' '), title, desc),
          experience_level: inferExperienceLevel(title, desc),
          skills: mergedSkills,
          posted_date: createdIso,
          apply_url: sanitizeHttpUrl(item.url),
          description: desc.slice(0, 1400),
          source: 'Arbeitnow API',
        };
      });
  } catch {
    return [];
  } finally {
    clearTimeout(timeout);
  }
}

export function attachMatchEstimate(
  job: JobListing,
  userSkills: string[],
  resumeText: string,
  targetRole: string
): JobListing {
  const normalizedUserSkills = userSkills.map((s) => s.trim().toLowerCase()).filter(Boolean);
  const resumeLower = resumeText.toLowerCase();

  if (normalizedUserSkills.length === 0 && !resumeLower && !targetRole) {
    return {
      ...job,
      match_estimate: {
        score: 0,
        matched_skills: [],
        missing_skills: job.skills.slice(0, 5),
        explanation: 'Add skills in Profile or upload a resume to unlock personalized match estimates.',
        label: 'Profile incomplete',
      },
    };
  }

  const jobSkills = job.skills.length > 0 ? job.skills : extractSkills(`${job.title} ${job.description}`);
  const matched: string[] = [];
  const missing: string[] = [];

  for (const sk of jobSkills) {
    const skLower = sk.toLowerCase();
    const inProfile = normalizedUserSkills.some(
      (us) => us === skLower || us.includes(skLower) || skLower.includes(us)
    );
    const inResume = resumeLower.includes(skLower);
    if (inProfile || inResume) {
      matched.push(sk);
    } else {
      missing.push(sk);
    }
  }

  const roleWords = targetRole
    .toLowerCase()
    .split(/\s+/)
    .filter((w) => w.length > 2);
  const titleLower = job.title.toLowerCase();
  const roleHits = roleWords.filter((w) => titleLower.includes(w)).length;
  const roleScore = roleWords.length > 0 ? Math.min(30, Math.round((roleHits / roleWords.length) * 30)) : 12;

  const skillRatio = jobSkills.length > 0 ? matched.length / jobSkills.length : 0.4;
  const skillScore = Math.round(skillRatio * 70);
  const score = Math.max(12, Math.min(98, skillScore + roleScore));

  const explanation =
    jobSkills.length > 0
      ? `Estimated from ${matched.length} of ${jobSkills.length} detected listing skills matching your profile/resume${roleHits > 0 ? ' plus target role alignment' : ''}.`
      : 'Estimated from title alignment with your target role (listing did not enumerate technical tags).';

  return {
    ...job,
    match_estimate: {
      score,
      matched_skills: matched,
      missing_skills: missing.slice(0, 6),
      explanation,
      label: 'Estimated Match (Profile & Resume)',
    },
  };
}

export async function searchJobs(
  params: JobSearchParams,
  userContext: { skills: string[]; resumeText: string; targetRole: string }
): Promise<{
  jobs: JobListing[];
  providers_used: string[];
  configured_providers: { adzuna: boolean; serpapi: boolean };
  notice: string | null;
}> {
  const configured = getJobProviderConfig();
  const cacheKey = `${params.query.toLowerCase()}|${params.location.toLowerCase()}|${configured.adzuna}|${configured.serpapi}`;

  let cached = jobCache.get(cacheKey);
  if (!cached) {
    const jobs: JobListing[] = [];
    const providers: string[] = [];

    if (configured.adzuna) {
      const adzunaJobs = await fetchAdzunaJobs(params.query, params.location);
      if (adzunaJobs.length > 0) {
        jobs.push(...adzunaJobs);
        providers.push('Adzuna');
      }
    }

    if (configured.serpapi) {
      const serpJobs = await fetchSerpApiJobs(params.query, params.location);
      if (serpJobs.length > 0) {
        jobs.push(...serpJobs);
        providers.push('SerpAPI');
      }
    }

    if (jobs.length === 0) {
      const [remotiveJobs, arbeitnowJobs] = await Promise.all([
        fetchRemotiveJobs(params.query),
        fetchArbeitnowJobs(params.query),
      ]);
      if (remotiveJobs.length > 0) {
        jobs.push(...remotiveJobs);
        providers.push('Remotive API');
      }
      if (arbeitnowJobs.length > 0) {
        jobs.push(...arbeitnowJobs);
        providers.push('Arbeitnow API');
      }
    }

    // Deduplicate by external_id
    const seen = new Set<string>();
    const deduped = jobs.filter((j) => {
      if (!j.apply_url || seen.has(j.external_id)) return false;
      seen.add(j.external_id);
      return true;
    });

    cached = { jobs: deduped, providers };
    if (deduped.length > 0) {
      jobCache.set(cacheKey, cached, 5 * 60 * 1000);
    }
  }

  // Apply client filters strictly to real API results
  const filtered = cached.jobs.filter((job) => {
    if (params.location) {
      const locNeedle = params.location.toLowerCase();
      const hay = `${job.location} ${job.work_mode}`.toLowerCase();
      if (!hay.includes(locNeedle) && !(locNeedle === 'remote' && job.work_mode === 'Remote')) {
        return false;
      }
    }
    if (params.workMode && params.workMode !== 'All') {
      if (job.work_mode.toLowerCase() !== params.workMode.toLowerCase()) return false;
    }
    if (params.employmentType && params.employmentType !== 'All') {
      if (job.employment_type.toLowerCase() !== params.employmentType.toLowerCase()) return false;
    }
    if (params.experienceLevel && params.experienceLevel !== 'All') {
      if (job.experience_level.toLowerCase() !== params.experienceLevel.toLowerCase()) return false;
    }
    if (params.minSalary && params.minSalary > 0) {
      const salaryVal = job.salary_max ?? job.salary_min;
      if (!salaryVal || salaryVal < params.minSalary) return false;
    }
    if (params.skill) {
      const skNeedle = params.skill.toLowerCase();
      const hay = `${job.skills.join(' ')} ${job.title} ${job.description}`.toLowerCase();
      if (!hay.includes(skNeedle)) return false;
    }
    if (params.postedWithinDays && params.postedWithinDays > 0 && job.posted_date) {
      const postedMs = Date.parse(job.posted_date);
      if (!Number.isNaN(postedMs)) {
        const diffDays = (Date.now() - postedMs) / (1000 * 60 * 60 * 24);
        if (diffDays > params.postedWithinDays) return false;
      }
    }
    return true;
  });

  const enriched = filtered.map((job) =>
    attachMatchEstimate(job, userContext.skills, userContext.resumeText, userContext.targetRole)
  );

  let notice: string | null = null;
  if (!configured.adzuna && !configured.serpapi) {
    notice =
      cached.jobs.length > 0
        ? 'Showing live listings from public Remotive & Arbeitnow APIs. Configure ADZUNA_APP_ID / ADZUNA_APP_KEY or SERPAPI_KEY in environment secrets to include Adzuna and Google Jobs feeds.'
        : 'Live job feeds are currently unreachable and Adzuna / SerpAPI keys are not configured. No listings were fabricated.';
  }

  return {
    jobs: enriched,
    providers_used: cached.providers,
    configured_providers: configured,
    notice,
  };
}
