// src/types/studio.ts
export type UserRole = 'admin' | 'creator';

export interface StudioUser {
  id: number;
  uid: string;
  email: string;
  displayName: string | null;
  role: UserRole;
}

export type ProviderType =
  | 'gemini'
  | 'openai_compatible'
  | 'anthropic'
  | 'openrouter'
  | 'ollama';

export type AuthHeaderType = 'platform_gemini' | 'bearer' | 'x-api-key' | 'none';

export type ProviderStatus = 'connected' | 'unconfigured' | 'error' | 'untested';

export interface AiProviderRecord {
  id: number;
  slug: string;
  name: string;
  providerType: ProviderType;
  baseUrl: string;
  defaultModel: string;
  availableModels: string[];
  secretEnvVar: string;
  envConfigured: boolean;
  authHeaderType: AuthHeaderType;
  isEnabled: boolean;
  priority: number;
  timeoutMs: number;
  maxTokens: number;
  lastStatus: ProviderStatus;
  lastLatencyMs: number | null;
  lastError: string | null;
  lastCheckedAt: string | null;
  updatedAt: string;
}

export interface ProviderHealthLogRecord {
  id: number;
  providerId: number;
  providerName?: string;
  status: ProviderStatus;
  latencyMs: number | null;
  modelsCount: number;
  message: string;
  checkedAt: string;
}

export interface StoryboardScene {
  sceneNumber: number;
  title: string;
  durationSec: number;
  cameraMovement: string;
  lightingAndMood: string;
  visualPrompt: string;
  dialogueOrSfx: string;
}

export interface StudioProjectRecord {
  id: number;
  title: string;
  aspectRatio: string;
  stylePreset: string;
  fps: number;
  logline: string;
  scenes: StoryboardScene[];
  providerSlug: string;
  modelUsed: string;
  createdAt: string;
  updatedAt: string;
}
