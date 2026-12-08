import { ThinkingLevel } from '@google/genai';
import {
  getGeminiClient,
  DEFAULT_MODEL,
  FALLBACK_MODEL,
  callGroqJson,
  formatAiError,
  isGeminiConfigured,
  isGroqConfigured,
  isPermanentAiError,
  isTransientAiError,
  withPromiseTimeout,
  withRetry,
} from './aiService';
import { TtlCache, sanitizeHttpUrl } from '../utils/cache';

const FAST_GEMINI_FALLBACK_MODEL = FALLBACK_MODEL;

export interface CompanyOpening {
  title: string;
  location: string;
  url: string;
  posted_at: string;
  is_internship: boolean;
}

export interface CompanyResearchPayload {
  company_name: string;
  overview: string;
  industry: string;
  headquarters: string;
  year_founded: string;
  website: string;
  career_page: string;
  company_size: string;
  products: string[];
  services: string[];
  business_areas: string[];
  tech_stack: string[];
  verified_technologies: string[];
  ai_inferred_technologies: string[];
  important_technical_skills: string[];
  company_culture: {
    work_environment: string;
    values_and_mission: string;
    employee_insights: string;
  };
  hiring_trends: string;
  hiring_opportunities: {
    current_openings: CompanyOpening[];
    internship_opportunities: string;
    required_skills: string[];
    suggested_fresher_roles: string[];
  };
  recent_news: Array<{
    title: string;
    date: string;
    source: string;
    url: string;
    snippet: string;
  }>;
  ai_insights: {
    culture_summary: string;
    recruitment_signals: string[];
    commonly_requested_skills: string[];
    interview_prep_topics: string[];
    skills_to_learn: string[];
    technologies_to_practice: string[];
    preparation_topics: string[];
    fresher_application_tips: string[];
  };
  sources: Array<{
    title: string;
    url: string;
    date?: string;
    provider: string;
  }>;
  ai_provider: string;
  search_provider: string;
  fetched_at: string;
}

export class CompanyResearchError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 502) {
    super(message);
    this.statusCode = statusCode;
  }
}

const companyCache = new TtlCache<CompanyResearchPayload>(40);

export function validateCompanyInput(raw: string): string {
  const cleaned = raw.trim().replace(/\s+/g, ' ');
  if (!cleaned) {
    throw new CompanyResearchError('Please enter a company name before starting research.', 400);
  }
  if (cleaned.length < 2) {
    throw new CompanyResearchError('Company name must be at least 2 characters long.', 400);
  }
  if (cleaned.length > 100) {
    throw new CompanyResearchError('Company name is too long. Please enter up to 100 characters.', 400);
  }
  if (!/[a-zA-Z0-9]/.test(cleaned)) {
    throw new CompanyResearchError(
      'Invalid company name. Please enter a real employer name using letters or numbers.',
      400
    );
  }
  return cleaned;
}

async function fetchWithTimeout(url: string, timeoutMs = 10000): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, label: string): Promise<T> {
  return withPromiseTimeout(promise, timeoutMs, label);
}

function parseAiJsonSafely(rawText: string | undefined | null): Record<string, unknown> {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new Error('AI returned an empty response.');
  }
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    return JSON.parse(withoutFences) as Record<string, unknown>;
  } catch {
    const start = withoutFences.indexOf('{');
    const end = withoutFences.lastIndexOf('}');
    if (start !== -1 && end > start) {
      return JSON.parse(withoutFences.slice(start, end + 1)) as Record<string, unknown>;
    }
    throw new Error('AI returned malformed JSON that could not be parsed.');
  }
}

function toStringList(value: unknown, max = 12): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, max);
}

interface SerpContext {
  snippets: string;
  knowledgeGraph: Record<string, unknown> | null;
  careerUrlCandidate: string;
  websiteCandidate: string;
  news: Array<{ title: string; date: string; source: string; url: string; snippet: string }>;
  openings: CompanyOpening[];
  sources: Array<{ title: string; url: string; date?: string; provider: string }>;
  usedSerpApi: boolean;
  serpFailed: boolean;
}

