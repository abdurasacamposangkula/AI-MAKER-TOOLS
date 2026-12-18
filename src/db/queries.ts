// src/db/queries.ts
import { desc, eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  aiProviders,
  providerHealthLogs,
  studioProjects,
  users,
} from './schema.ts';
import type {
  AiProviderRecord,
  AuthHeaderType,
  ProviderHealthLogRecord,
  ProviderStatus,
  ProviderType,
  StoryboardScene,
  StudioProjectRecord,
  StudioUser,
  UserRole,
} from '../types/studio.ts';

function parseStringArray(raw: string): string[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed)
      ? parsed.filter((item): item is string => typeof item === 'string')
      : [];
  } catch {
    return [];
  }
}

function parseStoryboard(raw: string): StoryboardScene[] {
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoryboardScene[]) : [];
  } catch {
    return [];
  }
}

const BLOCKED_ENV_PREFIXES = [
  'SQL_',
  'DATABASE_',
  'FIREBASE_',
  'ADMIN_',
  'GOOGLE_APPLICATION_',
  'SESSION_',
  'JWT_',
  'APP_URL',
  'SUPABASE_SERVICE_',
];

export function isAllowedSecretEnvName(envName: string): boolean {
  if (!envName) return true;
  if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(envName)) return false;
  return !BLOCKED_ENV_PREFIXES.some((prefix) => envName.startsWith(prefix));
}

export function isEnvSecretConfigured(envName: string): boolean {
  if (!envName || !isAllowedSecretEnvName(envName)) return false;
  const val = process.env[envName];
  return Boolean(val && val.trim().length > 0 && val !== 'MY_GEMINI_API_KEY');
}

function mapProviderRow(
  row: typeof aiProviders.$inferSelect,
): AiProviderRecord {
  return {
    id: row.id,
    slug: row.slug,
    name: row.name,
    providerType: row.providerType as ProviderType,
    baseUrl: row.baseUrl,
    defaultModel: row.defaultModel,
    availableModels: parseStringArray(row.availableModels),
    secretEnvVar: row.secretEnvVar,
    envConfigured: isEnvSecretConfigured(row.secretEnvVar),
    authHeaderType: row.authHeaderType as AuthHeaderType,
    isEnabled: row.isEnabled,
    priority: row.priority,
    timeoutMs: row.timeoutMs,
    maxTokens: row.maxTokens,
    lastStatus: row.lastStatus as ProviderStatus,
    lastLatencyMs: row.lastLatencyMs,
    lastError: row.lastError,
    lastCheckedAt: row.lastCheckedAt ? row.lastCheckedAt.toISOString() : null,
    updatedAt: row.updatedAt.toISOString(),
  };
}

