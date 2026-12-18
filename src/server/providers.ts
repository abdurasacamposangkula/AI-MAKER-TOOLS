// src/server/providers.ts
import { GoogleGenAI } from '@google/genai';
import net from 'node:net';
import {
  isAllowedSecretEnvName,
  isEnvSecretConfigured,
} from '../db/queries.ts';
import type {
  AiProviderRecord,
  ProviderStatus,
  StoryboardScene,
} from '../types/studio.ts';

function isPrivateOrBlockedHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().trim();
  if (
    lower === 'localhost' ||
    lower.endsWith('.localhost') ||
    lower.endsWith('.local') ||
    lower === 'metadata.google.internal' ||
    lower === '169.254.169.254'
  ) {
    return true;
  }

  const ipVersion = net.isIP(lower);
  if (ipVersion === 4) {
    const octets = lower.split('.').map(Number);
    if (octets.length !== 4 || octets.some((n) => Number.isNaN(n))) return true;
    const [a, b] = octets;
    if (a === 10 || a === 127 || a === 0) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
  } else if (ipVersion === 6) {
    if (
      lower === '::1' ||
      lower === '::' ||
      lower.startsWith('fe80:') ||
      lower.startsWith('fc') ||
      lower.startsWith('fd')
    ) {
      return true;
    }
  }

  return false;
}

export function validateProviderBaseUrl(rawUrl: string): string {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Provider Base URL must be a valid URL.');
  }

  if (parsed.protocol !== 'https:') {
    throw new Error('Provider Base URL must use HTTPS.');
  }

  if (!parsed.hostname || isPrivateOrBlockedHostname(parsed.hostname)) {
    throw new Error(
      'Private, loopback, and metadata hostnames are not permitted.',
    );
  }

  return parsed.toString().replace(/\/+$/, '');
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env['GEMINI_API_KEY'];
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error(
      'GEMINI_API_KEY is not configured in Settings > Secrets.',
    );
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getProviderSecret(provider: AiProviderRecord): string | null {
  if (!provider.secretEnvVar) return null;
  if (!isAllowedSecretEnvName(provider.secretEnvVar)) {
    throw new Error(
      `Environment variable ${provider.secretEnvVar} is restricted.`,
    );
  }
  const value = process.env[provider.secretEnvVar];
  if (!value || !value.trim() || value === 'MY_GEMINI_API_KEY') {
    return null;
  }
  return value.trim();
}

export interface ProviderTestResult {
  ok: boolean;
  status: ProviderStatus;
  latencyMs: number;
  modelsCount: number;
  discoveredModels: string[];
  message: string;
}