async function fetchSerpApiCompanyContext(companyName: string): Promise<SerpContext> {
  const apiKey = process.env.SERPAPI_KEY?.trim();
  if (!apiKey) {
    return {
      snippets: '',
      knowledgeGraph: null,
      careerUrlCandidate: '',
      websiteCandidate: '',
      news: [],
      openings: [],
      sources: [],
      usedSerpApi: false,
      serpFailed: false,
    };
  }

  const sources: Array<{ title: string; url: string; date?: string; provider: string }> = [];
  const news: Array<{ title: string; date: string; source: string; url: string; snippet: string }> = [];
  const openings: CompanyOpening[] = [];
  const snippetLines: string[] = [];
  let knowledgeGraph: Record<string, unknown> | null = null;
  let websiteCandidate = '';
  let careerUrlCandidate = '';
  let usedSerpApi = false;
  let serpFailed = false;

  const searchUrl = new URL('https://serpapi.com/search.json');
  searchUrl.searchParams.set('engine', 'google');
  searchUrl.searchParams.set(
    'q',
    `${companyName} company overview founded headquarters products careers tech stack`
  );
  searchUrl.searchParams.set('num', '8');
  searchUrl.searchParams.set('api_key', apiKey);

  const newsUrl = new URL('https://serpapi.com/search.json');
  newsUrl.searchParams.set('engine', 'google_news');
  newsUrl.searchParams.set('q', `${companyName} company`);
  newsUrl.searchParams.set('api_key', apiKey);

  const jobsUrl = new URL('https://serpapi.com/search.json');
  jobsUrl.searchParams.set('engine', 'google_jobs');
  jobsUrl.searchParams.set('q', `${companyName} careers jobs`);
  jobsUrl.searchParams.set('api_key', apiKey);

  const [searchOutcome, newsOutcome, jobsOutcome] = await Promise.allSettled([
    fetchWithTimeout(searchUrl.toString(), 10000),
    fetchWithTimeout(newsUrl.toString(), 10000),
    fetchWithTimeout(jobsUrl.toString(), 10000),
  ]);

  if (searchOutcome.status === 'fulfilled' && searchOutcome.value.ok) {
    usedSerpApi = true;
    try {
      const sData = (await searchOutcome.value.json()) as {
        knowledge_graph?: Record<string, unknown>;
        organic_results?: Array<{ title?: string; link?: string; snippet?: string; date?: string }>;
      };

      if (sData.knowledge_graph) {
        knowledgeGraph = sData.knowledge_graph;
        snippetLines.push(`Knowledge Graph: ${JSON.stringify(sData.knowledge_graph).slice(0, 2200)}`);
        if (typeof sData.knowledge_graph.website === 'string') {
          websiteCandidate = sanitizeHttpUrl(sData.knowledge_graph.website);
        }
      }

      for (const r of (sData.organic_results ?? []).slice(0, 8)) {
        const cleanUrl = sanitizeHttpUrl(r.link);
        if (cleanUrl) {
          sources.push({
            title: r.title ?? companyName,
            url: cleanUrl,
            date: r.date,
            provider: 'SerpAPI',
          });
          if (!careerUrlCandidate && /career|jobs/i.test(`${r.title ?? ''} ${cleanUrl}`)) {
            careerUrlCandidate = cleanUrl;
          }
          if (!websiteCandidate && !/wikipedia|linkedin|glassdoor|indeed|crunchbase|bloomberg|reuters/i.test(cleanUrl)) {
            websiteCandidate = cleanUrl;
          }
        }
        if (r.snippet) {
          snippetLines.push(`- ${r.title ?? 'Result'}: ${r.snippet}`);
        }
      }
    } catch {
      serpFailed = true;
    }
  } else {
    serpFailed = true;
  }

  if (newsOutcome.status === 'fulfilled' && newsOutcome.value.ok) {
    usedSerpApi = true;
    try {
      const nData = (await newsOutcome.value.json()) as {
        news_results?: Array<{
          title?: string;
          link?: string;
          date?: string;
          source?: { name?: string };
          snippet?: string;
        }>;
      };
      for (const n of (nData.news_results ?? []).slice(0, 6)) {
        const cleanUrl = sanitizeHttpUrl(n.link);
        if (n.title && cleanUrl) {
          news.push({
            title: n.title,
            date: n.date ?? 'Recent',
            source: n.source?.name ?? 'News',
            url: cleanUrl,
            snippet: n.snippet ?? '',
          });
          sources.push({
            title: n.title,
            url: cleanUrl,
            date: n.date,
            provider: 'SerpAPI News',
          });
        }
      }
    } catch {
      // non-fatal
    }
  }

  if (jobsOutcome.status === 'fulfilled' && jobsOutcome.value.ok) {
    usedSerpApi = true;
    try {
      const jData = (await jobsOutcome.value.json()) as {
        jobs_results?: Array<{
          title?: string;
          company_name?: string;
          location?: string;
          detected_extensions?: { posted_at?: string };
          apply_options?: Array<{ link?: string }>;
          share_link?: string;
        }>;
      };
      const needleTokens = companyName
        .toLowerCase()
        .replace(/[^a-z0-9\s]/g, ' ')
        .split(/\s+/)
        .filter((t) => t.length >= 2);

      for (const j of (jData.jobs_results ?? []).slice(0, 12)) {
        const jobCompany = (j.company_name ?? '').toLowerCase();
        const matchesCompany =
          needleTokens.length > 0 &&
          (jobCompany.includes(companyName.toLowerCase()) ||
            needleTokens.every((t) => jobCompany.includes(t)));
        if (!matchesCompany || !j.title) continue;

        const url = sanitizeHttpUrl(j.apply_options?.[0]?.link ?? j.share_link ?? '');
        openings.push({
          title: j.title,
          location: j.location || 'See listing',
          url,
          posted_at: j.detected_extensions?.posted_at || '',
          is_internship: /intern|student|apprentice|co-op|graduate/i.test(j.title),
        });
        if (openings.length >= 6) break;
      }
    } catch {
      // non-fatal
    }
  }

  return {
    snippets: snippetLines.join('\n'),
    knowledgeGraph,
    careerUrlCandidate,
    websiteCandidate,
    news,
    openings,
    sources,
    usedSerpApi,
    serpFailed,
  };
}