function mapProjectRow(
  row: typeof studioProjects.$inferSelect,
): StudioProjectRecord {
  return {
    id: row.id,
    title: row.title,
    aspectRatio: row.aspectRatio,
    stylePreset: row.stylePreset,
    fps: row.fps,
    logline: row.logline,
    scenes: parseStoryboard(row.storyboardJson),
    providerSlug: row.providerSlug,
    modelUsed: row.modelUsed,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName: string | null,
): Promise<StudioUser> {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    const configuredAdminEmail = (process.env['ADMIN_EMAIL'] ?? '').trim().toLowerCase();
    const isConfiguredAdmin =
      configuredAdminEmail.length > 0 &&
      email.trim().toLowerCase() === configuredAdminEmail;

    if (existing.length > 0) {
      const current = existing[0];
      const nextRole: UserRole =
        isConfiguredAdmin || current.role === 'admin' ? 'admin' : 'creator';

      if (
        current.email !== email ||
        current.displayName !== displayName ||
        current.role !== nextRole
      ) {
        const updated = await db
          .update(users)
          .set({ email, displayName, role: nextRole })
          .where(eq(users.id, current.id))
          .returning();
        const row = updated[0];
        return {
          id: row.id,
          uid: row.uid,
          email: row.email,
          displayName: row.displayName,
          role: row.role as UserRole,
        };
      }
      return {
        id: current.id,
        uid: current.uid,
        email: current.email,
        displayName: current.displayName,
        role: current.role as UserRole,
      };
    }

    const adminCountResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));
    const hasAdmin = (adminCountResult[0]?.count ?? 0) > 0;
    const assignedRole: UserRole =
      isConfiguredAdmin || !hasAdmin ? 'admin' : 'creator';

    const inserted = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName,
        role: assignedRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, displayName },
      })
      .returning();

    const created = inserted[0];
    return {
      id: created.id,
      uid: created.uid,
      email: created.email,
      displayName: created.displayName,
      role: created.role as UserRole,
    };
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function ensureDefaultProviders(userId?: number): Promise<void> {
  try {
    const existing = await db
      .select({ id: aiProviders.id })
      .from(aiProviders)
      .limit(1);

    if (existing.length > 0) return;

    const defaults = [
      {
        slug: 'google-gemini',
        name: 'Google Gemini Studio',
        providerType: 'gemini',
        baseUrl: 'https://generativelanguage.googleapis.com',
        defaultModel: 'gemini-4-hydrogen',
        availableModels: JSON.stringify([
          'gemini-4-hydrogen',
          'gemini-4-neon',
          'gemini-3.5-flash-lite',
        ]),
        secretEnvVar: 'GEMINI_API_KEY',
        authHeaderType: 'platform_gemini',
        isEnabled: true,
        priority: 1,
        timeoutMs: 25000,
        maxTokens: 4096,
        lastStatus: isEnvSecretConfigured('GEMINI_API_KEY')
          ? 'untested'
          : 'unconfigured',
        createdByUserId: userId ?? null,
      },
      {
        slug: 'openai-gateway',
        name: 'OpenAI API',
        providerType: 'openai_compatible',
        baseUrl: 'https://api.openai.com/v1',
        defaultModel: 'gpt-4o-mini',
        availableModels: JSON.stringify(['gpt-4o-mini', 'gpt-4o']),
        secretEnvVar: 'OPENAI_API_KEY',
        authHeaderType: 'bearer',
        isEnabled: false,
        priority: 2,
        timeoutMs: 20000,
        maxTokens: 2048,
        lastStatus: isEnvSecretConfigured('OPENAI_API_KEY')
          ? 'untested'
          : 'unconfigured',
        createdByUserId: userId ?? null,
      },
      {
        slug: 'anthropic-claude',
        name: 'Anthropic Claude',
        providerType: 'anthropic',
        baseUrl: 'https://api.anthropic.com',
        defaultModel: 'claude-3-5-sonnet-latest',
        availableModels: JSON.stringify([
          'claude-3-5-sonnet-latest',
          'claude-3-5-haiku-latest',
        ]),
        secretEnvVar: 'ANTHROPIC_API_KEY',
        authHeaderType: 'x-api-key',
        isEnabled: false,
        priority: 3,
        timeoutMs: 20000,
        maxTokens: 2048,
        lastStatus: isEnvSecretConfigured('ANTHROPIC_API_KEY')
          ? 'untested'
          : 'unconfigured',
        createdByUserId: userId ?? null,
      },
      {
        slug: 'openrouter-mesh',
        name: 'OpenRouter Mesh',
        providerType: 'openrouter',
        baseUrl: 'https://openrouter.ai/api/v1',
        defaultModel: 'google/gemini-2.5-flash',
        availableModels: JSON.stringify([
          'google/gemini-2.5-flash',
          'anthropic/claude-3.5-sonnet',
        ]),
        secretEnvVar: 'OPENROUTER_API_KEY',
        authHeaderType: 'bearer',
        isEnabled: false,
        priority: 4,
        timeoutMs: 20000,
        maxTokens: 2048,
        lastStatus: isEnvSecretConfigured('OPENROUTER_API_KEY')
          ? 'untested'
          : 'unconfigured',
        createdByUserId: userId ?? null,
      },
    ];

    await db.insert(aiProviders).values(defaults).onConflictDoNothing();
  } catch (error) {
    console.error('Failed seeding default providers:', error);
    throw new Error('Failed to initialize provider registry.', { cause: error });
  }
}

export async function listProviders(): Promise<AiProviderRecord[]> {
  try {
    await ensureDefaultProviders();
    const rows = await db
      .select()
      .from(aiProviders)
      .orderBy(aiProviders.priority, aiProviders.id);
    return rows.map(mapProviderRow);
  } catch (error) {
    console.error('Failed listing providers:', error);
    throw new Error('Database query failed while loading providers.', {
      cause: error,
    });
  }
}

export async function getProviderById(
  id: number,
): Promise<AiProviderRecord | null> {
  try {
    const rows = await db
      .select()
      .from(aiProviders)
      .where(eq(aiProviders.id, id))
      .limit(1);
    return rows[0] ? mapProviderRow(rows[0]) : null;
  } catch (error) {
    console.error('Failed loading provider:', error);
    throw new Error('Database query failed while loading provider.', {
      cause: error,
    });
  }
}

