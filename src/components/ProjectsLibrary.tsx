// src/components/ProjectsLibrary.tsx
import { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clapperboard,
  Copy,
  Check,
  Search,
  Trash2,
} from 'lucide-react';
import { authFetch } from '../lib/firebase';
import type { StudioProjectRecord } from '../types/studio';

interface ProjectsLibraryProps {
  projects: StudioProjectRecord[];
  isLoading: boolean;
  onProjectDeleted: (id: number) => void;
  onCreateNew: () => void;
}

export function ProjectsLibrary({
  projects,
  isLoading,
  onProjectDeleted,
  onCreateNew,
}: ProjectsLibraryProps) {
  const [search, setSearch] = useState('');
  const [expandedId, setExpandedId] = useState<number | null>(
    projects[0]?.id ?? null,
  );
  const [deletingId, setDeletingId] = useState<number | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const filtered = projects.filter((p) => {
    const q = search.trim().toLowerCase();
    if (!q) return true;
    return (
      p.title.toLowerCase().includes(q) ||
      p.stylePreset.toLowerCase().includes(q) ||
      p.logline.toLowerCase().includes(q)
    );
  });

  async function handleDelete(id: number) {
    setDeletingId(id);
    setErrorMsg(null);
    try {
      const response = await authFetch(`/api/projects/${id}`, {
        method: 'DELETE',
      });
      if (!response.ok) {
        const data = (await response.json()) as { error?: string };
        throw new Error(data.error || 'Failed to delete project.');
      }
      onProjectDeleted(id);
    } catch (error) {
      setErrorMsg(
        error instanceof Error ? error.message : 'Could not delete project.',
      );
    } finally {
      setDeletingId(null);
    }
  }

  async function copyText(key: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedKey(key);
      setTimeout(() => setCopiedKey(null), 1600);
    } catch {
      // Ignore clipboard failure
    }
  }

  if (isLoading) {
    return (
      <div className="space-y-3">
        {[1, 2, 3].map((idx) => (
          <div
            key={idx}
            className="h-24 bg-[#121824] border border-slate-800 rounded-xl animate-pulse"
          />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative flex-1 max-w-md">
          <Search
            className="w-4 h-4 text-slate-500 absolute left-3.5 top-1/2 -translate-y-1/2"
            aria-hidden="true"
          />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Filter saved projects..."
            className="w-full min-h-[44px] pl-10 pr-4 bg-[#121824] border border-slate-800 focus:border-orange-500 rounded-lg text-sm text-slate-100 placeholder:text-slate-500 outline-none"
          />
        </div>
        <div className="text-xs text-slate-400 font-mono tabular-nums">
          {filtered.length} of {projects.length} project(s)
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-200"
        >
          {errorMsg}
        </div>
      )}

      {filtered.length === 0 ? (
        <div className="bg-[#121824] border border-slate-800 rounded-xl py-12 px-6 text-center">
          <Clapperboard
            className="w-9 h-9 text-slate-600 mx-auto mb-3"
            aria-hidden="true"
          />
          <h3 className="text-base font-semibold text-slate-200">
            {projects.length === 0
              ? 'No saved animation projects yet'
              : 'No matching projects found'}
          </h3>
          <p className="text-sm text-slate-400 mt-1 max-w-md mx-auto">
            {projects.length === 0
              ? 'Generate your first storyboard in the Studio workspace to store shot lists and prompts in PostgreSQL.'
              : 'Try adjusting your search query.'}
          </p>
          {projects.length === 0 && (
            <button
              type="button"
              onClick={onCreateNew}
              className="mt-4 min-h-[44px] px-4 py-2 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-sm font-medium transition-colors"
            >
              Open Studio
            </button>
          )}
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.map((project) => {
            const isExpanded = expandedId === project.id;
            return (
              <div
                key={project.id}
                className="bg-[#121824] border border-slate-800 rounded-xl overflow-hidden"
              >
                <div className="p-4 sm:p-5 flex items-start justify-between gap-3">
                  <button
                    type="button"
                    onClick={() =>
                      setExpandedId(isExpanded ? null : project.id)
                    }
                    className="flex-1 text-left min-h-[44px]"
                  >
                    <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 font-mono tabular-nums">
                      <span>{project.stylePreset}</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.aspectRatio}</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.scenes.length} shots</span>
                      <span aria-hidden="true">·</span>
                      <span>{project.modelUsed}</span>
                    </div>
                    <h3 className="text-base font-semibold text-slate-100 mt-1">
                      {project.title}
                    </h3>
                    <p className="text-xs text-slate-400 mt-1 line-clamp-2">
                      {project.logline}
                    </p>
                  </button>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleDelete(project.id)}
                      disabled={deletingId === project.id}
                      aria-label={`Delete ${project.title}`}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-rose-400 rounded-lg hover:bg-slate-800/70 transition-colors"
                    >
                      <Trash2 className="w-4 h-4" aria-hidden="true" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setExpandedId(isExpanded ? null : project.id)
                      }
                      aria-label={isExpanded ? 'Collapse scenes' : 'Expand scenes'}
                      className="min-h-[44px] min-w-[44px] flex items-center justify-center text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/70 transition-colors"
                    >
                      {isExpanded ? (
                        <ChevronUp className="w-4 h-4" aria-hidden="true" />
                      ) : (
                        <ChevronDown className="w-4 h-4" aria-hidden="true" />
                      )}
                    </button>
                  </div>
                </div>

                {isExpanded && (
                  <div className="px-4 sm:px-5 pb-5 pt-2 border-t border-slate-800/80 divide-y divide-slate-800/70">
                    {project.scenes.map((scene) => {
                      const key = `${project.id}-${scene.sceneNumber}`;
                      return (
                        <div key={key} className="py-3 first:pt-2 last:pb-0">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-medium text-slate-200">
                              Shot {String(scene.sceneNumber).padStart(2, '0')} ·{' '}
                              {scene.title}
                            </span>
                            <button
                              type="button"
                              onClick={() =>
                                copyText(key, scene.visualPrompt)
                              }
                              className="min-h-[36px] px-2.5 py-1 text-xs text-slate-300 hover:text-white border border-slate-700 rounded-md flex items-center gap-1 whitespace-nowrap"
                            >
                              {copiedKey === key ? (
                                <>
                                  <Check
                                    className="w-3 h-3 text-emerald-400"
                                    aria-hidden="true"
                                  />
                                  <span>Copied</span>
                                </>
                              ) : (
                                <>
                                  <Copy className="w-3 h-3" aria-hidden="true" />
                                  <span>Copy</span>
                                </>
                              )}
                            </button>
                          </div>
                          <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                            {scene.visualPrompt}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
