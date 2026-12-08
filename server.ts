import 'dotenv/config';
import express from 'express';
import cookieParser from 'cookie-parser';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import authAndProfileRoutes from './server/routes/authAndProfile';
import careerFeaturesRoutes from './server/routes/careerFeatures';
import { verifyCsrfProtection } from './server/auth';
import { createSecurityHeadersMiddleware, trustedCorsMiddleware } from './server/middleware/security';
import './server/db';

// const PORT = 3000;
const PORT = Number(process.env.PORT) || 3000;
const isProd = process.env.NODE_ENV === 'production';

function parseTrustProxyHops(): number {
  const raw = process.env.TRUST_PROXY_HOPS;
  if (!raw) return 1;
  const parsed = Number.parseInt(raw, 10);
  return Number.isFinite(parsed) && parsed >= 0 ? parsed : 1;
}

async function startServer() {
  const app = express();

  app.set('trust proxy', parseTrustProxyHops());
  app.disable('x-powered-by');
  app.use(createSecurityHeadersMiddleware(isProd));
  app.use(cookieParser());
  app.use(express.json({ limit: '2mb' }));
  app.use(express.urlencoded({ extended: true, limit: '2mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', app: 'CareerPilot AI' });
  });

  app.use('/api', trustedCorsMiddleware);
  app.use('/api', verifyCsrfProtection);
  app.use('/api', authAndProfileRoutes);
  app.use('/api', careerFeaturesRoutes);

  // API 404 fallback
  app.use('/api', (_req, res) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Global error handler (including multer file size errors)
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err.message?.includes('File too large')) {
      res.status(400).json({ error: 'Uploaded file exceeds the 8 MB limit.' });
      return;
    }
    res.status(500).json({ error: 'An unexpected server error occurred.' });
  });

  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`CareerPilot AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start CareerPilot AI server:', err);
  process.exit(1);
});