export async function testProviderConnection(
  provider: AiProviderRecord,
): Promise<ProviderTestResult> {
  const startedAt = Date.now();

  if (provider.providerType === 'gemini') {
    if (!isEnvSecretConfigured('GEMINI_API_KEY')) {
      return {
        ok: false,
        status: 'unconfigured',
        latencyMs: Date.now() - startedAt,
        modelsCount: provider.availableModels.length,
        discoveredModels: provider.availableModels,
        message: 'Set GEMINI_API_KEY in Settings > Secrets to connect Gemini.',
      };
    }

    try {
      const ai = getGeminiClient();
      const interaction = await ai.interactions.create({
        model: provider.defaultModel || 'gemini-4-hydrogen',
        input: 'Reply with OK.',
        generation_config: { thinking_level: 'low' },
        store: false,
      });
      const latencyMs = Date.now() - startedAt;
      const text = interaction.output_text?.trim() ?? '';
      return {
        ok: true,
        status: 'connected',
        latencyMs,
        modelsCount: provider.availableModels.length || 3,
        discoveredModels: provider.availableModels,
        message: text
          ? `Verified via Interactions API (${latencyMs} ms).`
          : `Connected to ${provider.defaultModel} (${latencyMs} ms).`,
      };
    } catch (error) {
      const latencyMs = Date.now() - startedAt;
      const msg =
        error instanceof Error ? error.message : 'Gemini connection failed.';
      return {
        ok: false,
        status: 'error',
        latencyMs,
        modelsCount: 0,
        discoveredModels: [],
        message: msg,
      };
    }
  }

  let safeBaseUrl: string;
  try {
    safeBaseUrl = validateProviderBaseUrl(provider.baseUrl);
  } catch (error) {
    return {
      ok: false,
      status: 'error',
      latencyMs: Date.now() - startedAt,
      modelsCount: 0,
      discoveredModels: [],
      message: error instanceof Error ? error.message : 'Invalid base URL.',
    };
  }

  const secret = getProviderSecret(provider);
  if (provider.authHeaderType !== 'none' && !secret) {
    return {
      ok: false,
      status: 'unconfigured',
      latencyMs: Date.now() - startedAt,
      modelsCount: 0,
      discoveredModels: [],
      message: `Environment variable ${provider.secretEnvVar || 'API_KEY'} is not configured on the server.`,
    };
  }

  const headers: Record<string, string> = {
    Accept: 'application/json',
  };
  let probeUrl = `${safeBaseUrl}/models`;

  if (provider.providerType === 'anthropic') {
    probeUrl = safeBaseUrl.endsWith('/v1')
      ? `${safeBaseUrl}/models`
      : `${safeBaseUrl}/v1/models`;
    if (secret) headers['x-api-key'] = secret;
    headers['anthropic-version'] = '2023-06-01';
  } else if (secret && provider.authHeaderType === 'x-api-key') {
    headers['x-api-key'] = secret;
  } else if (secret && provider.authHeaderType === 'bearer') {
    headers['Authorization'] = `Bearer ${secret}`;
  }

  try {
    const response = await fetch(probeUrl, {
      method: 'GET',
      headers,
      signal: AbortSignal.timeout(provider.timeoutMs || 15000),
    });

    const latencyMs = Date.now() - startedAt;
    if (!response.ok) {
      const errorText = (await response.text()).slice(0, 200);
      return {
        ok: false,
        status: 'error',
        latencyMs,
        modelsCount: 0,
        discoveredModels: [],
        message: `HTTP ${response.status}: ${errorText || response.statusText}`,
      };
    }

    const payload = (await response.json()) as {
      data?: Array<{ id?: string }>;
      models?: Array<{ id?: string; name?: string }>;
    };

    const discovered = Array.isArray(payload.data)
      ? payload.data
          .map((item) => item.id)
          .filter((id): id is string => typeof id === 'string')
      : Array.isArray(payload.models)
        ? payload.models
            .map((item) => item.id ?? item.name)
            .filter((id): id is string => typeof id === 'string')
        : provider.availableModels;

    return {
      ok: true,
      status: 'connected',
      latencyMs,
      modelsCount: discovered.length,
      discoveredModels: discovered.slice(0, 20),
      message: `Verified ${discovered.length} model(s) in ${latencyMs} ms.`,
    };
  } catch (error) {
    const latencyMs = Date.now() - startedAt;
    return {
      ok: false,
      status: 'error',
      latencyMs,
      modelsCount: 0,
      discoveredModels: [],
      message:
        error instanceof Error
          ? error.message
          : 'Network error while probing provider.',
    };
  }
}

export interface GenerateStoryboardInput {
  title: string;
  logline: string;
  stylePreset: string;
  aspectRatio: string;
  fps: number;
  sceneCount: number;
}

export interface GenerateStoryboardOutput {
  scenes: StoryboardScene[];
  providerSlug: string;
  providerName: string;
  modelUsed: string;
  latencyMs: number;
}

