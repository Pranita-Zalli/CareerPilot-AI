import { GoogleGenAI, Type, ThinkingLevel } from '@google/genai';

const DEFAULT_MODEL = 'gemini-4-hydrogen';
const FALLBACK_MODEL = 'gemini-3.1-flash-lite';

export class AiServiceError extends Error {
  statusCode: number;
  retryable: boolean;
  constructor(message: string, statusCode = 502, retryable = true) {
    super(message);
    this.name = 'AiServiceError';
    this.statusCode = statusCode;
    this.retryable = retryable;
  }
}

export interface RetryOptions {
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  formatError?: boolean;
  sleepFn?: (ms: number) => Promise<void>;
  onRetry?: (info: { attempt: number; delayMs: number; error: unknown }) => void;
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new AiServiceError(
      'Google Gemini API key is not configured. Please verify GEMINI_API_KEY in Settings > Secrets.',
      503,
      false
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

export function isGeminiConfigured(): boolean {
  const key = process.env.GEMINI_API_KEY?.trim();
  return Boolean(key && key !== 'MY_GEMINI_API_KEY');
}

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY?.trim());
}

export function extractErrorStatus(err: unknown): number | null {
  if (err && typeof err === 'object') {
    const rec = err as Record<string, unknown>;
    for (const key of ['status', 'statusCode', 'code']) {
      const val = rec[key];
      if (typeof val === 'number' && val >= 100 && val <= 599) return val;
    }
    if (rec.error && typeof rec.error === 'object') {
      const nestedCode = (rec.error as Record<string, unknown>).code;
      if (typeof nestedCode === 'number' && nestedCode >= 100 && nestedCode <= 599) {
        return nestedCode;
      }
    }
  }
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const match = msg.match(/\b(400|401|403|404|422|429|500|502|503|504)\b/);
  return match ? Number(match[1]) : null;
}

export function isPermanentAiError(err: unknown): boolean {
  if (err instanceof AiServiceError && !err.retryable) return true;
  const status = extractErrorStatus(err);
  if (status === 400 || status === 401 || status === 403 || status === 404 || status === 422) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('api_key_invalid') ||
    msg.includes('api key not valid') ||
    msg.includes('invalid api key') ||
    msg.includes('permission_denied') ||
    msg.includes('unauthenticated') ||
    msg.includes('invalid_argument') ||
    msg.includes('not_found') ||
    msg.includes('failed_precondition') ||
    msg.includes('not configured')
  );
}

export function isTransientAiError(err: unknown): boolean {
  if (isPermanentAiError(err)) return false;
  const status = extractErrorStatus(err);
  if (status === 429 || status === 500 || status === 502 || status === 503 || status === 504) {
    return true;
  }
  const msg = (err instanceof Error ? err.message : String(err ?? '')).toLowerCase();
  return (
    msg.includes('unavailable') ||
    msg.includes('high demand') ||
    msg.includes('overloaded') ||
    msg.includes('resource_exhausted') ||
    msg.includes('rate limit') ||
    msg.includes('internal') ||
    msg.includes('deadline_exceeded') ||
    msg.includes('timed out') ||
    msg.includes('timeout') ||
    msg.includes('econnreset') ||
    msg.includes('etimedout') ||
    msg.includes('eai_again') ||
    msg.includes('socket hang up') ||
    msg.includes('fetch failed') ||
    msg.includes('temporarily unavailable')
  );
}

export async function withPromiseTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  label: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error(`${label} timed out after ${timeoutMs}ms`)),
          timeoutMs
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function withRetry<T>(
  fn: () => Promise<T>,
  optionsOrRetries: number | RetryOptions = {}
): Promise<T> {
  const opts: RetryOptions =
    typeof optionsOrRetries === 'number' ? { maxRetries: optionsOrRetries } : optionsOrRetries;
  const maxRetries = Math.max(0, Math.min(opts.maxRetries ?? 3, 3));
  const baseDelayMs = opts.baseDelayMs ?? 1000;
  const maxDelayMs = opts.maxDelayMs ?? 8000;
  const shouldFormat = opts.formatError ?? true;
  const sleep = opts.sleepFn ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));

  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    try {
      return await fn();
    } catch (err: unknown) {
      lastError = err;
      if (!isTransientAiError(err) || attempt === maxRetries) {
        break;
      }
      const jitter = Math.floor(Math.random() * 250);
      const delayMs = Math.min(maxDelayMs, baseDelayMs * Math.pow(2, attempt) + jitter);
      opts.onRetry?.({ attempt: attempt + 1, delayMs, error: err });
      await sleep(delayMs);
    }
  }
  throw shouldFormat ? formatAiError(lastError) : lastError;
}

