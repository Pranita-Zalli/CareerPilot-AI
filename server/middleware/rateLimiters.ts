import crypto from 'crypto';
import rateLimit, { ipKeyGenerator, type Options } from 'express-rate-limit';
import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../auth';

function parseLimitEnv(envName: string, fallback: number): number {
  const raw = process.env[envName];
  if (!raw) return fallback;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function getSafeIpKey(req: Request): string {
  return ipKeyGenerator(req.ip || '127.0.0.1');
}

function getUserOrIpKey(req: Request): string {
  const authReq = req as AuthenticatedRequest;
  if (authReq.user?.id) {
    return `user:${authReq.user.id}`;
  }
  return `ip:${getSafeIpKey(req)}`;
}

function getHashedAccountKey(req: Request): string {
  const rawEmail = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  if (!rawEmail) {
    return `ip:${getSafeIpKey(req)}`;
  }
  const emailHash = crypto.createHash('sha256').update(rawEmail).digest('hex').slice(0, 24);
  return `acct:${emailHash}`;
}

function buildLimiter(config: {
  windowMs: number;
  limit: number;
  message: string;
  skipSuccessfulRequests?: boolean;
  keyGenerator?: Options['keyGenerator'];
}) {
  return rateLimit({
    windowMs: config.windowMs,
    limit: config.limit,
    standardHeaders: 'draft-7',
    legacyHeaders: false,
    skipSuccessfulRequests: config.skipSuccessfulRequests ?? false,
    keyGenerator: config.keyGenerator ?? getSafeIpKey,
    handler: (req: Request, res: Response) => {
      const resetTime = (req as Request & { rateLimit?: { resetTime?: Date } }).rateLimit?.resetTime;
      const retryAfterSeconds = resetTime
        ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
        : Math.ceil(config.windowMs / 1000);

      res.setHeader('Retry-After', String(retryAfterSeconds));
      res.status(429).json({
        error: config.message,
        retry_after_seconds: retryAfterSeconds,
      });
    },
  });
}

const FIFTEEN_MINUTES = 15 * 60 * 1000;
const ONE_HOUR = 60 * 60 * 1000;

// --- A. Authentication rate limits ---

export const loginIpLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_LOGIN_IP_MAX', 5),
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `login-ip:${getSafeIpKey(req)}`,
  message: 'Too many failed sign-in attempts from this network. Please wait before trying again.',
});

export const loginAccountLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_LOGIN_ACCOUNT_MAX', 8),
  skipSuccessfulRequests: true,
  keyGenerator: getHashedAccountKey,
  message: 'Too many failed sign-in attempts for this account. Please wait before trying again.',
});

export const signupLimiter = buildLimiter({
  windowMs: ONE_HOUR,
  limit: parseLimitEnv('RATE_LIMIT_SIGNUP_MAX', 5),
  keyGenerator: (req) => `signup-ip:${getSafeIpKey(req)}`,
  message: 'Too many account creation attempts. Please try again later.',
});

export const sensitiveAuthLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_SENSITIVE_AUTH_MAX', 5),
  skipSuccessfulRequests: true,
  keyGenerator: (req) => `auth-sensitive:${getUserOrIpKey(req)}`,
  message: 'Too many failed security verification attempts. Please try again later.',
});

// --- B. AI endpoint rate limits (per authenticated user) ---

export const resumeAnalysisLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_RESUME_ANALYZE_MAX', 10),
  keyGenerator: (req) => `ai-resume-analyze:${getUserOrIpKey(req)}`,
  message: 'Resume analysis rate limit reached. Please wait a few minutes before analyzing another resume.',
});

export const resumeBuilderAssistLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_RESUME_ASSIST_MAX', 20),
  keyGenerator: (req) => `ai-resume-assist:${getUserOrIpKey(req)}`,
  message: 'AI writing assistant rate limit reached. Please try again shortly.',
});

export const companyResearchLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_COMPANY_RESEARCH_MAX', 10),
  keyGenerator: (req) => `ai-company-research:${getUserOrIpKey(req)}`,
  message: 'Company research rate limit reached. Please wait before researching another company.',
});

export const interviewAiLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_INTERVIEW_AI_MAX', 30),
  keyGenerator: (req) => `ai-interview:${getUserOrIpKey(req)}`,
  message: 'Interview practice AI rate limit reached. Please take a short break before continuing.',
});

export const roadmapGenerateLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_ROADMAP_GENERATE_MAX', 6),
  keyGenerator: (req) => `ai-roadmap:${getUserOrIpKey(req)}`,
  message: 'Career roadmap generation limit reached. Please wait before generating another roadmap.',
});

export const assistantChatLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_ASSISTANT_CHAT_MAX', 25),
  keyGenerator: (req) => `ai-assistant:${getUserOrIpKey(req)}`,
  message: 'AI Career Assistant message limit reached. Please wait a few minutes before sending more messages.',
});

// --- C. External job search rate limit (per authenticated user) ---

export const jobSearchLimiter = buildLimiter({
  windowMs: FIFTEEN_MINUTES,
  limit: parseLimitEnv('RATE_LIMIT_JOB_SEARCH_MAX', 20),
  keyGenerator: (req) => `job-search:${getUserOrIpKey(req)}`,
  message: 'Job search rate limit reached. Please wait a few minutes before running another search.',
});