export async function getProviderBySlug(
  slug: string,
): Promise<AiProviderRecord | null> {
  try {
    const rows = await db
      .select()
      .from(aiProviders)
      .where(eq(aiProviders.slug, slug))
      .limit(1);
    return rows[0] ? mapProviderRow(rows[0]) : null;
  } catch (error) {
    console.error('Failed loading provider by slug:', error);
    throw new Error('Database query failed while loading provider.', {
      cause: error,
    });
  }
}

export interface CreateProviderInput {
  slug: string;
  name: string;
  providerType: ProviderType;
  baseUrl: string;
  defaultModel: string;
  availableModels: string[];
  secretEnvVar: string;
  authHeaderType: AuthHeaderType;
  isEnabled: boolean;
  priority: number;
  timeoutMs: number;
  maxTokens: number;
  createdByUserId: number;
}

export async function createProvider(
  input: CreateProviderInput,
): Promise<AiProviderRecord> {
  try {
    const initialStatus: ProviderStatus =
      input.authHeaderType === 'none' || isEnvSecretConfigured(input.secretEnvVar)
        ? 'untested'
        : 'unconfigured';

    const inserted = await db
      .insert(aiProviders)
      .values({
        slug: input.slug,
        name: input.name,
        providerType: input.providerType,
        baseUrl: input.baseUrl,
        defaultModel: input.defaultModel,
        availableModels: JSON.stringify(input.availableModels),
        secretEnvVar: input.secretEnvVar,
        authHeaderType: input.authHeaderType,
        isEnabled: input.isEnabled,
        priority: input.priority,
        timeoutMs: input.timeoutMs,
        maxTokens: input.maxTokens,
        lastStatus: initialStatus,
        createdByUserId: input.createdByUserId,
      })
      .returning();

    return mapProviderRow(inserted[0]);
  } catch (error) {
    console.error('Failed creating provider:', error);
    throw new Error('Failed to save provider configuration.', { cause: error });
  }
}

export interface UpdateProviderInput {
  name?: string;
  providerType?: ProviderType;
  baseUrl?: string;
  defaultModel?: string;
  availableModels?: string[];
  secretEnvVar?: string;
  authHeaderType?: AuthHeaderType;
  isEnabled?: boolean;
  priority?: number;
  timeoutMs?: number;
  maxTokens?: number;
}

export async function updateProvider(
  id: number,
  input: UpdateProviderInput,
): Promise<AiProviderRecord | null> {
  try {
    const updates: Partial<typeof aiProviders.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (input.name !== undefined) updates.name = input.name;
    if (input.providerType !== undefined) updates.providerType = input.providerType;
    if (input.baseUrl !== undefined) updates.baseUrl = input.baseUrl;
    if (input.defaultModel !== undefined) updates.defaultModel = input.defaultModel;
    if (input.availableModels !== undefined) {
      updates.availableModels = JSON.stringify(input.availableModels);
    }
    if (input.secretEnvVar !== undefined) updates.secretEnvVar = input.secretEnvVar;
    if (input.authHeaderType !== undefined) updates.authHeaderType = input.authHeaderType;
    if (input.isEnabled !== undefined) updates.isEnabled = input.isEnabled;
    if (input.priority !== undefined) updates.priority = input.priority;
    if (input.timeoutMs !== undefined) updates.timeoutMs = input.timeoutMs;
    if (input.maxTokens !== undefined) updates.maxTokens = input.maxTokens;

    const updated = await db
      .update(aiProviders)
      .set(updates)
      .where(eq(aiProviders.id, id))
      .returning();

    return updated[0] ? mapProviderRow(updated[0]) : null;
  } catch (error) {
    console.error('Failed updating provider:', error);
    throw new Error('Failed to update provider configuration.', { cause: error });
  }
}

export async function deleteProvider(id: number): Promise<boolean> {
  try {
    const deleted = await db
      .delete(aiProviders)
      .where(eq(aiProviders.id, id))
      .returning({ id: aiProviders.id });
    return deleted.length > 0;
  } catch (error) {
    console.error('Failed deleting provider:', error);
    throw new Error('Failed to remove provider.', { cause: error });
  }
}