export function formatAiError(err: unknown): AiServiceError {
  if (err instanceof AiServiceError) return err;
  const status = extractErrorStatus(err);
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();

  if (lower.includes('not configured')) {
    return new AiServiceError(msg, 503, false);
  }
  if (
    status === 401 ||
    status === 403 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('permission_denied') ||
    lower.includes('unauthenticated')
  ) {
    return new AiServiceError(
      'Gemini API authentication failed. Please verify your API key in Settings > Secrets.',
      502,
      false
    );
  }
  if (status === 400 || lower.includes('invalid_argument')) {
    return new AiServiceError(
      'The AI request could not be processed due to an invalid input format. Please adjust your input and try again.',
      400,
      false
    );
  }
  if (status === 429 || lower.includes('resource_exhausted') || lower.includes('rate limit')) {
    return new AiServiceError(
      'The AI service is temporarily rate-limited. Please wait a moment and try again.',
      429,
      true
    );
  }
  if (
    status === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return new AiServiceError(
      'The AI model is temporarily experiencing high demand. Please wait a few seconds and try again.',
      503,
      true
    );
  }
  if (
    status === 500 ||
    status === 502 ||
    status === 504 ||
    lower.includes('internal') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timed out') ||
    lower.includes('timeout') ||
    lower.includes('econnreset') ||
    lower.includes('fetch failed')
  ) {
    return new AiServiceError(
      'The AI service encountered a temporary delay or interruption. Please try again in a moment.',
      503,
      true
    );
  }
  return new AiServiceError(
    'Unable to complete the AI request right now. Please try again in a moment.',
    502,
    true
  );
}

async function generateWithRetryAndFallback<T>(
  runForModel: (model: string, thinkingLevel: ThinkingLevel) => Promise<T>,
  options: { timeoutMs?: number; maxRetries?: number } = {}
): Promise<T> {
  const timeoutMs = options.timeoutMs ?? 35000;
  const maxRetries = options.maxRetries ?? 3;

  try {
    return await withRetry(
      () =>
        withPromiseTimeout(
          runForModel(DEFAULT_MODEL, ThinkingLevel.LOW),
          timeoutMs,
          `Gemini (${DEFAULT_MODEL})`
        ),
      { maxRetries, formatError: false }
    );
  } catch (primaryErr: unknown) {
    // Only fall back to lite model on transient availability/timeout errors, never on permanent errors
    if (isPermanentAiError(primaryErr) || !isTransientAiError(primaryErr)) {
      throw formatAiError(primaryErr);
    }
    try {
      return await withRetry(
        () =>
          withPromiseTimeout(
            runForModel(FALLBACK_MODEL, ThinkingLevel.MINIMAL),
            timeoutMs,
            `Gemini (${FALLBACK_MODEL})`
          ),
        { maxRetries: 1, baseDelayMs: 1000, formatError: false }
      );
    } catch (fallbackErr: unknown) {
      throw formatAiError(fallbackErr);
    }
  }
}

async function callGroqJson<T>(systemPrompt: string, userPrompt: string): Promise<T | null> {
  const apiKey = process.env.GROQ_API_KEY?.trim();
  if (!apiKey) return null;

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 18000);

  try {
    const res = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'llama-3.3-70b-versatile',
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: userPrompt },
        ],
      }),
      signal: controller.signal,
    });

    if (!res.ok) return null;
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const content = data.choices?.[0]?.message?.content;
    if (!content) return null;
    return JSON.parse(content) as T;
  } catch {
    return null;
  } finally {
    clearTimeout(timeout);
  }
}