const STORYBOARD_SCHEMA = {
  type: 'object',
  properties: {
    scenes: {
      type: 'array',
      items: {
        type: 'object',
        properties: {
          sceneNumber: { type: 'integer' },
          title: { type: 'string' },
          durationSec: { type: 'number' },
          cameraMovement: { type: 'string' },
          lightingAndMood: { type: 'string' },
          visualPrompt: { type: 'string' },
          dialogueOrSfx: { type: 'string' },
        },
        required: [
          'sceneNumber',
          'title',
          'durationSec',
          'cameraMovement',
          'lightingAndMood',
          'visualPrompt',
          'dialogueOrSfx',
        ],
      },
    },
  },
  required: ['scenes'],
};

function sanitizeStoryboardScenes(raw: unknown): StoryboardScene[] {
  if (!raw || typeof raw !== 'object') {
    throw new Error('Provider returned an invalid storyboard payload.');
  }
  const obj = raw as { scenes?: unknown };
  if (!Array.isArray(obj.scenes) || obj.scenes.length === 0) {
    throw new Error('Provider did not return any storyboard scenes.');
  }
  return obj.scenes.map((item, idx) => {
    const rec = (item ?? {}) as Record<string, unknown>;
    return {
      sceneNumber:
        typeof rec['sceneNumber'] === 'number' ? rec['sceneNumber'] : idx + 1,
      title:
        typeof rec['title'] === 'string' && rec['title'].trim()
          ? rec['title'].trim()
          : `Scene ${idx + 1}`,
      durationSec:
        typeof rec['durationSec'] === 'number' && rec['durationSec'] > 0
          ? rec['durationSec']
          : 4,
      cameraMovement:
        typeof rec['cameraMovement'] === 'string'
          ? rec['cameraMovement']
          : 'Slow dolly in',
      lightingAndMood:
        typeof rec['lightingAndMood'] === 'string'
          ? rec['lightingAndMood']
          : 'High-contrast rim lighting',
      visualPrompt:
        typeof rec['visualPrompt'] === 'string'
          ? rec['visualPrompt']
          : 'Cinematic animation keyframe.',
      dialogueOrSfx:
        typeof rec['dialogueOrSfx'] === 'string'
          ? rec['dialogueOrSfx']
          : 'Ambient foley',
    };
  });
}

