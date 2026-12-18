// src/components/AdminProviderManager.tsx
import { useState } from 'react';
import {
  Activity,
  Edit3,
  Loader2,
  Plus,
  RefreshCw,
  ShieldCheck,
  Trash2,
  X,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  AiProviderRecord,
  AuthHeaderType,
  ProviderHealthLogRecord,
  ProviderType,
  UserRole,
} from '../types/studio';
import { StatusLabel } from './StatusLabel';

interface AdminProviderManagerProps {
  providers: AiProviderRecord[];
  logs: ProviderHealthLogRecord[];
  userRole: UserRole;
  isLoading: boolean;
  onRefresh: () => Promise<void>;
}

interface ProviderFormState {
  id?: number;
  name: string;
  slug: string;
  providerType: ProviderType;
  baseUrl: string;
  defaultModel: string;
  availableModelsText: string;
  secretEnvVar: string;
  authHeaderType: AuthHeaderType;
  priority: number;
  timeoutMs: number;
  maxTokens: number;
  isEnabled: boolean;
}

const EMPTY_FORM: ProviderFormState = {
  name: '',
  slug: '',
  providerType: 'openai_compatible',
  baseUrl: 'https://api.openai.com/v1',
  defaultModel: 'gpt-4o-mini',
  availableModelsText: 'gpt-4o-mini, gpt-4o',
  secretEnvVar: 'CUSTOM_PROVIDER_API_KEY',
  authHeaderType: 'bearer',
  priority: 10,
  timeoutMs: 20000,
  maxTokens: 2048,
  isEnabled: true,
};