function parseAiJsonObject(rawText: string | undefined | null): Record<string, unknown> {
  const trimmed = (rawText ?? '').trim();
  if (!trimmed) {
    throw new AiServiceError('The AI service returned an empty analysis response. Please try again.', 502, true);
  }
  const withoutFences = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim();

  try {
    const parsed = JSON.parse(withoutFences);
    if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
      return parsed as Record<string, unknown>;
    }
  } catch {
    const start = withoutFences.indexOf('{');
    const end = withoutFences.lastIndexOf('}');
    if (start !== -1 && end > start) {
      try {
        const extracted = JSON.parse(withoutFences.slice(start, end + 1));
        if (extracted && typeof extracted === 'object' && !Array.isArray(extracted)) {
          return extracted as Record<string, unknown>;
        }
      } catch {
        // fall through
      }
    }
  }
  throw new AiServiceError(
    'The AI returned an unexpected response format. Please retry the analysis.',
    502,
    true
  );
}

function cleanResumePromptText(text: string, maxChars: number): string {
  return text
    .replace(/\u0000/g, '')
    .replace(/\r\n?/g, '\n')
    .replace(/[ \t]+/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
    .slice(0, maxChars);
}

function toCleanStringArray(val: unknown, maxItems = 10): string[] {
  if (!Array.isArray(val)) return [];
  return val
    .map((item) => (typeof item === 'string' ? item.trim() : ''))
    .filter(Boolean)
    .slice(0, maxItems);
}

function toBoundedScore(val: unknown, fallback = 0): number {
  const num = Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(0, Math.min(100, Math.round(num)));
}

function validateAndNormalizeResumeAnalysis(
  raw: Record<string, unknown>,
  hasJd: boolean
) {
  const overallNum = Number(raw.overall_score);
  const atsNum = Number(raw.ats_score);
  if (!Number.isFinite(overallNum) || !Number.isFinite(atsNum)) {
    throw new AiServiceError(
      'The AI returned an incomplete resume score report. Please retry the analysis.',
      502,
      true
    );
  }

  const rawSections =
    raw.section_scores && typeof raw.section_scores === 'object'
      ? (raw.section_scores as Record<string, unknown>)
      : {};

  const section_scores = {
    structure: toBoundedScore(rawSections.structure, toBoundedScore(atsNum)),
    skills: toBoundedScore(rawSections.skills, toBoundedScore(overallNum)),
    experience: toBoundedScore(rawSections.experience, toBoundedScore(overallNum)),
    education: toBoundedScore(rawSections.education, toBoundedScore(overallNum)),
    projects: toBoundedScore(rawSections.projects, toBoundedScore(overallNum)),
    keywords: toBoundedScore(rawSections.keywords, toBoundedScore(atsNum)),
  };

  let role_match_score: number | null = null;
  let jd_comparison: {
    missing_skills: string[];
    experience_gaps: string[];
    suggested_changes: string[];
    match_summary: string;
  } | null = null;

  if (hasJd) {
    role_match_score = Number.isFinite(Number(raw.role_match_score))
      ? toBoundedScore(raw.role_match_score)
      : toBoundedScore(overallNum);
    const rawJd =
      raw.jd_comparison && typeof raw.jd_comparison === 'object'
        ? (raw.jd_comparison as Record<string, unknown>)
        : {};
    jd_comparison = {
      missing_skills: toCleanStringArray(rawJd.missing_skills, 12),
      experience_gaps: toCleanStringArray(rawJd.experience_gaps, 8),
      suggested_changes: toCleanStringArray(rawJd.suggested_changes, 8),
      match_summary:
        typeof rawJd.match_summary === 'string' && rawJd.match_summary.trim()
          ? rawJd.match_summary.trim()
          : 'Role match summary generated based on supplied job description.',
    };
  }

  return {
    overall_score: toBoundedScore(overallNum),
    ats_score: toBoundedScore(atsNum),
    role_match_score,
    section_scores,
    strengths: toCleanStringArray(raw.strengths, 8),
    weaknesses: toCleanStringArray(raw.weaknesses, 8),
    formatting_issues: toCleanStringArray(raw.formatting_issues, 8),
    missing_keywords: toCleanStringArray(raw.missing_keywords, 12),
    improvement_suggestions: toCleanStringArray(raw.improvement_suggestions, 8),
    jd_comparison,
  };
}

export async function analyzeResumeWithAI(params: {
  resumeText: string;
  jobDescription?: string;
  targetRole?: string;
}) {
  const cleanedResume = cleanResumePromptText(params.resumeText, 12000);
  const cleanedJd = params.jobDescription ? cleanResumePromptText(params.jobDescription, 5000) : '';
  const hasJd = cleanedJd.length > 20;

  const systemInstruction = hasJd
    ? 'You are a senior technical recruiter and ATS specialist. Return strict JSON evaluating ATS compatibility, section scores (0-100), concise strengths (3-5 items), weaknesses (3-5 items), formatting_issues (0-5 items), missing_keywords (4-10 items), improvement_suggestions (3-6 concrete items), role_match_score (0-100), and jd_comparison (missing_skills, experience_gaps, suggested_changes, concise 2-sentence match_summary). Base every observation strictly on the resume and job description.'
    : 'You are a senior technical recruiter and ATS specialist. Return strict JSON evaluating ATS compatibility, section scores (0-100), concise strengths (3-5 items), weaknesses (3-5 items), formatting_issues (0-5 items), missing_keywords (4-10 role-relevant skills/keywords), and improvement_suggestions (3-6 concrete items). Base every observation strictly on evidence present in the resume text.';

  const prompt = [
    params.targetRole ? `Target Role: ${params.targetRole}` : '',
    hasJd ? `Target Job Description:\n${cleanedJd}` : '',
    `Resume Content:\n${cleanedResume}`,
  ]
    .filter(Boolean)
    .join('\n\n');

  // Build schema dynamically: omit jd_comparison & role_match_score when no JD is supplied to avoid wasted tokens/latency
  const schemaProperties: Record<string, unknown> = {
    overall_score: { type: Type.INTEGER },
    ats_score: { type: Type.INTEGER },
    section_scores: {
      type: Type.OBJECT,
      properties: {
        structure: { type: Type.INTEGER },
        skills: { type: Type.INTEGER },
        experience: { type: Type.INTEGER },
        education: { type: Type.INTEGER },
        projects: { type: Type.INTEGER },
        keywords: { type: Type.INTEGER },
      },
      required: ['structure', 'skills', 'experience', 'education', 'projects', 'keywords'],
    },
    strengths: { type: Type.ARRAY, items: { type: Type.STRING } },
    weaknesses: { type: Type.ARRAY, items: { type: Type.STRING } },
    formatting_issues: { type: Type.ARRAY, items: { type: Type.STRING } },
    missing_keywords: { type: Type.ARRAY, items: { type: Type.STRING } },
    improvement_suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
  };

  const requiredFields = [
    'overall_score',
    'ats_score',
    'section_scores',
    'strengths',
    'weaknesses',
    'formatting_issues',
    'missing_keywords',
    'improvement_suggestions',
  ];

  if (hasJd) {
    schemaProperties.role_match_score = { type: Type.INTEGER };
    schemaProperties.jd_comparison = {
      type: Type.OBJECT,
      properties: {
        missing_skills: { type: Type.ARRAY, items: { type: Type.STRING } },
        experience_gaps: { type: Type.ARRAY, items: { type: Type.STRING } },
        suggested_changes: { type: Type.ARRAY, items: { type: Type.STRING } },
        match_summary: { type: Type.STRING },
      },
      required: ['missing_skills', 'experience_gaps', 'suggested_changes', 'match_summary'],
    };
    requiredFields.push('role_match_score', 'jd_comparison');
  }

  let rawParsed: Record<string, unknown> | null = null;
  let lastError: unknown = null;

  if (isGeminiConfigured()) {
    const ai = getGeminiClient();
    const geminiAttempts: Array<{
      model: string;
      thinkingLevel: ThinkingLevel;
      timeoutMs: number;
      maxRetries: number;
    }> = [
      { model: DEFAULT_MODEL, thinkingLevel: ThinkingLevel.LOW, timeoutMs: 22000, maxRetries: 1 },
      { model: FALLBACK_MODEL, thinkingLevel: ThinkingLevel.MINIMAL, timeoutMs: 20000, maxRetries: 1 },
    ];

    for (const cfg of geminiAttempts) {
      try {
        const response = await withRetry(
          () =>
            withPromiseTimeout(
              ai.models.generateContent({
                model: cfg.model,
                contents: prompt,
                config: {
                  systemInstruction,
                  thinkingConfig: { thinkingLevel: cfg.thinkingLevel },
                  responseMimeType: 'application/json',
                  responseSchema: {
                    type: Type.OBJECT,
                    properties: schemaProperties,
                    required: requiredFields,
                  },
                },
              }),
              cfg.timeoutMs,
              `Gemini Resume Analysis (${cfg.model})`
            ),
          { maxRetries: cfg.maxRetries, baseDelayMs: 800, formatError: false }
        );
        rawParsed = parseAiJsonObject(response.text);
        break;
      } catch (err: unknown) {
        lastError = err;
        if (isPermanentAiError(err)) {
          throw formatAiError(err);
        }
      }
    }
  }

  if (!rawParsed && isGroqConfigured()) {
    const groqSchemaHint = hasJd
      ? 'Return JSON with keys: overall_score (0-100), ats_score (0-100), role_match_score (0-100), section_scores ({structure,skills,experience,education,projects,keywords}), strengths (string[]), weaknesses (string[]), formatting_issues (string[]), missing_keywords (string[]), improvement_suggestions (string[]), jd_comparison ({missing_skills,experience_gaps,suggested_changes,match_summary}).'
      : 'Return JSON with keys: overall_score (0-100), ats_score (0-100), section_scores ({structure,skills,experience,education,projects,keywords}), strengths (string[]), weaknesses (string[]), formatting_issues (string[]), missing_keywords (string[]), improvement_suggestions (string[]).';
    const groqRes = await callGroqJson<Record<string, unknown>>(
      `${systemInstruction} ${groqSchemaHint}`,
      prompt
    );
    if (groqRes && typeof groqRes === 'object') {
      rawParsed = groqRes;
    }
  }

  if (!rawParsed) {
    if (lastError) {
      throw formatAiError(lastError);
    }
    throw new AiServiceError(
      'No AI provider is configured. Please verify GEMINI_API_KEY or GROQ_API_KEY in Settings > Secrets.',
      503,
      false
    );
  }

  return validateAndNormalizeResumeAnalysis(rawParsed, hasJd);
}

export async function assistResumeBuilderWithAI(params: {
  action: 'summary' | 'project_description' | 'improve_bullet' | 'action_verbs';
  context: string;
  targetRole?: string;
}) {
  const ai = getGeminiClient();

  const instructions: Record<typeof params.action, string> = {
    summary:
      'Write a crisp, ATS-friendly 3-sentence professional summary grounded strictly in the provided background. Return JSON with "suggestions" (array of 2 distinct options) and "action_verbs" (array of 6 strong verbs).',
    project_description:
      'Rewrite the project description into a concise summary plus 3 impact-focused resume bullets using measurable framing (never fabricate numbers; use placeholders like [X%] only if metric is missing). Return JSON with "suggestions" (array of strings) and "action_verbs" (array of 6 verbs).',
    improve_bullet:
      'Rewrite the provided resume bullet into 3 stronger, concise, action-verb-led variations suitable for top employers. Return JSON with "suggestions" (array of 3 strings) and "action_verbs" (array of 6 verbs).',
    action_verbs:
      'Suggest 12 strong, domain-appropriate action verbs and 3 sample bullet starters tailored to the provided role/context. Return JSON with "suggestions" (array of 3 starter phrases) and "action_verbs" (array of 12 verbs).',
  };

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: `Target Role: ${params.targetRole || 'Not specified'}\nContext:\n${params.context.slice(0, 4000)}`,
      config: {
        systemInstruction: instructions[params.action],
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            suggestions: { type: Type.ARRAY, items: { type: Type.STRING } },
            action_verbs: { type: Type.ARRAY, items: { type: Type.STRING } },
          },
          required: ['suggestions', 'action_verbs'],
        },
      },
    })
  );

  return JSON.parse((response.text ?? '{"suggestions":[],"action_verbs":[]}').trim()) as {
    suggestions: string[];
    action_verbs: string[];
  };
}

