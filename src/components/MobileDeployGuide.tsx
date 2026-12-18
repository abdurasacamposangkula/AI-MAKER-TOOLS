// src/components/MobileDeployGuide.tsx
import { useState } from 'react';
import { Check, Copy, GitBranch, Smartphone } from 'lucide-react';

export function MobileDeployGuide() {
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const backendOrigin =
    typeof window !== 'undefined' ? window.location.origin : '';

  async function copyValue(id: string, value: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopiedId(id);
      setTimeout(() => setCopiedId(null), 1800);
    } catch {
      // Ignore clipboard failure
    }
  }

  return (
    <div className="space-y-5 max-w-3xl">
      <section className="bg-[#121824] border border-slate-800 rounded-xl p-5 sm:p-6">
        <div className="flex items-center gap-2 text-xs font-medium text-orange-400">
          <Smartphone className="w-4 h-4" aria-hidden="true" />
          <span>Phone-First Build Guide</span>
        </div>
        <h2 className="text-xl font-semibold text-white mt-1.5">
          Compile Android APK on Your Phone via GitHub Actions
        </h2>
        <p className="text-sm text-slate-300 mt-2 leading-relaxed">
          Your project already includes{' '}
          <code className="text-xs text-orange-300 bg-[#0B0F17] px-1.5 py-0.5 rounded">
            capacitor.config.ts
          </code>{' '}
          and{' '}
          <code className="text-xs text-orange-300 bg-[#0B0F17] px-1.5 py-0.5 rounded">
            .github/workflows/android-apk.yml
          </code>
          . You can build and download the Android APK directly from your phone
          browser without a laptop.
        </p>
      </section>

      <section className="bg-[#121824] border border-slate-800 rounded-xl divide-y divide-slate-800">
        <div className="p-5 space-y-2">
          <div className="text-xs font-mono text-slate-400">01. Sync to GitHub</div>
          <h3 className="text-base font-semibold text-white">
            Push Repository from AI Studio
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            Tap the GitHub icon in AI Studio&apos;s top toolbar to push all files
            to a GitHub repository.
          </p>
        </div>

        <div className="p-5 space-y-3">
          <div className="text-xs font-mono text-slate-400">
            02. Point the APK to Your Hosted Backend
          </div>
          <h3 className="text-base font-semibold text-white">
            Add GitHub Repository Variable
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            In GitHub on your phone, open{' '}
            <strong className="text-white">
              Settings &gt; Secrets and variables &gt; Actions &gt; Variables
            </strong>{' '}
            and add{' '}
            <code className="text-xs text-orange-300 bg-[#0B0F17] px-1.5 py-0.5 rounded">
              VITE_API_BASE_URL
            </code>{' '}
            with your hosted app URL:
          </p>
          <div className="flex items-center justify-between gap-2 p-3 rounded-lg bg-[#0B0F17] border border-slate-800">
            <code className="text-xs text-slate-200 truncate font-mono">
              {backendOrigin}
            </code>
            <button
              type="button"
              onClick={() => copyValue('url', backendOrigin)}
              className="min-h-[40px] px-3 py-1.5 text-xs font-medium text-white bg-slate-800 hover:bg-slate-700 rounded-md flex items-center gap-1.5 shrink-0"
            >
              {copiedId === 'url' ? (
                <>
                  <Check className="w-3.5 h-3.5 text-emerald-400" aria-hidden="true" />
                  <span>Copied</span>
                </>
              ) : (
                <>
                  <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Copy URL</span>
                </>
              )}
            </button>
          </div>
        </div>

        <div className="p-5 space-y-2">
          <div className="text-xs font-mono text-slate-400">
            03. Build & Install APK on Android
          </div>
          <h3 className="text-base font-semibold text-white">
            Run Workflow & Download Artifact
          </h3>
          <ol className="text-sm text-slate-300 space-y-2 list-decimal list-inside leading-relaxed">
            <li>
              Open your GitHub repository&apos;s <strong className="text-white">Actions</strong> tab.
            </li>
            <li>
              Select <strong className="text-white">Build Android APK</strong> and tap{' '}
              <strong className="text-white">Run workflow</strong>.
            </li>
            <li>
              When the workflow finishes, scroll to{' '}
              <strong className="text-white">Artifacts</strong> and tap{' '}
              <strong className="text-white">animax-ai-studio-debug-apk</strong> to
              download and unzip the APK on your Android phone.
            </li>
          </ol>
        </div>

        <div className="p-5 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-mono text-slate-400">
            <GitBranch className="w-3.5 h-3.5" aria-hidden="true" />
            <span>External Supabase Schema Included</span>
          </div>
          <p className="text-xs text-slate-400 leading-relaxed">
            Inside AI Studio, your data runs on managed Cloud SQL PostgreSQL. If
            you later deploy standalone to Supabase, run{' '}
            <code className="text-slate-200">
              supabase/migrations/001_init.sql
            </code>{' '}
            in the Supabase SQL Editor.
          </p>
        </div>
      </section>
    </div>
  );
}