export async function recordProviderHealthCheck(params: {
  providerId: number;
  status: ProviderStatus;
  latencyMs: number | null;
  modelsCount: number;
  discoveredModels?: string[];
  message: string;
  checkedByUserId: number;
}): Promise<AiProviderRecord | null> {
  try {
    const now = new Date();
    const updatePayload: Partial<typeof aiProviders.$inferInsert> = {
      lastStatus: params.status,
      lastLatencyMs: params.latencyMs,
      lastError: params.status === 'connected' ? null : params.message,
      lastCheckedAt: now,
      updatedAt: now,
    };

    if (params.discoveredModels && params.discoveredModels.length > 0) {
      updatePayload.availableModels = JSON.stringify(
        params.discoveredModels.slice(0, 20),
      );
    }

    const updated = await db
      .update(aiProviders)
      .set(updatePayload)
      .where(eq(aiProviders.id, params.providerId))
      .returning();

    await db.insert(providerHealthLogs).values({
      providerId: params.providerId,
      status: params.status,
      latencyMs: params.latencyMs,
      modelsCount: params.modelsCount,
      message: params.message,
      checkedByUserId: params.checkedByUserId,
    });

    return updated[0] ? mapProviderRow(updated[0]) : null;
  } catch (error) {
    console.error('Failed recording health check:', error);
    throw new Error('Failed to persist provider connection check.', {
      cause: error,
    });
  }
}

export async function listRecentHealthLogs(
  limitCount = 15,
): Promise<ProviderHealthLogRecord[]> {
  try {
    const rows = await db
      .select({
        id: providerHealthLogs.id,
        providerId: providerHealthLogs.providerId,
        providerName: aiProviders.name,
        status: providerHealthLogs.status,
        latencyMs: providerHealthLogs.latencyMs,
        modelsCount: providerHealthLogs.modelsCount,
        message: providerHealthLogs.message,
        checkedAt: providerHealthLogs.checkedAt,
      })
      .from(providerHealthLogs)
      .innerJoin(aiProviders, eq(providerHealthLogs.providerId, aiProviders.id))
      .orderBy(desc(providerHealthLogs.checkedAt))
      .limit(limitCount);

    return rows.map((row) => ({
      id: row.id,
      providerId: row.providerId,
      providerName: row.providerName,
      status: row.status as ProviderStatus,
      latencyMs: row.latencyMs,
      modelsCount: row.modelsCount,
      message: row.message,
      checkedAt: row.checkedAt.toISOString(),
    }));
  } catch (error) {
    console.error('Failed fetching health logs:', error);
    throw new Error('Failed to load connection logs.', { cause: error });
  }
}

export async function listProjectsForUser(
  userId: number,
): Promise<StudioProjectRecord[]> {
  try {
    const rows = await db
      .select()
      .from(studioProjects)
      .where(eq(studioProjects.userId, userId))
      .orderBy(desc(studioProjects.updatedAt));
    return rows.map(mapProjectRow);
  } catch (error) {
    console.error('Failed listing studio projects:', error);
    throw new Error('Failed to load studio projects.', { cause: error });
  }
}

export async function createStudioProject(params: {
  userId: number;
  title: string;
  aspectRatio: string;
  stylePreset: string;
  fps: number;
  logline: string;
  scenes: StoryboardScene[];
  providerSlug: string;
  modelUsed: string;
}): Promise<StudioProjectRecord> {
  try {
    const inserted = await db
      .insert(studioProjects)
      .values({
        userId: params.userId,
        title: params.title,
        aspectRatio: params.aspectRatio,
        stylePreset: params.stylePreset,
        fps: params.fps,
        logline: params.logline,
        storyboardJson: JSON.stringify(params.scenes),
        providerSlug: params.providerSlug,
        modelUsed: params.modelUsed,
      })
      .returning();
    return mapProjectRow(inserted[0]);
  } catch (error) {
    console.error('Failed saving studio project:', error);
    throw new Error('Failed to save animation project.', { cause: error });
  }
}

export async function deleteStudioProject(
  projectId: number,
  userId: number,
): Promise<boolean> {
  try {
    const existing = await db
      .select({ id: studioProjects.id, userId: studioProjects.userId })
      .from(studioProjects)
      .where(eq(studioProjects.id, projectId))
      .limit(1);

    if (existing.length === 0 || existing[0].userId !== userId) {
      return false;
    }

    await db.delete(studioProjects).where(eq(studioProjects.id, projectId));
    return true;
  } catch (error) {
    console.error('Failed deleting studio project:', error);
    throw new Error('Failed to delete animation project.', { cause: error });
  }
}
