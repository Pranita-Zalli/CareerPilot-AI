import helmet from 'helmet';
import type { NextFunction, Request, RequestHandler, Response } from 'express';

function parseCsvEnv(value: string | undefined): string[] {
  if (!value) return [];
  return value
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);
}

export function getTrustedOrigins(): Set<string> {
  const origins = new Set<string>(parseCsvEnv(process.env.ALLOWED_ORIGINS));
  if (process.env.APP_URL) {
    try {
      origins.add(new URL(process.env.APP_URL).origin);
    } catch {
      // Ignore malformed APP_URL placeholder
    }
  }
  return origins;
}

export function isRequestFromTrustedOrigin(req: Request, candidateOrigin: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(candidateOrigin);
  } catch {
    return false;
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return false;
  }

  const trustedOrigins = getTrustedOrigins();
  if (trustedOrigins.has(parsed.origin)) {
    return true;
  }

  // Same-origin host match (supports reverse proxies via X-Forwarded-Host)
  const forwardedHost = req.get('x-forwarded-host')?.split(',')[0]?.trim().toLowerCase();
  const directHost = req.get('host')?.trim().toLowerCase();
  const candidateHost = parsed.host.toLowerCase();

  if (forwardedHost && candidateHost === forwardedHost) {
    return true;
  }
  if (directHost && candidateHost === directHost) {
    return true;
  }

  return false;
}

export function createSecurityHeadersMiddleware(isProd: boolean): RequestHandler {
  const extraFrameAncestors = parseCsvEnv(process.env.ALLOWED_FRAME_ANCESTORS);
  const frameAncestors = isProd
    ? ["'self'", ...extraFrameAncestors]
    : [
        "'self'",
        'https://aistudio.google.com',
        'https://*.google.com',
        'https://*.googleusercontent.com',
        ...extraFrameAncestors,
      ];

  const enableUpgradeInsecure =
    isProd &&
    process.env.DISABLE_UPGRADE_INSECURE_REQUESTS !== 'true' &&
    Boolean(process.env.APP_URL?.startsWith('https://'));

  return helmet({
    // Managed via CSP frame-ancestors instead of legacy X-Frame-Options
    frameguard: false,
    // Keep external font/CDN resources & OAuth/apply popups working smoothly
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: { policy: 'same-origin-allow-popups' },
    crossOriginResourcePolicy: { policy: 'same-site' },
    xContentTypeOptions: true,
    referrerPolicy: { policy: 'strict-origin-when-cross-origin' },
    strictTransportSecurity: isProd
      ? {
          maxAge: 31536000,
          includeSubDomains: true,
        }
      : false,
    contentSecurityPolicy: {
      useDefaults: false,
      directives: {
        defaultSrc: ["'self'"],
        baseUri: ["'self'"],
        objectSrc: ["'none'"],
        formAction: ["'self'"],
        frameAncestors,
        // Production forbids inline/eval scripts. Vite React Refresh requires inline preamble in dev mode only.
        scriptSrc: isProd ? ["'self'"] : ["'self'", "'unsafe-inline'"],
        // Recharts inline SVG styles & Google Fonts stylesheets require inline style attributes and fonts.googleapis.com.
        styleSrc: ["'self'", "'unsafe-inline'", 'https://fonts.googleapis.com'],
        fontSrc: ["'self'", 'https://fonts.gstatic.com', 'data:'],
        imgSrc: ["'self'", 'data:', 'blob:'],
        connectSrc: isProd ? ["'self'"] : ["'self'", 'ws:', 'wss:'],
        ...(enableUpgradeInsecure ? { upgradeInsecureRequests: [] } : {}),
      },
    },
  });
}

export function trustedCorsMiddleware(req: Request, res: Response, next: NextFunction): void {
  const origin = req.get('origin');
  if (!origin) {
    next();
    return;
  }

  const trustedOrigins = getTrustedOrigins();
  const isSameHost = isRequestFromTrustedOrigin(req, origin);

  if (trustedOrigins.has(origin) || isSameHost) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, X-CSRF-Token, X-Requested-With');
  }

  if (req.method === 'OPTIONS') {
    if (trustedOrigins.has(origin) || isSameHost) {
      res.status(204).end();
    } else {
      res.status(403).json({ error: 'Origin not allowed.' });
    }
    return;
  }

  next();
}