const STRUCTURED_SYSTEM_INSTRUCTION = `You are a factual career research analyst for CareerPilot AI.
Analyze the provided search results and produce a structured JSON company research report.
STRICT RULES:
1. If the company does not appear to be a real, verifiable organization in the search results or public knowledge, set "company_found": false and explain briefly in "not_found_reason". Do NOT fabricate fake companies, facts, news, URLs, or job openings.
2. Clearly distinguish verified information present in the sources from AI-generated inferences.
3. Only include URLs that are real official URLs or present in the provided sources. If unknown, return an empty string "".
4. Never fabricate job openings. For hiring_opportunities.internship_opportunities, summarize only what is verifiable or state that candidates should check the official careers page for seasonal internship cycles.
5. If a factual field (like year_founded or company_size) is unavailable, return "Not publicly verified".
6. Return valid JSON ONLY with these exact keys:
{
  "company_found": boolean,
  "not_found_reason": string,
  "company_name": string,
  "overview": string,
  "industry": string,
  "headquarters": string,
  "year_founded": string,
  "website": string,
  "career_page": string,
  "company_size": string,
  "products": string[],
  "services": string[],
  "business_areas": string[],
  "verified_technologies": string[],
  "ai_inferred_technologies": string[],
  "important_technical_skills": string[],
  "company_culture": {
    "work_environment": string,
    "values_and_mission": string,
    "employee_insights": string
  },
  "hiring_trends": string,
  "hiring_opportunities": {
    "internship_opportunities": string,
    "required_skills": string[],
    "suggested_fresher_roles": string[]
  },
  "recent_news": [
    { "title": string, "date": string, "source": string, "url": string, "snippet": string }
  ],
  "ai_insights": {
    "culture_summary": string,
    "recruitment_signals": string[],
    "commonly_requested_skills": string[],
    "interview_prep_topics": string[],
    "skills_to_learn": string[],
    "technologies_to_practice": string[],
    "preparation_topics": string[],
    "fresher_application_tips": string[]
  }
}`;

