// src/App.tsx
import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  Clapperboard,
  FolderKanban,
  Loader2,
  LogIn,
  LogOut,
  ServerCog,
  Smartphone,
} from 'lucide-react';
import { AdminProviderManager } from './components/AdminProviderManager';
import { MobileDeployGuide } from './components/MobileDeployGuide';
import { ProjectsLibrary } from './components/ProjectsLibrary';
import { StudioWorkspace } from './components/StudioWorkspace';
import { auth, authFetch, logOut, signInWithGoogle } from './lib/firebase';
import type {
  AiProviderRecord,
  ProviderHealthLogRecord,
  StudioProjectRecord,
  StudioUser,
} from './types/studio';

type ActiveTab = 'studio' | 'projects' | 'providers' | 'deploy';

const NAV_ITEMS: Array<{
  id: ActiveTab;
  label: string;
  mobileLabel: string;
  icon: typeof Clapperboard;
}> = [
  { id: 'studio', label: 'Animation Studio', mobileLabel: 'Studio', icon: Clapperboard },
  { id: 'projects', label: 'Saved Projects', mobileLabel: 'Projects', icon: FolderKanban },
  { id: 'providers', label: 'Provider Manager', mobileLabel: 'Providers', icon: ServerCog },
  { id: 'deploy', label: 'Android APK', mobileLabel: 'APK Build', icon: Smartphone },
];

