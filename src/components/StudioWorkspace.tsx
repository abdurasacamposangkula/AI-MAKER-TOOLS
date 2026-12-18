// src/components/StudioWorkspace.tsx
import { useState } from 'react';
import {
  Clapperboard,
  Copy,
  Check,
  Film,
  Loader2,
  Play,
  SlidersHorizontal,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type {
  AiProviderRecord,
  StudioProjectRecord,
} from '../types/studio';
import { StatusLabel } from './StatusLabel';

interface StudioWorkspaceProps {
  providers: AiProviderRecord[];
  onProjectCreated: (project: StudioProjectRecord) => void;
  onOpenProviders: () => void;
}

const STYLE_PRESETS = [
  'Cel-Shaded Anime',
  '3D Stylized Feature',
  'Stop-Motion Clay',
  '2D Ink & Watercolor',
  'Kinetic Sci-Fi',
];

const ASPECT_RATIOS = ['16:9', '9:16', '2.39:1', '1:1'];
const FPS_OPTIONS = [24, 30, 12];

const SAMPLE_PROMPTS = [
  {
    title: 'Skyline Courier 09',
    logline:
      'A rooftop glider mechanic in a rain-slicked vertical city races dawn clouds to deliver a glowing clockwork core before the transit bridge locks.',
    stylePreset: 'Cel-Shaded Anime',
  },
  {
    title: 'Paper Lantern Keeper',
    logline:
      'An origami fox awakens inside a quiet mountain workshop and restores fading ink murals across floating wooden bridges.',
    stylePreset: '2D Ink & Watercolor',
  },
];

export function StudioWorkspace({
  providers,
  onProjectCreated,
  onOpenProviders,
}: StudioWorkspaceProps) {
  const [title, setTitle] = useState('');
  const [logline, setLogline] = useState('');
  const [stylePreset, setStylePreset] = useState(STYLE_PRESETS[0]);
  const [aspectRatio, setAspectRatio] = useState('16:9');
  const [fps, setFps] = useState(24);
  const [sceneCount, setSceneCount] = useState(4);
  const [providerSlug, setProviderSlug] = useState('auto');
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [activeProject, setActiveProject] =
    useState<StudioProjectRecord | null>(null);
  const [routingMeta, setRoutingMeta] = useState<{
    providerName: string;
    modelUsed: string;
    latencyMs: number;
  } | null>(null);
  const [copiedScene, setCopiedScene] = useState<number | null>(null);

  const readyProviders = providers.filter(
    (p) => p.isEnabled && (p.authHeaderType === 'none' || p.envConfigured),
  );

  async function handleGenerate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim() || !logline.trim()) {
      setErrorMessage('Enter both an animation title and a premise.');
      return;
    }

    setErrorMessage(null);
    setIsGenerating(true);

    try {
      const response = await authFetch('/api/studio/generate', {
        method: 'POST',
        body: JSON.stringify({
          title: title.trim(),
          logline: logline.trim(),
          stylePreset,
          aspectRatio,
          fps,
          sceneCount,
          providerSlug,
        }),
      });
      const data = (await response.json()) as {
        project?: StudioProjectRecord;
        routing?: {
          providerName: string;
          modelUsed: string;
          latencyMs: number;
        };
        error?: string;
      };

      if (!response.ok || !data.project) {
        throw new Error(data.error || 'Failed to generate storyboard.');
      }

      setActiveProject(data.project);
      setRoutingMeta(data.routing ?? null);
      onProjectCreated(data.project);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : 'Storyboard generation failed.',
      );
    } finally {
      setIsGenerating(false);
    }
  }

  async function handleCopyPrompt(sceneNum: number, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedScene(sceneNum);
      setTimeout(() => setCopiedScene(null), 1800);
    } catch {
      // Clipboard fallback ignored if blocked
    }
  }

  const totalDuration = activeProject
    ? activeProject.scenes.reduce((sum, s) => sum + (s.durationSec || 0), 0)
    : 0;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
      <section className="lg:col-span-5 bg-[#121824] border border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-800/80">
          <div>
            <h2 className="text-lg font-semibold text-slate-100">
              Production Brief
            </h2>
            <p className="text-xs text-slate-400 mt-0.5">
              Route shotlists through verified studio providers
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenProviders}
            className="min-h-[44px] px-3 py-2 text-xs font-medium text-slate-300 hover:text-white border border-slate-700 hover:border-slate-600 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
            <span>{readyProviders.length} Active</span>
          </button>
        </div>

        <form onSubmit={handleGenerate} className="mt-5 space-y-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs text-slate-400">Quick presets:</span>
            {SAMPLE_PROMPTS.map((sample) => (
              <button
                key={sample.title}
                type="button"
                onClick={() => {
                  setTitle(sample.title);
                  setLogline(sample.logline);
                  setStylePreset(sample.stylePreset);
                }}
                className="min-h-[36px] px-2.5 py-1 text-xs text-slate-300 hover:text-white bg-slate-800/80 hover:bg-slate-800 rounded-md transition-colors whitespace-nowrap"
              >
                {sample.title}
              </button>
            ))}
          </div>

          <div>
            <label
              htmlFor="studio-title"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Project Title
            </label>
            <input
              id="studio-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Neon Harbor Drift"
              maxLength={120}
              className="w-full min-h-[44px] px-3.5 py-2.5 bg-[#0B0F17] border border-slate-700 focus:border-orange-500 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors"
            />
          </div>

          <div>
            <label
              htmlFor="studio-logline"
              className="block text-xs font-medium text-slate-300 mb-1.5"
            >
              Animation Premise & Action Beats
            </label>
            <textarea
              id="studio-logline"
              rows={4}
              value={logline}
              onChange={(e) => setLogline(e.target.value)}
              placeholder="Describe the setting, character action, and visual arc..."
              maxLength={1500}
              className="w-full px-3.5 py-2.5 bg-[#0B0F17] border border-slate-700 focus:border-orange-500 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 outline-none transition-colors resize-y"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="studio-style"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Visual Style
              </label>
              <select
                id="studio-style"
                value={stylePreset}
                onChange={(e) => setStylePreset(e.target.value)}
                className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 focus:border-orange-500 rounded-lg text-sm text-slate-100 outline-none"
              >
                {STYLE_PRESETS.map((preset) => (
                  <option key={preset} value={preset}>
                    {preset}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="studio-provider"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Provider Route
              </label>
              <select
                id="studio-provider"
                value={providerSlug}
                onChange={(e) => setProviderSlug(e.target.value)}
                className="w-full min-h-[44px] px-3 bg-[#0B0F17] border border-slate-700 focus:border-orange-500 rounded-lg text-sm text-slate-100 outline-none"
              >
                <option value="auto">Auto Failover (Priority)</option>
                {providers.map((p) => (
                  <option
                    key={p.slug}
                    value={p.slug}
                    disabled={!p.isEnabled}
                  >
                    {p.name} {!p.isEnabled ? '(Disabled)' : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="studio-aspect"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Aspect
              </label>
              <select
                id="studio-aspect"
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="w-full min-h-[44px] px-2.5 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-slate-100 font-mono outline-none"
              >
                {ASPECT_RATIOS.map((ar) => (
                  <option key={ar} value={ar}>
                    {ar}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="studio-fps"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Frame Rate
              </label>
              <select
                id="studio-fps"
                value={fps}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full min-h-[44px] px-2.5 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-slate-100 font-mono outline-none"
              >
                {FPS_OPTIONS.map((val) => (
                  <option key={val} value={val}>
                    {val} fps
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label
                htmlFor="studio-scenes"
                className="block text-xs font-medium text-slate-300 mb-1.5"
              >
                Scenes
              </label>
              <select
                id="studio-scenes"
                value={sceneCount}
                onChange={(e) => setSceneCount(Number(e.target.value))}
                className="w-full min-h-[44px] px-2.5 bg-[#0B0F17] border border-slate-700 rounded-lg text-sm text-slate-100 font-mono outline-none"
              >
                {[2, 3, 4, 5, 6].map((count) => (
                  <option key={count} value={count}>
                    {count} shots
                  </option>
                ))}
              </select>
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200"
            >
              {errorMessage}
            </div>
          )}

          <button
            type="submit"
            disabled={isGenerating}
            className="w-full min-h-[48px] px-5 py-3 rounded-lg bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {isGenerating ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Directing Storyboard...</span>
              </>
            ) : (
              <>
                <Play className="w-4 h-4" aria-hidden="true" />
                <span>Generate Animation Storyboard</span>
              </>
            )}
          </button>
        </form>

        <div className="mt-5 pt-4 border-t border-slate-800/80 space-y-2">
          <div className="text-xs font-medium text-slate-400">
            Active Routing Stack
          </div>
          <div className="space-y-1.5">
            {providers.slice(0, 3).map((p) => (
              <div
                key={p.id}
                className="flex items-center justify-between gap-2 text-xs py-1"
              >
                <span className="text-slate-300 truncate">{p.name}</span>
                <StatusLabel
                  status={
                    !p.isEnabled
                      ? 'untested'
                      : p.envConfigured || p.authHeaderType === 'none'
                        ? p.lastStatus
                        : 'unconfigured'
                  }
                  latencyMs={p.lastLatencyMs}
                />
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="lg:col-span-7 bg-[#121824] border border-slate-800 rounded-xl p-5 sm:p-6">
        {!activeProject && !isGenerating && (
          <div className="py-12 px-4 text-center">
            <Clapperboard
              className="w-10 h-10 text-slate-600 mx-auto mb-3"
              aria-hidden="true"
            />
            <h3 className="text-base font-semibold text-slate-200">
              Storyboard Viewport Ready
            </h3>
            <p className="text-sm text-slate-400 mt-1.5 max-w-md mx-auto">
              Fill out the production brief or pick a sample preset to generate
              scene-by-scene camera direction, lighting cues, and animation
              frame prompts saved to PostgreSQL.
            </p>
          </div>
        )}

        {isGenerating && (
          <div className="space-y-4">
            <div className="flex items-center justify-between pb-4 border-b border-slate-800">
              <div className="h-5 w-48 bg-slate-800 rounded animate-pulse" />
              <div className="h-4 w-24 bg-slate-800 rounded animate-pulse" />
            </div>
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                className="p-4 rounded-lg bg-[#0B0F17] border border-slate-800/80 space-y-2.5"
              >
                <div className="h-4 w-36 bg-slate-800 rounded animate-pulse" />
                <div className="h-3 w-full bg-slate-800/80 rounded animate-pulse" />
                <div className="h-3 w-4/5 bg-slate-800/80 rounded animate-pulse" />
              </div>
            ))}
          </div>
        )}

        {activeProject && !isGenerating && (
          <div>
            <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-slate-800">
              <div>
                <h3 className="text-xl font-semibold text-white">
                  {activeProject.title}
                </h3>
                <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 mt-1 font-mono tabular-nums">
                  <span>{activeProject.stylePreset}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeProject.aspectRatio}</span>
                  <span aria-hidden="true">·</span>
                  <span>{activeProject.fps} fps</span>
                  <span aria-hidden="true">·</span>
                  <span>{totalDuration}s total</span>
                </div>
              </div>
              {routingMeta && (
                <div className="text-right text-xs text-slate-400 font-mono tabular-nums">
                  <div className="text-slate-200">{routingMeta.providerName}</div>
                  <div>
                    {routingMeta.modelUsed} · {routingMeta.latencyMs}ms
                  </div>
                </div>
              )}
            </div>

            <div className="mt-4 divide-y divide-slate-800/80">
              {activeProject.scenes.map((scene) => (
                <article key={scene.sceneNumber} className="py-4 first:pt-2 last:pb-0">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                        <Film className="w-3.5 h-3.5 text-orange-400" aria-hidden="true" />
                        <span>
                          Shot {String(scene.sceneNumber).padStart(2, '0')}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>{scene.durationSec}s</span>
                      </div>
                      <h4 className="text-base font-semibold text-slate-100 mt-1">
                        {scene.title}
                      </h4>
                    </div>

                    <button
                      type="button"
                      onClick={() =>
                        handleCopyPrompt(scene.sceneNumber, scene.visualPrompt)
                      }
                      className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white border border-slate-700 hover:border-slate-600 rounded-lg transition-colors flex items-center gap-1.5 whitespace-nowrap shrink-0"
                    >
                      {copiedScene === scene.sceneNumber ? (
                        <>
                          <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                          <span>Copied</span>
                        </>
                      ) : (
                        <>
                          <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                          <span>Copy Prompt</span>
                        </>
                      )}
                    </button>
                  </div>

                  <p className="mt-2.5 text-sm text-slate-200 leading-relaxed bg-[#0B0F17] p-3.5 rounded-lg border border-slate-800/90">
                    {scene.visualPrompt}
                  </p>

                  <div className="mt-2.5 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs text-slate-400">
                    <div>
                      <span className="text-slate-500">Camera: </span>
                      <span className="text-slate-300">{scene.cameraMovement}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Lighting: </span>
                      <span className="text-slate-300">{scene.lightingAndMood}</span>
                    </div>
                    <div>
                      <span className="text-slate-500">Audio: </span>
                      <span className="text-slate-300">{scene.dialogueOrSfx}</span>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          </div>
        )}
      </section>
    </div>
  );
}