export async function generateInterviewQuestionWithAI(params: {
  targetRole: string;
  company: string;
  experienceLevel: string;
  interviewType: string;
  difficulty: string;
  previousQuestions: string[];
}) {
  const systemPrompt =
    'You are an experienced hiring manager conducting a realistic job interview. Generate ONE thoughtful, non-repetitive interview question tailored to the role, company, experience level, interview type, and difficulty. Return JSON with keys: question_text (string) and category (string).';
  const userPrompt = [
    `Target Role: ${params.targetRole}`,
    params.company ? `Company: ${params.company}` : 'Company: General / Not specified',
    `Experience Level: ${params.experienceLevel}`,
    `Interview Type: ${params.interviewType}`,
    `Difficulty: ${params.difficulty}`,
    params.previousQuestions.length > 0
      ? `Already asked (do NOT repeat):\n- ${params.previousQuestions.join('\n- ')}`
      : 'This is the first question.',
  ].join('\n');

  const groqResult = await callGroqJson<{ question_text: string; category: string }>(
    systemPrompt,
    userPrompt
  );
  if (groqResult?.question_text) {
    return { ...groqResult, provider: 'Groq' };
  }

  const ai = getGeminiClient();
  const response = await generateWithRetryAndFallback((model, thinkingLevel) =>
    ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            question_text: { type: Type.STRING },
            category: { type: Type.STRING },
          },
          required: ['question_text', 'category'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim()) as {
    question_text: string;
    category: string;
  };
  if (!parsed.question_text?.trim()) {
    throw new AiServiceError(
      'Unable to generate an interview question right now. Please try again.',
      502,
      true
    );
  }
  return { ...parsed, provider: 'Gemini' };
}

