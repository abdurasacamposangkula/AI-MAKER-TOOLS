// src/db/schema.ts
import { relations } from 'drizzle-orm';
import {
  boolean,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  displayName: text('display_name'),
  role: text('role').notNull().default('creator'), // 'admin' | 'creator'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const aiProviders = pgTable('ai_providers', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  providerType: text('provider_type').notNull(), // 'gemini' | 'openai_compatible' | 'anthropic' | 'openrouter' | 'ollama'
  baseUrl: text('base_url').notNull(),
  defaultModel: text('default_model').notNull(),
  availableModels: text('available_models').notNull().default('[]'),
  secretEnvVar: text('secret_env_var').notNull().default(''),
  authHeaderType: text('auth_header_type').notNull().default('bearer'), // 'platform_gemini' | 'bearer' | 'x-api-key' | 'none'
  isEnabled: boolean('is_enabled').notNull().default(true),
  priority: integer('priority').notNull().default(10),
  timeoutMs: integer('timeout_ms').notNull().default(15000),
  maxTokens: integer('max_tokens').notNull().default(2048),
  lastStatus: text('last_status').notNull().default('untested'), // 'connected' | 'unconfigured' | 'error' | 'untested'
  lastLatencyMs: integer('last_latency_ms'),
  lastError: text('last_error'),
  lastCheckedAt: timestamp('last_checked_at'),
  createdByUserId: integer('created_by_user_id').references(() => users.id),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const studioProjects = pgTable('studio_projects', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  aspectRatio: text('aspect_ratio').notNull().default('16:9'),
  stylePreset: text('style_preset').notNull().default('Cel-Shaded Anime'),
  fps: integer('fps').notNull().default(24),
  logline: text('logline').notNull(),
  storyboardJson: text('storyboard_json').notNull().default('[]'),
  providerSlug: text('provider_slug').notNull(),
  modelUsed: text('model_used').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

export const providerHealthLogs = pgTable('provider_health_logs', {
  id: serial('id').primaryKey(),
  providerId: integer('provider_id')
    .references(() => aiProviders.id, { onDelete: 'cascade' })
    .notNull(),
  status: text('status').notNull(),
  latencyMs: integer('latency_ms'),
  modelsCount: integer('models_count').notNull().default(0),
  message: text('message').notNull(),
  checkedByUserId: integer('checked_by_user_id').references(() => users.id),
  checkedAt: timestamp('checked_at').defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  studioProjects: many(studioProjects),
  aiProviders: many(aiProviders),
  providerHealthLogs: many(providerHealthLogs),
}));

export const aiProvidersRelations = relations(aiProviders, ({ one, many }) => ({
  createdBy: one(users, {
    fields: [aiProviders.createdByUserId],
    references: [users.id],
  }),
  healthLogs: many(providerHealthLogs),
}));

export const studioProjectsRelations = relations(studioProjects, ({ one }) => ({
  author: one(users, {
    fields: [studioProjects.userId],
    references: [users.id],
  }),
}));

export const providerHealthLogsRelations = relations(
  providerHealthLogs,
  ({ one }) => ({
    provider: one(aiProviders, {
      fields: [providerHealthLogs.providerId],
      references: [aiProviders.id],
    }),
    checkedBy: one(users, {
      fields: [providerHealthLogs.checkedByUserId],
      references: [users.id],
    }),
  }),
);