export function AdminProviderManager({
  providers,
  logs,
  userRole,
  isLoading,
  onRefresh,
}: AdminProviderManagerProps) {
  const [testingId, setTestingId] = useState<number | null>(null);
  const [togglingId, setTogglingId] = useState<number | null>(null);
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [formState, setFormState] = useState<ProviderFormState>(EMPTY_FORM);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  const isAdmin = userRole === 'admin';
  const enabledCount = providers.filter((p) => p.isEnabled).length;
  const connectedCount = providers.filter(
    (p) => p.lastStatus === 'connected',
  ).length;
  const measuredLatencies = providers
    .map((p) => p.lastLatencyMs)
    .filter((ms): ms is number => typeof ms === 'number');
  const avgLatency =
    measuredLatencies.length > 0
      ? Math.round(
          measuredLatencies.reduce((a, b) => a + b, 0) /
            measuredLatencies.length,
        )
      : null;

  function openCreateModal() {
    setFormState(EMPTY_FORM);
    setFormOpen(true);
  }

  function openEditModal(p: AiProviderRecord) {
    setFormState({
      id: p.id,
      name: p.name,
      slug: p.slug,
      providerType: p.providerType,
      baseUrl: p.baseUrl,
      defaultModel: p.defaultModel,
      availableModelsText: p.availableModels.join(', '),
      secretEnvVar: p.secretEnvVar,
      authHeaderType: p.authHeaderType,
      priority: p.priority,
      timeoutMs: p.timeoutMs,
      maxTokens: p.maxTokens,
      isEnabled: p.isEnabled,
    });
    setFormOpen(true);
  }

  async function handleTestConnection(provider: AiProviderRecord) {
    setTestingId(provider.id);
    setFeedback(null);
    try {
      const response = await authFetch(
        `/api/admin/providers/${provider.id}/test`,
        {
          method: 'POST',
        },
      );
      const data = (await response.json()) as {
        result?: { ok: boolean; message: string };
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || 'Connection check failed.');
      }
      setFeedback({
        type: data.result?.ok ? 'success' : 'error',
        text: `${provider.name}: ${data.result?.message ?? 'Check finished.'}`,
      });
      await onRefresh();
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'Connection test failed.',
      });
    } finally {
      setTestingId(null);
    }
  }

  async function handleToggleEnabled(provider: AiProviderRecord) {
    setTogglingId(provider.id);
    setFeedback(null);
    try {
      const response = await authFetch(`/api/admin/providers/${provider.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ isEnabled: !provider.isEnabled }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update provider state.');
      }
      await onRefresh();
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'Failed to toggle provider.',
      });
    } finally {
      setTogglingId(null);
    }
  }

  async function handleDelete(provider: AiProviderRecord) {
    setDeletingId(provider.id);
    setFeedback(null);
    try {
      const response = await authFetch(`/api/admin/providers/${provider.id}`, {
        method: 'DELETE',
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Failed to delete provider.');
      }
      setFeedback({
        type: 'success',
        text: `Removed ${provider.name}.`,
      });
      await onRefresh();
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'Failed to delete provider.',
      });
    } finally {
      setDeletingId(null);
    }
  }

  async function handleSaveForm(e: React.FormEvent) {
    e.preventDefault();
    setIsSaving(true);
    setFeedback(null);

    const availableModels = formState.availableModelsText
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);

    try {
      const isEdit = typeof formState.id === 'number';
      const url = isEdit
        ? `/api/admin/providers/${formState.id}`
        : '/api/admin/providers';
      const method = isEdit ? 'PATCH' : 'POST';

      const response = await authFetch(url, {
        method,
        body: JSON.stringify({
          name: formState.name.trim(),
          slug: formState.slug.trim(),
          providerType: formState.providerType,
          baseUrl: formState.baseUrl.trim(),
          defaultModel: formState.defaultModel.trim(),
          availableModels,
          secretEnvVar: formState.secretEnvVar.trim().toUpperCase(),
          authHeaderType: formState.authHeaderType,
          priority: Number(formState.priority) || 10,
          timeoutMs: Number(formState.timeoutMs) || 20000,
          maxTokens: Number(formState.maxTokens) || 2048,
          isEnabled: formState.isEnabled,
        }),
      });
      const data = (await response.json()) as { error?: string };
      if (!response.ok) {
        throw new Error(data.error || 'Failed to save provider.');
      }

      setFormOpen(false);
      setFeedback({
        type: 'success',
        text: isEdit
          ? `Updated ${formState.name}.`
          : `Added ${formState.name} to provider registry.`,
      });
      await onRefresh();
    } catch (error) {
      setFeedback({
        type: 'error',
        text:
          error instanceof Error ? error.message : 'Failed to save provider.',
      });
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="bg-[#121824] border border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-slate-800">
          <div>
            <div className="flex items-center gap-2 text-xs font-medium text-slate-400">
              <ShieldCheck className="w-4 h-4 text-orange-400" aria-hidden="true" />
              <span>Admin Provider Manager</span>
              <span aria-hidden="true">·</span>
              <span>Role: {userRole}</span>
            </div>
            <h2 className="text-xl font-semibold text-white mt-1">
              AI Gateway & Connection Mesh
            </h2>
            <p className="text-xs text-slate-400 mt-1">
              Secrets are read exclusively from server environment variables
              (Settings &gt; Secrets). Never stored in browser storage.
            </p>
          </div>

          <div className="flex items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void onRefresh()}
              disabled={isLoading}
              className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-slate-200 hover:text-white border border-slate-700 hover:border-slate-600 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
            >
              <RefreshCw
                className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>Refresh</span>
            </button>
            {isAdmin && (
              <button
                type="button"
                onClick={openCreateModal}
                className="min-h-[44px] px-4 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
              >
                <Plus className="w-4 h-4" aria-hidden="true" />
                <span>Add Provider</span>
              </button>
            )}
          </div>
        </div>

        <div className="grid grid-cols-3 divide-x divide-slate-800 pt-5">
          <div className="pr-4">
            <div className="text-xs text-slate-400">Enabled</div>
            <div className="text-xl sm:text-2xl font-semibold text-white font-mono tabular-nums mt-0.5">
              {enabledCount} / {providers.length}
            </div>
          </div>
          <div className="px-4">
            <div className="text-xs text-slate-400">Verified</div>
            <div className="text-xl sm:text-2xl font-semibold text-emerald-400 font-mono tabular-nums mt-0.5">
              {connectedCount}
            </div>
          </div>
          <div className="pl-4">
            <div className="text-xs text-slate-400">Avg Latency</div>
            <div className="text-xl sm:text-2xl font-semibold text-white font-mono tabular-nums mt-0.5">
              {avgLatency !== null ? `${avgLatency}ms` : '--'}
            </div>
          </div>
        </div>
      </div>

      {!isAdmin && (
        <div className="p-4 rounded-xl bg-amber-950/30 border border-amber-800/60 text-xs text-amber-200">
          You are signed in as a studio creator. Provider additions, edits, and
          connection probes require an admin account.
        </div>
      )}

      {feedback && (
        <div
          role="status"
          className={`p-3.5 rounded-xl border text-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-950/40 border-emerald-800/70 text-emerald-200'
              : 'bg-rose-950/40 border-rose-800/70 text-rose-200'
          }`}
        >
          {feedback.text}
        </div>
      )}

      <div className="bg-[#121824] border border-slate-800 rounded-xl divide-y divide-slate-800">
        {providers.map((provider) => {
          const isTesting = testingId === provider.id;
          const isToggling = togglingId === provider.id;
          const isDeleting = deletingId === provider.id;
          const effectiveStatus =
            !provider.envConfigured && provider.authHeaderType !== 'none'
              ? 'unconfigured'
              : provider.lastStatus;

          return (
            <div
              key={provider.id}
              className="p-4 sm:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="space-y-1.5 min-w-0">
                <div className="flex flex-wrap items-center gap-2.5">
                  <h3 className="text-base font-semibold text-white">
                    {provider.name}
                  </h3>
                  <StatusLabel
                    status={effectiveStatus}
                    latencyMs={provider.lastLatencyMs}
                  />
                </div>

                <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs text-slate-400 font-mono tabular-nums">
                  <span>Priority {provider.priority}</span>
                  <span aria-hidden="true">·</span>
                  <span>Model: {provider.defaultModel}</span>
                  <span aria-hidden="true">·</span>
                  <span>
                    Env:{' '}
                    {provider.secretEnvVar
                      ? `${provider.secretEnvVar} (${provider.envConfigured ? 'set' : 'unset'})`
                      : 'none'}
                  </span>
                </div>

                <div className="text-xs text-slate-500 truncate">
                  {provider.baseUrl}
                </div>

                {provider.lastError && (
                  <div className="text-xs text-rose-300 mt-1">
                    {provider.lastError}
                  </div>
                )}
              </div>

              {isAdmin && (
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => void handleTestConnection(provider)}
                    disabled={isTesting}
                    className="min-h-[44px] px-3.5 py-2 text-xs font-medium text-white bg-slate-800 hover:bg-slate-700 disabled:opacity-60 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap"
                  >
                    {isTesting ? (
                      <>
                        <Loader2
                          className="w-3.5 h-3.5 animate-spin"
                          aria-hidden="true"
                        />
                        <span>Testing...</span>
                      </>
                    ) : (
                      <>
                        <Activity className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Test Live</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleToggleEnabled(provider)}
                    disabled={isToggling}
                    className={`min-h-[44px] px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors whitespace-nowrap ${
                      provider.isEnabled
                        ? 'border-emerald-700/70 text-emerald-300 hover:bg-emerald-950/40'
                        : 'border-slate-700 text-slate-400 hover:text-white'
                    }`}
                  >
                    {provider.isEnabled ? 'Enabled' : 'Disabled'}
                  </button>

                  <button
                    type="button"
                    onClick={() => openEditModal(provider)}
                    aria-label={`Edit ${provider.name}`}
                    className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-300 hover:text-white border border-slate-700 hover:border-slate-600 rounded-lg transition-colors"
                  >
                    <Edit3 className="w-4 h-4" aria-hidden="true" />
                  </button>

                  {provider.slug !== 'google-gemini' && (
                    <button
                      type="button"
                      onClick={() => void handleDelete(provider)}
                      disabled={isDeleting}
                      aria-label={`Delete ${provider.name}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-400 border border-slate-700 hover:border-rose-800 rounded-lg transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>

      <section className="bg-[#121824] border border-slate-800 rounded-xl p-5 sm:p-6">
        <h3 className="text-base font-semibold text-white">
          Recent Connection Checks
        </h3>
        {logs.length === 0 ? (
          <p className="text-xs text-slate-400 mt-2">
            Run a live test on any provider to record latency and model
            discovery telemetry.
          </p>
        ) : (
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="text-slate-400 border-b border-slate-800">
                <tr>
                  <th className="py-2.5 pr-4 font-medium">Provider</th>
                  <th className="py-2.5 pr-4 font-medium">Status</th>
                  <th className="py-2.5 pr-4 font-medium text-right">Latency</th>
                  <th className="py-2.5 font-medium">Message</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {logs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-2.5 pr-4 text-slate-200 whitespace-nowrap">
                      {log.providerName ?? `#${log.providerId}`}
                    </td>
                    <td className="py-2.5 pr-4 whitespace-nowrap">
                      <StatusLabel status={log.status} />
                    </td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums text-slate-300 whitespace-nowrap">
                      {typeof log.latencyMs === 'number'
                        ? `${log.latencyMs}ms`
                        : '--'}
                    </td>
                    <td className="py-2.5 text-slate-400 min-w-[200px]">
                      {log.message}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {formOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="provider-modal-title"
        >
          <div className="w-full sm:max-w-lg bg-[#121824] border border-slate-700 rounded-t-2xl sm:rounded-2xl max-h-[90vh] overflow-y-auto p-5 sm:p-6">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <h3
                id="provider-modal-title"
                className="text-lg font-semibold text-white"
              >
                {formState.id ? 'Edit AI Provider' : 'Register AI Provider'}
              </h3>
              <button
                type="button"
                onClick={() => setFormOpen(false)}
                aria-label="Close modal"
                className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-white rounded-lg"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <form onSubmit={handleSaveForm} className="mt-4 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Provider Name
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.name}
                    onChange={(e) =>
                      setFormState((s) => ({ ...s, name: e.target.value }))
                    }
                    placeholder="e.g. Groq Fast Gateway"
                    className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Type
                  </label>
                  <select
                    value={formState.providerType}
                    disabled={formState.slug === 'google-gemini'}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        providerType: e.target.value as ProviderType,
                      }))
                    }
                    className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white outline-none"
                  >
                    <option value="gemini">Google Gemini</option>
                    <option value="openai_compatible">OpenAI-Compatible</option>
                    <option value="anthropic">Anthropic</option>
                    <option value="openrouter">OpenRouter</option>
                    <option value="ollama">Ollama HTTPS</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  HTTPS Base URL
                </label>
                <input
                  type="url"
                  required
                  value={formState.baseUrl}
                  onChange={(e) =>
                    setFormState((s) => ({ ...s, baseUrl: e.target.value }))
                  }
                  placeholder="https://api.openai.com/v1"
                  className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white font-mono outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Default Model
                  </label>
                  <input
                    type="text"
                    required
                    value={formState.defaultModel}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        defaultModel: e.target.value,
                      }))
                    }
                    placeholder="gemini-4-hydrogen"
                    className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white font-mono outline-none focus:border-orange-500"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Server Secret Env Var Name
                  </label>
                  <input
                    type="text"
                    value={formState.secretEnvVar}
                    disabled={formState.slug === 'google-gemini'}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        secretEnvVar: e.target.value.toUpperCase(),
                      }))
                    }
                    placeholder="OPENAI_API_KEY"
                    className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white font-mono outline-none focus:border-orange-500"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Available Models (comma-separated)
                </label>
                <input
                  type="text"
                  value={formState.availableModelsText}
                  onChange={(e) =>
                    setFormState((s) => ({
                      ...s,
                      availableModelsText: e.target.value,
                    }))
                  }
                  className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white font-mono outline-none focus:border-orange-500"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Priority
                  </label>
                  <input
                    type="number"
                    min={1}
                    max={100}
                    value={formState.priority}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        priority: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Timeout (ms)
                  </label>
                  <input
                    type="number"
                    min={3000}
                    max={60000}
                    value={formState.timeoutMs}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        timeoutMs: Number(e.target.value),
                      }))
                    }
                    className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-white font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">
                    Auth Header
                  </label>
                  <select
                    value={formState.authHeaderType}
                    disabled={formState.slug === 'google-gemini'}
                    onChange={(e) =>
                      setFormState((s) => ({
                        ...s,
                        authHeaderType: e.target.value as AuthHeaderType,
                      }))
                    }
                    className="w-full min-h-[44px] px-2 bg-[#0B0F17] border border-slate-700 rounded-lg text-xs text-white outline-none"
                  >
                    <option value="platform_gemini">Gemini SDK</option>
                    <option value="bearer">Bearer</option>
                    <option value="x-api-key">x-api-key</option>
                    <option value="none">None</option>
                  </select>
                </div>
              </div>

              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  onClick={() => setFormOpen(false)}
                  className="min-h-[44px] px-4 py-2 text-xs font-medium text-slate-300 hover:text-white rounded-lg border border-slate-700"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSaving}
                  className="min-h-[44px] px-5 py-2 text-xs font-semibold text-white bg-orange-600 hover:bg-orange-500 rounded-lg flex items-center gap-2"
                >
                  {isSaving && (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" aria-hidden="true" />
                  )}
                  <span>{formState.id ? 'Save Changes' : 'Create Provider'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