async function runSingleProviderGeneration(
  provider: AiProviderRecord,
  input: GenerateStoryboardInput,
): Promise<GenerateStoryboardOutput> {
  const startedAt = Date.now();
  const prompt = `Create a ${input.sceneCount}-scene animation storyboard for an animated short titled "${input.title}".
Style preset: ${input.stylePreset}
Aspect ratio: ${input.aspectRatio}
Frame rate: ${input.fps} fps
Premise / Logline: ${input.logline}

Return structured JSON matching { "scenes": [...] } with crisp camera direction, lighting, detailed animation frame prompt, and dialogue or SFX cues for each scene.`;

  if (provider.providerType === 'gemini') {
    const ai = getGeminiClient();
    const model = provider.defaultModel || 'gemini-4-hydrogen';
    const interaction = await ai.interactions.create({
      model,
      system_instruction:
        'You are an animation director and storyboard supervisor. Produce concise, production-ready animation shot breakdowns.',
      input: prompt,
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: STORYBOARD_SCHEMA,
      },
    });

    const jsonText = interaction.output_text?.trim();
    if (!jsonText) {
      throw new Error('Gemini returned an empty storyboard response.');
    }
    const parsed = JSON.parse(jsonText);
    return {
      scenes: sanitizeStoryboardScenes(parsed),
      providerSlug: provider.slug,
      providerName: provider.name,
      modelUsed: model,
      latencyMs: Date.now() - startedAt,
    };
  }

  const safeBaseUrl = validateProviderBaseUrl(provider.baseUrl);
  const secret = getProviderSecret(provider);
  if (provider.authHeaderType !== 'none' && !secret) {
    throw new Error(
      `Provider ${provider.name} is missing server secret ${provider.secretEnvVar}.`,
    );
  }

  if (provider.providerType === 'anthropic') {
    const endpoint = safeBaseUrl.endsWith('/v1')
      ? `${safeBaseUrl}/messages`
      : `${safeBaseUrl}/v1/messages`;
    const response = await fetch(endpoint, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': secret ?? '',
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: provider.defaultModel,
        max_tokens: provider.maxTokens || 2048,
        system:
          'You are an animation director. Respond ONLY with valid JSON matching {"scenes":[{"sceneNumber":1,"title":"","durationSec":4,"cameraMovement":"","lightingAndMood":"","visualPrompt":"","dialogueOrSfx":""}]}.',
        messages: [{ role: 'user', content: prompt }],
      }),
      signal: AbortSignal.timeout(provider.timeoutMs || 25000),
    });

    if (!response.ok) {
      const errText = await response.text();
      throw new Error(`Anthropic HTTP ${response.status}: ${errText.slice(0, 180)}`);
    }

    const payload = (await response.json()) as {
      content?: Array<{ type?: string; text?: string }>;
    };
    const textBlock = payload.content?.find((c) => c.type === 'text')?.text ?? '';
    const cleaned = textBlock
      .replace(/^```json\s*/i, '')
      .replace(/```$/i, '')
      .trim();
    return {
      scenes: sanitizeStoryboardScenes(JSON.parse(cleaned)),
      providerSlug: provider.slug,
      providerName: provider.name,
      modelUsed: provider.defaultModel,
      latencyMs: Date.now() - startedAt,
    };
  }

  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (secret) {
    if (provider.authHeaderType === 'x-api-key') {
      headers['x-api-key'] = secret;
    } else {
      headers['Authorization'] = `Bearer ${secret}`;
    }
  }

  const response = await fetch(`${safeBaseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: provider.defaultModel,
      max_tokens: provider.maxTokens || 2048,
      response_format: { type: 'json_object' },
      messages: [
        {
          role: 'system',
          content:
            'You are an animation director. Respond ONLY with JSON matching {"scenes":[{"sceneNumber":1,"title":"","durationSec":4,"cameraMovement":"","lightingAndMood":"","visualPrompt":"","dialogueOrSfx":""}]}.',
        },
        { role: 'user', content: prompt },
      ],
    }),
    signal: AbortSignal.timeout(provider.timeoutMs || 25000),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Provider HTTP ${response.status}: ${errText.slice(0, 180)}`);
  }

  const payload = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  const content = payload.choices?.[0]?.message?.content?.trim() ?? '';
  if (!content) {
    throw new Error(`${provider.name} returned an empty response.`);
  }
  const cleaned = content
    .replace(/^```json\s*/i, '')
    .replace(/```$/i, '')
    .trim();
  return {
    scenes: sanitizeStoryboardScenes(JSON.parse(cleaned)),
    providerSlug: provider.slug,
    providerName: provider.name,
    modelUsed: provider.defaultModel,
    latencyMs: Date.now() - startedAt,
  };
}

export async function generateStoryboardWithRouting(
  providers: AiProviderRecord[],
  requestedSlug: string,
  input: GenerateStoryboardInput,
): Promise<GenerateStoryboardOutput> {
  const candidates =
    requestedSlug && requestedSlug !== 'auto'
      ? providers.filter((p) => p.slug === requestedSlug && p.isEnabled)
      : providers
          .filter(
            (p) =>
              p.isEnabled &&
              (p.authHeaderType === 'none' || p.envConfigured),
          )
          .sort((a, b) => a.priority - b.priority);

  if (candidates.length === 0) {
    throw new Error(
      'No enabled, configured AI provider is available. Open Providers to enable or verify a connection.',
    );
  }

  const errors: string[] = [];
  for (const candidate of candidates) {
    try {
      return await runSingleProviderGeneration(candidate, input);
    } catch (error) {
      const msg = error instanceof Error ? error.message : 'Unknown error';
      errors.push(`${candidate.name}: ${msg}`);
    }
  }

  throw new Error(`All selected providers failed: ${errors.join(' | ')}`);
}