function extractGroundingSources(
  response: { candidates?: Array<{ groundingMetadata?: { groundingChunks?: Array<{ web?: { uri?: string; title?: string } }> } }> },
  seenUrls: Set<string>
): Array<{ title: string; url: string; date?: string; provider: string }> {
  const added: Array<{ title: string; url: string; date?: string; provider: string }> = [];
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  for (const chunk of chunks) {
    const uri = sanitizeHttpUrl(chunk.web?.uri);
    if (uri && !seenUrls.has(uri)) {
      seenUrls.add(uri);
      added.push({
        title: chunk.web?.title || uri,
        url: uri,
        provider: 'Google Search Grounding',
      });
    }
  }
  return added;
}

async function runSinglePassGroundedResearch(
  companyName: string,
  seenUrls: Set<string>
): Promise<{
  parsed: Record<string, unknown> | null;
  groundedNotes: string;
  sources: Array<{ title: string; url: string; date?: string; provider: string }>;
  model: string;
}> {
  const ai = getGeminiClient();
  const prompt = [
    `Use Google Search to research the employer "${companyName}".`,
    'Verify whether this is a real, publicly verifiable company. Gather official overview, industry, headquarters, year founded, official website, official careers page, company size, main products, services, business areas, verified technologies, culture, hiring trends, internship programs, and recent news with dates and real URLs.',
    'If this is NOT a real, verifiable organization, set "company_found": false and explain in "not_found_reason".',
    'Output ONLY a single valid JSON object matching the exact schema in your system instructions. Do not include markdown commentary outside the JSON.',
  ].join('\n');

  const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel; timeoutMs: number; maxRetries: number }> = [
    { model: DEFAULT_MODEL, thinkingLevel: ThinkingLevel.LOW, timeoutMs: 35000, maxRetries: 2 },
    { model: FAST_GEMINI_FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 30000, maxRetries: 1 },
  ];

  let lastError: unknown;
  for (const cfg of attempts) {
    try {
      const response = await withRetry(
        () =>
          withTimeout(
            ai.models.generateContent({
              model: cfg.model,
              contents: prompt,
              config: {
                systemInstruction: STRUCTURED_SYSTEM_INSTRUCTION,
                tools: [{ googleSearch: {} }],
                thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
              },
            }),
            cfg.timeoutMs,
            `Gemini Google Search (${cfg.model})`
          ),
        { maxRetries: cfg.maxRetries, baseDelayMs: 1000, formatError: false }
      );

      const sources = extractGroundingSources(response, seenUrls);
      const rawText = (response.text ?? '').trim();
      if (!rawText) {
        throw new Error(`Gemini Google Search (${cfg.model}) returned an empty response.`);
      }

      try {
        const parsed = parseAiJsonSafely(rawText);
        return { parsed, groundedNotes: rawText, sources, model: cfg.model };
      } catch {
        // Model returned prose instead of strict JSON; preserve grounded prose and sources for Step 3 structuring
        return { parsed: null, groundedNotes: rawText, sources, model: cfg.model };
      }
    } catch (err: unknown) {
      lastError = err;
      if (isPermanentAiError(err)) {
        throw err;
      }
    }
  }

  throw lastError;
}

async function structureWithGemini(
  prompt: string
): Promise<{ data: Record<string, unknown>; model: string }> {
  const ai = getGeminiClient();
  const attempts: Array<{ model: string; thinkingLevel: ThinkingLevel; timeoutMs: number; maxRetries: number }> = [
    { model: DEFAULT_MODEL, thinkingLevel: ThinkingLevel.LOW, timeoutMs: 35000, maxRetries: 2 },
    { model: FAST_GEMINI_FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 30000, maxRetries: 1 },
  ];
  let lastError: unknown;

  for (const cfg of attempts) {
    try {
      const response = await withRetry(
        () =>
          withTimeout(
            ai.models.generateContent({
              model: cfg.model,
              contents: prompt,
              config: {
                systemInstruction: STRUCTURED_SYSTEM_INSTRUCTION,
                thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
                responseMimeType: 'application/json',
              },
            }),
            cfg.timeoutMs,
            `Gemini (${cfg.model})`
          ),
        { maxRetries: cfg.maxRetries, baseDelayMs: 1000, formatError: false }
      );
      return { data: parseAiJsonSafely(response.text), model: cfg.model };
    } catch (err: unknown) {
      lastError = err;
      if (isPermanentAiError(err)) {
        break;
      }
    }
  }

  throw lastError;
}