export async function evaluateInterviewAnswerWithAI(params: {
  targetRole: string;
  company: string;
  experienceLevel: string;
  interviewType: string;
  difficulty: string;
  questionText: string;
  userAnswer: string;
}) {
  const systemPrompt =
    'You are an interview coach evaluating a candidate answer. Score each dimension 0-100 honestly (relevance_score, technical_accuracy_score, communication_score, completeness_score, overall_score). Provide concise, specific feedback_summary, 2-4 concrete improvement_areas (array of strings), and a well-structured sample_answer. Return strict JSON.';

  const userPrompt = [
    `Role: ${params.targetRole} (${params.experienceLevel})`,
    params.company ? `Company: ${params.company}` : '',
    `Interview Type: ${params.interviewType} | Difficulty: ${params.difficulty}`,
    `Question: ${params.questionText}`,
    `Candidate Answer:\n${params.userAnswer.slice(0, 6000)}`,
  ]
    .filter(Boolean)
    .join('\n');

  const groqResult = await callGroqJson<{
    relevance_score: number;
    technical_accuracy_score: number;
    communication_score: number;
    completeness_score: number;
    overall_score: number;
    feedback_summary: string;
    improvement_areas: string[];
    sample_answer: string;
  }>(systemPrompt, userPrompt);

  if (groqResult && typeof groqResult.overall_score === 'number') {
    return { ...groqResult, provider: 'Groq' };
  }

  const ai = getGeminiClient();
  const response = await generateWithRetryAndFallback((model, thinkingLevel) =>
    ai.models.generateContent({
      model,
      contents: userPrompt,
      config: {
        systemInstruction: systemPrompt,
        thinkingConfig: { thinkingLevel },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            relevance_score: { type: Type.INTEGER },
            technical_accuracy_score: { type: Type.INTEGER },
            communication_score: { type: Type.INTEGER },
            completeness_score: { type: Type.INTEGER },
            overall_score: { type: Type.INTEGER },
            feedback_summary: { type: Type.STRING },
            improvement_areas: { type: Type.ARRAY, items: { type: Type.STRING } },
            sample_answer: { type: Type.STRING },
          },
          required: [
            'relevance_score',
            'technical_accuracy_score',
            'communication_score',
            'completeness_score',
            'overall_score',
            'feedback_summary',
            'improvement_areas',
            'sample_answer',
          ],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text ?? '{}').trim());
  return { ...parsed, provider: 'Gemini' };
}

export async function generateCareerRoadmapWithAI(params: {
  targetRole: string;
  education: string;
  experience: string;
  currentSkills: string[];
  interests: string[];
  weeklyHours: number;
}) {
  const ai = getGeminiClient();

  const prompt = [
    `Target Role: ${params.targetRole}`,
    `Education: ${params.education || 'Not specified'}`,
    `Experience: ${params.experience || 'Not specified'}`,
    `Current Skills: ${params.currentSkills.join(', ') || 'None specified'}`,
    `Interests: ${params.interests.join(', ') || 'Not specified'}`,
    `Weekly Learning Time: ${params.weeklyHours} hours/week`,
    'Build a practical, phased career roadmap with 3 to 4 learning phases and 10 to 14 actionable tasks spanning task_type values: "skill", "project", "certification", "practice", and "interview".',
  ].join('\n');

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents: prompt,
      config: {
        systemInstruction:
          'You are a career strategist and engineering mentor. Build a realistic, structured learning roadmap tailored to the user background and weekly study hours. Return strict JSON.',
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            title: { type: Type.STRING },
            skill_assessment: { type: Type.STRING },
            required_skills: { type: Type.ARRAY, items: { type: Type.STRING } },
            phases: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  index: { type: Type.INTEGER },
                  title: { type: Type.STRING },
                  duration_weeks: { type: Type.INTEGER },
                  goal: { type: Type.STRING },
                },
                required: ['index', 'title', 'duration_weeks', 'goal'],
              },
            },
            tasks: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  phase_index: { type: Type.INTEGER },
                  phase_title: { type: Type.STRING },
                  task_type: { type: Type.STRING },
                  title: { type: Type.STRING },
                  description: { type: Type.STRING },
                  estimated_hours: { type: Type.INTEGER },
                },
                required: [
                  'phase_index',
                  'phase_title',
                  'task_type',
                  'title',
                  'description',
                  'estimated_hours',
                ],
              },
            },
          },
          required: ['title', 'skill_assessment', 'required_skills', 'phases', 'tasks'],
        },
      },
    })
  );

  return JSON.parse((response.text ?? '{}').trim());
}

