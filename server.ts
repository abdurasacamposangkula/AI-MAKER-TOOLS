// server.ts
import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import {
  createProvider,
  createStudioProject,
  deleteProvider,
  deleteStudioProject,
  getProviderById,
  isAllowedSecretEnvName,
  listProjectsForUser,
  listProviders,
  listRecentHealthLogs,
  recordProviderHealthCheck,
  updateProvider,
} from './src/db/queries.ts';
import {
  requireAdmin,
  requireAuth,
  type AuthRequest,
} from './src/middleware/auth.ts';
import {
  generateStoryboardWithRouting,
  testProviderConnection,
  validateProviderBaseUrl,
} from './src/server/providers.ts';
import type { AuthHeaderType, ProviderType } from './src/types/studio.ts';

const ALLOWED_PROVIDER_TYPES = new Set<ProviderType>([
  'gemini',
  'openai_compatible',
  'anthropic',
  'openrouter',
  'ollama',
]);

const ALLOWED_AUTH_HEADERS = new Set<AuthHeaderType>([
  'platform_gemini',
  'bearer',
  'x-api-key',
  'none',
]);

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  // Allow Capacitor Android WebView and configured APP_URL origins without wildcard CORS
  const allowedOrigins = new Set<string>([
    'capacitor://localhost',
    'http://localhost',
    'https://localhost',
  ]);
  if (process.env['APP_URL']) {
    try {
      allowedOrigins.add(new URL(process.env['APP_URL']).origin);
    } catch {
      // Ignore malformed APP_URL
    }
  }

  app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin && allowedOrigins.has(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader(
        'Access-Control-Allow-Methods',
        'GET,POST,PATCH,DELETE,OPTIONS',
      );
      res.setHeader(
        'Access-Control-Allow-Headers',
        'Authorization,Content-Type',
      );
    }
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/me', requireAuth, (req: AuthRequest, res) => {
    res.json({ user: req.dbUser });
  });

  app.get('/api/providers', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const [providers, logs] = await Promise.all([
        listProviders(),
        listRecentHealthLogs(12),
      ]);
      res.json({ providers, logs });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to load providers';
      res.status(500).json({ error: message });
    }
  });

  app.post(
    '/api/admin/providers',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const name = typeof body['name'] === 'string' ? body['name'].trim() : '';
        const rawSlug =
          typeof body['slug'] === 'string' ? body['slug'].trim() : '';
        const slug = (rawSlug || name)
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-')
          .replace(/^-+|-+$/g, '');
        const providerType = String(body['providerType'] ?? '') as ProviderType;
        const baseUrlRaw =
          typeof body['baseUrl'] === 'string' ? body['baseUrl'].trim() : '';
        const defaultModel =
          typeof body['defaultModel'] === 'string'
            ? body['defaultModel'].trim()
            : '';
        const secretEnvVar =
          typeof body['secretEnvVar'] === 'string'
            ? body['secretEnvVar'].trim().toUpperCase()
            : '';
        const authHeaderType = String(
          body['authHeaderType'] ?? 'bearer',
        ) as AuthHeaderType;
        const isEnabled = Boolean(body['isEnabled'] ?? true);
        const priority = Math.max(
          1,
          Math.min(100, Number(body['priority']) || 10),
        );
        const timeoutMs = Math.max(
          3000,
          Math.min(60000, Number(body['timeoutMs']) || 20000),
        );
        const maxTokens = Math.max(
          256,
          Math.min(16384, Number(body['maxTokens']) || 2048),
        );
        const availableModels = Array.isArray(body['availableModels'])
          ? body['availableModels'].filter(
              (m): m is string => typeof m === 'string' && m.trim().length > 0,
            )
          : defaultModel
            ? [defaultModel]
            : [];

        if (!name || !slug || !defaultModel) {
          res.status(400).json({
            error: 'Provider name, slug, and default model are required.',
          });
          return;
        }
        if (!ALLOWED_PROVIDER_TYPES.has(providerType)) {
          res.status(400).json({ error: 'Unsupported provider type.' });
          return;
        }
        if (!ALLOWED_AUTH_HEADERS.has(authHeaderType)) {
          res.status(400).json({ error: 'Unsupported auth header type.' });
          return;
        }
        if (!isAllowedSecretEnvName(secretEnvVar)) {
          res.status(400).json({
            error:
              'Invalid or restricted server environment variable name. Use uppercase letters, digits, and underscores (e.g. CUSTOM_PROVIDER_API_KEY).',
          });
          return;
        }

        const safeBaseUrl = validateProviderBaseUrl(baseUrlRaw);
        const created = await createProvider({
          slug,
          name,
          providerType,
          baseUrl: safeBaseUrl,
          defaultModel,
          availableModels,
          secretEnvVar,
          authHeaderType,
          isEnabled,
          priority,
          timeoutMs,
          maxTokens,
          createdByUserId: req.dbUser!.id,
        });

        res.status(201).json({ provider: created });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to create provider';
        res.status(400).json({ error: message });
      }
    },
  );

  app.patch(
    '/api/admin/providers/:id',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid provider ID.' });
          return;
        }

        const existing = await getProviderById(id);
        if (!existing) {
          res.status(404).json({ error: 'Provider not found.' });
          return;
        }

        const body = (req.body ?? {}) as Record<string, unknown>;
        const updates: Parameters<typeof updateProvider>[1] = {};

        if (typeof body['name'] === 'string' && body['name'].trim()) {
          updates.name = body['name'].trim();
        }
        if (typeof body['providerType'] === 'string') {
          const pt = body['providerType'] as ProviderType;
          if (!ALLOWED_PROVIDER_TYPES.has(pt)) {
            res.status(400).json({ error: 'Unsupported provider type.' });
            return;
          }
          updates.providerType = pt;
        }
        if (typeof body['baseUrl'] === 'string') {
          updates.baseUrl = validateProviderBaseUrl(body['baseUrl']);
        }
        if (
          typeof body['defaultModel'] === 'string' &&
          body['defaultModel'].trim()
        ) {
          updates.defaultModel = body['defaultModel'].trim();
        }
        if (Array.isArray(body['availableModels'])) {
          updates.availableModels = body['availableModels'].filter(
            (m): m is string => typeof m === 'string' && m.trim().length > 0,
          );
        }
        if (typeof body['secretEnvVar'] === 'string') {
          const envName = body['secretEnvVar'].trim().toUpperCase();
          if (!isAllowedSecretEnvName(envName)) {
            res.status(400).json({
              error: 'Restricted or invalid server environment variable name.',
            });
            return;
          }
          updates.secretEnvVar = envName;
        }
        if (typeof body['authHeaderType'] === 'string') {
          const aht = body['authHeaderType'] as AuthHeaderType;
          if (!ALLOWED_AUTH_HEADERS.has(aht)) {
            res.status(400).json({ error: 'Unsupported auth header type.' });
            return;
          }
          updates.authHeaderType = aht;
        }
        if (typeof body['isEnabled'] === 'boolean') {
          updates.isEnabled = body['isEnabled'];
        }
        if (body['priority'] !== undefined) {
          updates.priority = Math.max(
            1,
            Math.min(100, Number(body['priority']) || existing.priority),
          );
        }
        if (body['timeoutMs'] !== undefined) {
          updates.timeoutMs = Math.max(
            3000,
            Math.min(60000, Number(body['timeoutMs']) || existing.timeoutMs),
          );
        }
        if (body['maxTokens'] !== undefined) {
          updates.maxTokens = Math.max(
            256,
            Math.min(16384, Number(body['maxTokens']) || existing.maxTokens),
          );
        }

        const updated = await updateProvider(id, updates);
        res.json({ provider: updated });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to update provider';
        res.status(400).json({ error: message });
      }
    },
  );

  app.delete(
    '/api/admin/providers/:id',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid provider ID.' });
          return;
        }

        const existing = await getProviderById(id);
        if (!existing) {
          res.status(404).json({ error: 'Provider not found.' });
          return;
        }
        if (existing.slug === 'google-gemini') {
          res.status(400).json({
            error: 'The built-in Google Gemini Studio provider cannot be deleted.',
          });
          return;
        }

        const deleted = await deleteProvider(id);
        res.json({ deleted });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to delete provider';
        res.status(500).json({ error: message });
      }
    },
  );

  app.post(
    '/api/admin/providers/:id/test',
    requireAuth,
    requireAdmin,
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid provider ID.' });
          return;
        }

        const provider = await getProviderById(id);
        if (!provider) {
          res.status(404).json({ error: 'Provider not found.' });
          return;
        }

        const testResult = await testProviderConnection(provider);
        const updatedProvider = await recordProviderHealthCheck({
          providerId: provider.id,
          status: testResult.status,
          latencyMs: testResult.latencyMs,
          modelsCount: testResult.modelsCount,
          discoveredModels: testResult.discoveredModels,
          message: testResult.message,
          checkedByUserId: req.dbUser!.id,
        });

        res.json({
          result: testResult,
          provider: updatedProvider,
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Connection test failed unexpectedly.';
        res.status(500).json({ error: message });
      }
    },
  );

  app.get('/api/projects', requireAuth, async (req: AuthRequest, res) => {
    try {
      const projects = await listProjectsForUser(req.dbUser!.id);
      res.json({ projects });
    } catch (error) {
      const message =
        error instanceof Error ? error.message : 'Failed to load projects';
      res.status(500).json({ error: message });
    }
  });

  app.post(
    '/api/studio/generate',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const body = (req.body ?? {}) as Record<string, unknown>;
        const title =
          typeof body['title'] === 'string' ? body['title'].trim() : '';
        const logline =
          typeof body['logline'] === 'string' ? body['logline'].trim() : '';
        const stylePreset =
          typeof body['stylePreset'] === 'string' && body['stylePreset'].trim()
            ? body['stylePreset'].trim()
            : 'Cel-Shaded Anime';
        const aspectRatio =
          typeof body['aspectRatio'] === 'string' && body['aspectRatio'].trim()
            ? body['aspectRatio'].trim()
            : '16:9';
        const fps = Math.max(12, Math.min(60, Number(body['fps']) || 24));
        const sceneCount = Math.max(
          2,
          Math.min(8, Number(body['sceneCount']) || 4),
        );
        const providerSlug =
          typeof body['providerSlug'] === 'string'
            ? body['providerSlug'].trim()
            : 'auto';

        if (!title || !logline) {
          res.status(400).json({
            error: 'Project title and animation premise are required.',
          });
          return;
        }

        const providers = await listProviders();
        const generated = await generateStoryboardWithRouting(
          providers,
          providerSlug,
          {
            title,
            logline,
            stylePreset,
            aspectRatio,
            fps,
            sceneCount,
          },
        );

        const project = await createStudioProject({
          userId: req.dbUser!.id,
          title,
          aspectRatio,
          stylePreset,
          fps,
          logline,
          scenes: generated.scenes,
          providerSlug: generated.providerSlug,
          modelUsed: generated.modelUsed,
        });

        res.status(201).json({
          project,
          routing: {
            providerSlug: generated.providerSlug,
            providerName: generated.providerName,
            modelUsed: generated.modelUsed,
            latencyMs: generated.latencyMs,
          },
        });
      } catch (error) {
        const message =
          error instanceof Error
            ? error.message
            : 'Storyboard generation failed.';
        res.status(502).json({ error: message });
      }
    },
  );

  app.delete(
    '/api/projects/:id',
    requireAuth,
    async (req: AuthRequest, res) => {
      try {
        const id = Number(req.params['id']);
        if (!Number.isInteger(id) || id <= 0) {
          res.status(400).json({ error: 'Invalid project ID.' });
          return;
        }
        const deleted = await deleteStudioProject(id, req.dbUser!.id);
        if (!deleted) {
          res.status(404).json({ error: 'Project not found.' });
          return;
        }
        res.json({ deleted: true });
      } catch (error) {
        const message =
          error instanceof Error ? error.message : 'Failed to delete project';
        res.status(500).json({ error: message });
      }
    },
  );

  if (process.env['NODE_ENV'] !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      const indexPath = path.join(distDir, 'index.html');
      if (fs.existsSync(indexPath)) {
        res.sendFile(indexPath);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const PORT = Number(process.env['PORT'] || 3000);
  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ANIMAX AI STUDIO server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Server startup failed:', err);
  process.exit(1);
});