export function normalizeCompanyResearchPayload(
  raw: Record<string, unknown>,
  fallbackName = 'Unknown Company'
): CompanyResearchPayload {
  const cultureObj = (
    raw.company_culture && typeof raw.company_culture === 'object' ? raw.company_culture : {}
  ) as Record<string, unknown>;

  const hiringObj = (
    raw.hiring_opportunities && typeof raw.hiring_opportunities === 'object'
      ? raw.hiring_opportunities
      : {}
  ) as Record<string, unknown>;

  const aiInsightsObj = (
    raw.ai_insights && typeof raw.ai_insights === 'object' ? raw.ai_insights : {}
  ) as Record<string, unknown>;

  const verifiedTech = toStringList(raw.verified_technologies, 12);
  const inferredTech = toStringList(raw.ai_inferred_technologies, 12);
  const existingStack = toStringList(raw.tech_stack, 15);
  const mergedTechStack = Array.from(
    new Set([...verifiedTech, ...inferredTech, ...existingStack])
  ).slice(0, 15);

  const sanitizedOpenings: CompanyOpening[] = Array.isArray(hiringObj.current_openings)
    ? hiringObj.current_openings
        .map((item: unknown) => {
          const j = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
          return {
            title: typeof j.title === 'string' ? j.title.trim() : '',
            location: typeof j.location === 'string' && j.location.trim() ? j.location.trim() : 'See listing',
            url: sanitizeHttpUrl(j.url),
            posted_at: typeof j.posted_at === 'string' ? j.posted_at.trim() : '',
            is_internship: Boolean(j.is_internship),
          };
        })
        .filter((j) => j.title.length > 0)
        .slice(0, 6)
    : [];

  const sanitizedNews = (Array.isArray(raw.recent_news) ? raw.recent_news : [])
    .map((item: unknown) => {
      const n = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      return {
        title: typeof n.title === 'string' && n.title.trim() ? n.title.trim() : '',
        date: typeof n.date === 'string' && n.date.trim() ? n.date.trim() : 'Date not listed',
        source: typeof n.source === 'string' && n.source.trim() ? n.source.trim() : 'Web',
        url: sanitizeHttpUrl(n.url),
        snippet: typeof n.snippet === 'string' ? n.snippet.trim() : '',
      };
    })
    .filter((n) => n.title.length > 0)
    .slice(0, 6);

  const sanitizedSources = (Array.isArray(raw.sources) ? raw.sources : [])
    .map((item: unknown) => {
      const s = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
      const url = sanitizeHttpUrl(s.url);
      if (!url) return null;
      return {
        title: typeof s.title === 'string' && s.title.trim() ? s.title.trim() : url,
        url,
        date: typeof s.date === 'string' && s.date.trim() ? s.date.trim() : undefined,
        provider: typeof s.provider === 'string' && s.provider.trim() ? s.provider.trim() : 'Web',
      };
    })
    .filter((s): s is NonNullable<typeof s> => s !== null)
    .slice(0, 12);

  return {
    company_name:
      typeof raw.company_name === 'string' && raw.company_name.trim()
        ? raw.company_name.trim()
        : fallbackName,
    overview:
      typeof raw.overview === 'string' && raw.overview.trim()
        ? raw.overview.trim()
        : 'Public overview was not available from search sources.',
    industry:
      typeof raw.industry === 'string' && raw.industry.trim()
        ? raw.industry.trim()
        : 'Not publicly verified',
    headquarters:
      typeof raw.headquarters === 'string' && raw.headquarters.trim()
        ? raw.headquarters.trim()
        : 'Not publicly verified',
    year_founded:
      typeof raw.year_founded === 'string' && raw.year_founded.trim()
        ? raw.year_founded.trim()
        : 'Not publicly verified',
    website: sanitizeHttpUrl(raw.website),
    career_page: sanitizeHttpUrl(raw.career_page),
    company_size:
      typeof raw.company_size === 'string' && raw.company_size.trim()
        ? raw.company_size.trim()
        : 'Not publicly verified',
    products: toStringList(raw.products, 10),
    services: toStringList(raw.services, 10),
    business_areas: toStringList(raw.business_areas, 8),
    tech_stack: mergedTechStack,
    verified_technologies: verifiedTech,
    ai_inferred_technologies: inferredTech,
    important_technical_skills: toStringList(raw.important_technical_skills, 12),
    company_culture: {
      work_environment:
        typeof cultureObj.work_environment === 'string' && cultureObj.work_environment.trim()
          ? cultureObj.work_environment.trim()
          : 'Not publicly verified',
      values_and_mission:
        typeof cultureObj.values_and_mission === 'string' && cultureObj.values_and_mission.trim()
          ? cultureObj.values_and_mission.trim()
          : 'Not publicly verified',
      employee_insights:
        typeof cultureObj.employee_insights === 'string' && cultureObj.employee_insights.trim()
          ? cultureObj.employee_insights.trim()
          : 'Not publicly verified',
    },
    hiring_trends:
      typeof raw.hiring_trends === 'string' && raw.hiring_trends.trim()
        ? raw.hiring_trends.trim()
        : 'Not publicly verified',
    hiring_opportunities: {
      current_openings: sanitizedOpenings,
      internship_opportunities:
        typeof hiringObj.internship_opportunities === 'string' &&
        hiringObj.internship_opportunities.trim()
          ? hiringObj.internship_opportunities.trim()
          : 'Check the official careers page for seasonal student and internship programs.',
      required_skills: toStringList(hiringObj.required_skills, 12),
      suggested_fresher_roles: toStringList(hiringObj.suggested_fresher_roles, 8),
    },
    recent_news: sanitizedNews,
    ai_insights: {
      culture_summary:
        typeof aiInsightsObj.culture_summary === 'string' ? aiInsightsObj.culture_summary.trim() : '',
      recruitment_signals: toStringList(aiInsightsObj.recruitment_signals, 8),
      commonly_requested_skills: toStringList(aiInsightsObj.commonly_requested_skills, 10),
      interview_prep_topics: toStringList(aiInsightsObj.interview_prep_topics, 10),
      skills_to_learn: toStringList(aiInsightsObj.skills_to_learn, 10),
      technologies_to_practice: toStringList(aiInsightsObj.technologies_to_practice, 10),
      preparation_topics: toStringList(aiInsightsObj.preparation_topics, 8),
      fresher_application_tips: toStringList(aiInsightsObj.fresher_application_tips, 8),
    },
    sources: sanitizedSources,
    ai_provider: typeof raw.ai_provider === 'string' ? raw.ai_provider : '',
    search_provider: typeof raw.search_provider === 'string' ? raw.search_provider : 'None',
    fetched_at:
      typeof raw.fetched_at === 'string' && raw.fetched_at.trim()
        ? raw.fetched_at
        : new Date().toISOString(),
  };
}