export async function chatCareerAssistantWithAI(params: {
  history: Array<{ role: 'user' | 'assistant'; content: string }>;
  message: string;
  contextBlock: string;
}) {
  const ai = getGeminiClient();

  const systemInstruction = [
    'You are CareerPilot AI, a concise, practical, encouraging career copilot.',
    'Help the user with job search strategies, resume improvements, identifying missing skills, interview preparation, employer research guidance, and career roadmaps.',
    'Use ONLY the user context explicitly provided below. Never fabricate job listings, company facts, salaries, or scores. When giving estimates or suggestions, label them clearly as guidance.',
    'Format answers cleanly with short paragraphs and bullet points so they are effortless to scan in a side drawer.',
    params.contextBlock ? `\nAuthorized User Context:\n${params.contextBlock}` : '\nNo user context was shared for this message.',
  ].join('\n');

  const contents = [
    ...params.history.slice(-10).map((m) => ({
      role: m.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: m.content }],
    })),
    { role: 'user', parts: [{ text: params.message }] },
  ];

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: DEFAULT_MODEL,
      contents,
      config: {
        systemInstruction,
        thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      },
    })
  );

  return {
    reply: (response.text ?? 'I could not generate a response right now. Please try again.').trim(),
    provider: 'Gemini',
  };
}

export {
  getGeminiClient,
  DEFAULT_MODEL,
  FALLBACK_MODEL,
  withRetry,
  generateWithRetryAndFallback,
  callGroqJson,
};