export default function App() {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [authError, setAuthError] = useState<string | null>(null);
  const [signingIn, setSigningIn] = useState(false);

  const [dbUser, setDbUser] = useState<StudioUser | null>(null);
  const [providers, setProviders] = useState<AiProviderRecord[]>([]);
  const [healthLogs, setHealthLogs] = useState<ProviderHealthLogRecord[]>([]);
  const [projects, setProjects] = useState<StudioProjectRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<ActiveTab>('studio');

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      setFirebaseUser(user);
      setAuthReady(true);
      if (!user) {
        setDbUser(null);
        setProviders([]);
        setHealthLogs([]);
        setProjects([]);
      }
    });
    return unsubscribe;
  }, []);

  const loadWorkspaceData = useCallback(async () => {
    if (!auth.currentUser) return;
    setLoadingData(true);
    setDataError(null);
    try {
      const [meRes, provRes, projRes] = await Promise.all([
        authFetch('/api/me'),
        authFetch('/api/providers'),
        authFetch('/api/projects'),
      ]);

      if (!meRes.ok) {
        const err = (await meRes.json()) as { error?: string };
        throw new Error(err.error || 'Failed to verify user session.');
      }
      if (!provRes.ok) {
        const err = (await provRes.json()) as { error?: string };
        throw new Error(err.error || 'Failed to load AI providers.');
      }
      if (!projRes.ok) {
        const err = (await projRes.json()) as { error?: string };
        throw new Error(err.error || 'Failed to load studio projects.');
      }

      const meData = (await meRes.json()) as { user: StudioUser };
      const provData = (await provRes.json()) as {
        providers: AiProviderRecord[];
        logs: ProviderHealthLogRecord[];
      };
      const projData = (await projRes.json()) as {
        projects: StudioProjectRecord[];
      };

      setDbUser(meData.user);
      setProviders(provData.providers);
      setHealthLogs(provData.logs);
      setProjects(projData.projects);
    } catch (error) {
      setDataError(
        error instanceof Error
          ? error.message
          : 'Failed to load workspace data.',
      );
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    if (authReady && firebaseUser) {
      void loadWorkspaceData();
    }
  }, [authReady, firebaseUser, loadWorkspaceData]);

  async function handleSignIn() {
    setAuthError(null);
    setSigningIn(true);
    try {
      await signInWithGoogle();
    } catch (error: unknown) {
      const errObj = error as { code?: string; message?: string };
      const errCode = errObj?.code || '';
      const errMsg = errObj?.message || '';
      if (
        errCode === 'auth/unauthorized-domain' ||
        errMsg.includes('auth/unauthorized-domain')
      ) {
        const domain = window.location.hostname;
        setAuthError(
          `Firebase Error (auth/unauthorized-domain): The domain "${domain}" is not authorized for Google Sign-In. Please open your Firebase Console (dub-seeker-1m2sj) under Authentication > Settings > Authorized domains and add "${domain}".`,
        );
      } else if (
        errCode === 'auth/operation-not-allowed' ||
        errCode === 'auth/invalid-action-code' ||
        errMsg.includes('operation-not-allowed') ||
        errMsg.includes('invalid action') ||
        errMsg.includes('requested action is invalid')
      ) {
        setAuthError(
          `Firebase Error: Google Sign-In is not enabled in your Firebase Project (dub-seeker-1m2sj). Please go to the Firebase Console -> Authentication -> Sign-in method -> Google and enable it.`,
        );
      } else {
        setAuthError(
          error instanceof Error
            ? error.message
            : 'Google sign-in could not be completed.',
        );
      }
    } finally {
      setSigningIn(false);
    }
  }

  async function handleSignOut() {
    await logOut();
  }

  if (!authReady) {
    return (
      <div className="min-h-screen bg-[#0B0F17] flex items-center justify-center p-6">
        <div className="flex items-center gap-3 text-sm text-slate-300">
          <Loader2 className="w-5 h-5 animate-spin text-orange-500" aria-hidden="true" />
          <span>Initializing ANIMAX AI STUDIO...</span>
        </div>
      </div>
    );
  }

  if (!firebaseUser) {
    return (
      <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex flex-col justify-center px-5 py-10">
        <div className="w-full max-w-md mx-auto bg-[#121824] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
          <div>
            <div className="text-xs font-mono text-orange-400">
              AI Animation Production Console
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold text-white mt-1.5 tracking-tight">
              ANIMAX AI STUDIO
            </h1>
            <p className="text-sm text-slate-300 mt-2 leading-relaxed">
              Direct multi-scene storyboards, manage live AI provider routes in
              PostgreSQL, and build your Android Capacitor APK directly via
              GitHub Actions.
            </p>
          </div>

          <div className="border-t border-slate-800 pt-5 space-y-3 text-xs text-slate-400">
            <div className="flex items-center justify-between">
              <span>Database Storage</span>
              <span className="font-mono text-slate-200">PostgreSQL</span>
            </div>
            <div className="flex items-center justify-between">
              <span>AI Engine</span>
              <span className="font-mono text-slate-200">
                Multi-Provider Router
              </span>
            </div>
            <div className="flex items-center justify-between">
              <span>Mobile Build</span>
              <span className="font-mono text-slate-200">
                Capacitor Android APK
              </span>
            </div>
          </div>

          {authError && (
            <div
              role="alert"
              className="p-3 rounded-lg bg-rose-950/50 border border-rose-800 text-xs text-rose-200"
            >
              {authError}
            </div>
          )}

          <button
            type="button"
            onClick={() => void handleSignIn()}
            disabled={signingIn}
            className="w-full min-h-[48px] px-5 py-3 rounded-xl bg-orange-600 hover:bg-orange-500 disabled:opacity-60 text-white font-semibold text-sm flex items-center justify-center gap-2 transition-colors"
          >
            {signingIn ? (
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
            ) : (
              <LogIn className="w-4 h-4" aria-hidden="true" />
            )}
            <span>Sign in with Google</span>
          </button>
        </div>
      </div>
    );
  }

  const currentNav = NAV_ITEMS.find((item) => item.id === activeTab)!;

  return (
    <div className="min-h-screen bg-[#0B0F17] text-slate-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:w-60 md:flex-col md:fixed md:inset-y-0 bg-[#0E131D] border-r border-slate-800/90">
        <div className="h-14 px-5 flex items-center border-b border-slate-800/90">
          <span className="font-display text-base font-bold tracking-tight text-white whitespace-nowrap">
            ANIMAX AI STUDIO
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Workspace">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full min-h-[44px] px-3.5 py-2.5 rounded-lg text-sm font-medium flex items-center gap-3 transition-colors whitespace-nowrap ${
                  active
                    ? 'bg-orange-600/15 text-orange-300'
                    : 'text-slate-400 hover:text-slate-100 hover:bg-slate-800/60'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-800/90 space-y-3">
          <div className="text-xs">
            <div className="text-slate-200 font-medium truncate">
              {dbUser?.displayName || firebaseUser.email}
            </div>
            <div className="text-slate-500 font-mono truncate">
              {dbUser?.role ?? 'creator'}
            </div>
          </div>
          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="w-full min-h-[44px] px-3 py-2 rounded-lg border border-slate-800 hover:border-slate-700 text-xs font-medium text-slate-300 hover:text-white flex items-center justify-center gap-2 transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Main Column */}
      <div className="flex-1 md:pl-60 flex flex-col min-w-0">
        <header className="sticky top-0 z-30 h-12 md:h-14 px-4 sm:px-6 bg-[#0B0F17]/90 backdrop-blur-md border-b border-slate-800/90 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2 min-w-0">
            <span className="md:hidden font-display text-sm font-bold text-white whitespace-nowrap">
              ANIMAX
            </span>
            <span className="md:hidden text-slate-600" aria-hidden="true">
              /
            </span>
            <h1 className="text-sm font-semibold text-slate-200 truncate">
              {currentNav.label}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {activeTab !== 'studio' ? (
              <button
                type="button"
                onClick={() => setActiveTab('studio')}
                className="min-h-[36px] md:min-h-[40px] px-3.5 py-1.5 rounded-lg bg-orange-600 hover:bg-orange-500 text-white text-xs font-semibold whitespace-nowrap transition-colors"
              >
                New Shotlist
              </button>
            ) : (
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="md:hidden min-h-[36px] px-3 py-1.5 rounded-lg border border-slate-700 text-slate-300 text-xs font-medium whitespace-nowrap"
              >
                Sign Out
              </button>
            )}
          </div>
        </header>

        <main className="flex-1 px-4 sm:px-6 lg:px-8 py-6 pb-24 md:pb-8 max-w-7xl w-full mx-auto">
          {dataError && (
            <div
              role="alert"
              className="mb-5 p-4 rounded-xl bg-rose-950/50 border border-rose-800/70 text-xs text-rose-200 flex items-center justify-between gap-3"
            >
              <span>{dataError}</span>
              <button
                type="button"
                onClick={() => void loadWorkspaceData()}
                className="min-h-[36px] px-3 py-1.5 rounded-md bg-rose-900/70 hover:bg-rose-900 text-white font-medium whitespace-nowrap"
              >
                Retry
              </button>
            </div>
          )}

          {activeTab === 'studio' && (
            <StudioWorkspace
              providers={providers}
              onProjectCreated={(created) =>
                setProjects((prev) => [created, ...prev])
              }
              onOpenProviders={() => setActiveTab('providers')}
            />
          )}

          {activeTab === 'projects' && (
            <ProjectsLibrary
              projects={projects}
              isLoading={loadingData}
              onProjectDeleted={(id) =>
                setProjects((prev) => prev.filter((p) => p.id !== id))
              }
              onCreateNew={() => setActiveTab('studio')}
            />
          )}

          {activeTab === 'providers' && (
            <AdminProviderManager
              providers={providers}
              logs={healthLogs}
              userRole={dbUser?.role ?? 'creator'}
              isLoading={loadingData}
              onRefresh={loadWorkspaceData}
            />
          )}

          {activeTab === 'deploy' && <MobileDeployGuide />}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (Thumb Zone, <=15% total sticky height) */}
      <nav
        aria-label="Mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-[#0E131D]/95 backdrop-blur-md border-t border-slate-800 pb-safe"
      >
        <div className="grid grid-cols-4 h-[60px]">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`min-h-[44px] flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors ${
                  active ? 'text-orange-400' : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                <Icon className="w-5 h-5" aria-hidden="true" />
                <span className="truncate max-w-[72px]">
                  {item.mobileLabel}
                </span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