export async function researchCompany(rawCompanyName: string): Promise<CompanyResearchPayload> {
  const companyName = validateCompanyInput(rawCompanyName);
  const key = companyName.toLowerCase();
  const cached = companyCache.get(key);
  if (cached) return cached;

  const hasGemini = isGeminiConfigured();
  const hasGroq = isGroqConfigured();
  if (!hasGemini && !hasGroq) {
    throw new CompanyResearchError(
      'No AI provider is configured. Please set GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
      503
    );
  }

  // Step 1: Collect live web facts, news, and current openings from SerpAPI (if configured)
  const serpData = await fetchSerpApiCompanyContext(companyName);

  const mergedSources: Array<{ title: string; url: string; date?: string; provider: string }> = [
    ...serpData.sources,
  ];
  const seenUrls = new Set(mergedSources.map((s) => s.url));
  let searchProvider = serpData.usedSerpApi ? 'SerpAPI' : 'None';
  let groundedNotes = serpData.snippets;

  let parsed: Record<string, unknown> | null = null;
  let aiProvider = '';
  let geminiError: string | null = null;
  let geminiStatusCode = 502;

  // Step 2: When SerpAPI did not supply search context, run single-pass Gemini Google Search grounded research
  if (!groundedNotes && hasGemini) {
    try {
      const grounded = await runSinglePassGroundedResearch(companyName, seenUrls);
      if (grounded.sources.length > 0) {
        mergedSources.push(...grounded.sources);
      }
      if (grounded.groundedNotes) {
        groundedNotes = grounded.groundedNotes;
        searchProvider = 'Google Search Grounding';
      }
      if (grounded.parsed) {
        parsed = grounded.parsed;
        aiProvider = `Gemini (${grounded.model})`;
      }
    } catch (err: unknown) {
      if (isPermanentAiError(err)) {
        const formatted = formatAiError(err);
        throw new CompanyResearchError(formatted.message, formatted.statusCode);
      }
      const formatted = formatAiError(err);
      geminiError = formatted.message;
      geminiStatusCode = formatted.statusCode;
      // If search grounding failed transiently, Step 3 below still attempts structured synthesis or Groq fallback
    }
  }

  // Step 3: Structure and synthesize report using Gemini (if not already produced in Step 2) with automatic Groq fallback
  if (!parsed) {
    const analysisPrompt = [
      `Requested Company Name: "${companyName}"`,
      groundedNotes
        ? `Live Web Search Context:\n${groundedNotes.slice(0, 11000)}`
        : 'Live Web Search Context: Unavailable for this query. Be conservative—only confirm well-known real companies and clearly mark unverified details as "Not publicly verified". If the name is unknown or appears invalid/non-existent, set company_found=false.',
      serpData.news.length > 0
        ? `Verified Recent News (SerpAPI):\n${JSON.stringify(serpData.news)}`
        : '',
      serpData.openings.length > 0
        ? `Verified Current Job Openings (SerpAPI Google Jobs):\n${JSON.stringify(serpData.openings)}`
        : 'Verified Current Job Openings: None returned from search.',
      serpData.websiteCandidate ? `Candidate Official Website: ${serpData.websiteCandidate}` : '',
      serpData.careerUrlCandidate ? `Candidate Careers Page: ${serpData.careerUrlCandidate}` : '',
      'Return the structured company research report as valid JSON following the exact schema.',
    ]
      .filter(Boolean)
      .join('\n\n');

    if (hasGemini) {
      try {
        const result = await structureWithGemini(analysisPrompt);
        parsed = result.data;
        aiProvider = `Gemini (${result.model})`;
      } catch (err: unknown) {
        const formatted = formatAiError(err);
        geminiError = formatted.message;
        geminiStatusCode = isTransientAiError(err) ? formatted.statusCode : 502;
      }
    }

    if (!parsed && hasGroq) {
      const groqResult = await callGroqJson<Record<string, unknown>>(
        STRUCTURED_SYSTEM_INSTRUCTION,
        analysisPrompt
      );
      if (groqResult && typeof groqResult === 'object') {
        parsed = groqResult;
        aiProvider = 'Groq';
      }
    }
  }

  if (!parsed) {
    throw new CompanyResearchError(
      geminiError ||
        'Company research providers are temporarily unavailable or experiencing high demand. Please retry in a moment.',
      geminiStatusCode
    );
  }

  if (parsed.company_found === false) {
    const reason =
      typeof parsed.not_found_reason === 'string' && parsed.not_found_reason.trim()
        ? parsed.not_found_reason.trim()
        : `No reliable public information could be found for "${companyName}". Please verify the spelling or try the company's full official name.`;
    throw new CompanyResearchError(reason, 404);
  }

  const websiteUrl = sanitizeHttpUrl(parsed.website) || serpData.websiteCandidate;
  const careerPageUrl = sanitizeHttpUrl(parsed.career_page) || serpData.careerUrlCandidate;
  const rawHiring = (
    parsed.hiring_opportunities && typeof parsed.hiring_opportunities === 'object'
      ? parsed.hiring_opportunities
      : {}
  ) as Record<string, unknown>;

  const payload = normalizeCompanyResearchPayload(
    {
      ...parsed,
      website: websiteUrl,
      career_page: careerPageUrl,
      recent_news: serpData.news.length > 0 ? serpData.news : parsed.recent_news,
      hiring_opportunities: {
        ...rawHiring,
        current_openings: serpData.openings,
      },
      sources: mergedSources,
      ai_provider: aiProvider,
      search_provider: searchProvider,
      fetched_at: new Date().toISOString(),
    },
    companyName
  );

  companyCache.set(key, payload, 15 * 60 * 1000);
  return payload;
}
