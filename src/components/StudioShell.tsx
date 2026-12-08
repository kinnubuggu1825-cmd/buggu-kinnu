import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Clapperboard,
  Film,
  FolderKanban,
  Image as ImageIcon,
  Layers,
  LogIn,
  LogOut,
  Menu,
  Mic2,
  Plus,
  Scissors,
  Shield,
  Sparkles,
  UserCheck,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { STARTER_VISUAL_PRESETS, StudioTab } from '../types/studio';
import { ConfirmGenerationModal } from './ConfirmGenerationModal';

const NAV_ITEMS: Array<{ id: StudioTab; label: string; icon: React.ComponentType<{ className?: string }>; adminOnly?: boolean }> = [
  { id: 'video', label: 'Video Studio', icon: Clapperboard },
  { id: 'scenes', label: 'Multi-Scene', icon: Layers },
  { id: 'characters', label: 'Characters', icon: UserCheck },
  { id: 'images', label: 'Image Studio', icon: ImageIcon },
  { id: 'audio', label: 'Audio & Voice', icon: Mic2 },
  { id: 'story', label: 'AI Story', icon: Sparkles },
  { id: 'editor', label: 'Video Editor', icon: Scissors },
  { id: 'library', label: 'Project Library', icon: FolderKanban },
  { id: 'admin', label: 'Admin Control', icon: Shield, adminOnly: true },
];

interface StudioShellProps {
  children: React.ReactNode;
}

export const StudioShell: React.FC<StudioShellProps> = ({ children }) => {
  const {
    user,
    authReady,
    profile,
    isAdmin,
    activeTab,
    setActiveTab,
    projects,
    activeProject,
    setActiveProjectId,
    createProject,
    signingIn,
    signIn,
    logout,
    pendingConfirmation,
    confirming,
    cancelConfirmation,
    executeConfirmation,
    bannerMessage,
    setBannerMessage,
    setVideoDraftImage,
    setVideoDraftPrompt,
  } = useStudio();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [newProjectOpen, setNewProjectOpen] = useState(false);
  const [newProjectName, setNewProjectName] = useState('');

  const activeNav = NAV_ITEMS.find((n) => n.id === activeTab);

  const handleCreateQuickProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    await createProject({ name: newProjectName.trim(), defaultDuration: 20 });
    setNewProjectName('');
    setNewProjectOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#09090d] text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex w-64 shrink-0 flex-col bg-[#0d0e14] border-r border-zinc-800/80">
        <div className="h-14 px-5 flex items-center gap-2.5 border-b border-zinc-800/80">
          <div className="w-7 h-7 rounded-lg bg-gradient-to-br from-indigo-500 to-blue-600 flex items-center justify-center shrink-0">
            <Film className="w-4 h-4 text-white" />
          </div>
          <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap">
            Auteur Studio
          </span>
        </div>

        {/* Active Project Selector */}
        {user && (
          <div className="p-3 border-b border-zinc-800/80 space-y-2">
            <div className="flex items-center justify-between text-xs text-zinc-400 px-1">
              <span>Active Project</span>
              <button
                type="button"
                onClick={() => setNewProjectOpen(true)}
                className="text-indigo-400 hover:text-indigo-300 flex items-center gap-1 font-medium transition-colors"
              >
                <Plus className="w-3.5 h-3.5" />
                New
              </button>
            </div>
            <select
              value={activeProject?.id || ''}
              onChange={(e) => setActiveProjectId(e.target.value)}
              aria-label="Active Project"
              className="w-full bg-[#14151f] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
            >
              {projects.length === 0 ? (
                <option value="">No project yet</option>
              ) : (
                projects.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))
              )}
            </select>
          </div>
        )}

        {/* Navigation Links */}
        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                  isActive
                    ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50 border border-transparent'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        {/* Bottom User & Credits Footer */}
        <div className="p-3 border-t border-zinc-800/80 space-y-2.5">
          {user && profile ? (
            <>
              <div className="px-2.5 py-2 rounded-lg bg-[#14151f] border border-zinc-800/80 space-y-1">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-400">Credits</span>
                  <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                    {profile.credits}
                  </span>
                </div>
                <div className="flex items-center justify-between text-xs text-zinc-400">
                  <span className="truncate max-w-[120px]">{profile.displayName}</span>
                  <span className="capitalize">{profile.plan}</span>
                </div>
              </div>
              <button
                type="button"
                onClick={logout}
                className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-medium text-zinc-300 hover:text-white bg-zinc-800/60 hover:bg-zinc-800 transition-colors"
              >
                <LogOut className="w-3.5 h-3.5" />
                Sign Out
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={signIn}
              disabled={!authReady || signingIn}
              className="w-full flex items-center justify-center gap-2 px-3 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
            >
              <LogIn className="w-3.5 h-3.5" />
              {signingIn ? 'Signing in...' : 'Sign In with Google'}
            </button>
          )}
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div className="fixed inset-0 bg-black/70" onClick={() => setMobileMenuOpen(false)} />
          <aside className="relative z-50 w-64 bg-[#0d0e14] border-r border-zinc-800 flex flex-col h-full">
            <div className="h-14 px-4 flex items-center justify-between border-b border-zinc-800">
              <span className="font-display font-bold text-base text-white">Auteur Studio</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-zinc-400 hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.filter((item) => !item.adminOnly || isAdmin).map((item) => {
                const Icon = item.icon;
                const isActive = activeTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveTab(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors ${
                      isActive
                        ? 'bg-indigo-600/15 text-indigo-300 border border-indigo-500/30'
                        : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50 border border-transparent'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left — Primary Action on right */}
        <header className="h-14 px-4 lg:px-6 border-b border-zinc-800/80 bg-[#0b0c11] flex items-center justify-between gap-8 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800"
              aria-label="Open menu"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm text-zinc-400 truncate">
              <span className="text-zinc-200 font-medium whitespace-nowrap">
                {activeProject ? activeProject.name : 'Workspace'}
              </span>
              <span aria-hidden="true">/</span>
              <span className="text-zinc-300 whitespace-nowrap">{activeNav?.label || 'Studio'}</span>
            </div>
          </div>

          <div className="flex items-center gap-3 shrink-0">
            {user && profile ? (
              <button
                type="button"
                onClick={() => setNewProjectOpen(true)}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 rounded-lg transition-colors whitespace-nowrap shrink-0 flex items-center gap-1.5"
              >
                <Plus className="w-3.5 h-3.5" />
                New Project
              </button>
            ) : (
              <button
                type="button"
                onClick={signIn}
                disabled={!authReady || signingIn}
                className="px-3.5 py-1.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0"
              >
                {signingIn ? 'Signing in...' : 'Sign In'}
              </button>
            )}
          </div>
        </header>

        {/* Global Banner */}
        {bannerMessage && (
          <div
            className={`px-6 py-2.5 text-xs flex items-center justify-between gap-4 border-b ${
              bannerMessage.type === 'error'
                ? 'bg-rose-950/40 border-rose-500/30 text-rose-200'
                : bannerMessage.type === 'success'
                ? 'bg-emerald-950/40 border-emerald-500/30 text-emerald-200'
                : 'bg-indigo-950/40 border-indigo-500/30 text-indigo-200'
            }`}
          >
            <div className="flex items-center gap-2">
              {bannerMessage.type === 'error' ? (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              ) : bannerMessage.type === 'info' ? (
                <AlertCircle className="w-4 h-4 text-indigo-400 shrink-0" />
              ) : (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              <span>{bannerMessage.text}</span>
            </div>
            <button
              type="button"
              onClick={() => setBannerMessage(null)}
              className="text-zinc-400 hover:text-white shrink-0"
              aria-label="Dismiss message"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Viewport Content */}
        <main className="flex-1 overflow-y-auto p-4 lg:p-6">
          {!authReady ? (
            <div className="max-w-3xl mx-auto py-16 text-center text-sm text-zinc-400">
              Initializing studio session...
            </div>
          ) : !user ? (
            <div className="max-w-6xl mx-auto space-y-10 py-6">
              <div className="bg-[#111218] border border-zinc-800/90 rounded-xl p-8 lg:p-10 flex flex-col lg:flex-row lg:items-center justify-between gap-8">
                <div className="space-y-4 max-w-2xl">
                  <p className="text-xs font-medium text-indigo-400 tracking-wide">
                    AI Video Production Suite
                  </p>
                  <h1 className="text-3xl lg:text-4xl font-display font-bold text-white tracking-tight text-balance">
                    Direct multi-scene AI films with consistent characters and synchronized audio
                  </h1>
                  <p className="text-sm lg:text-base text-zinc-400 leading-relaxed">
                    Generate 20-second cinematic scenes, lock character appearances across shots, craft multi-language voiceovers, compose scores, and export finished MP4 timelines from one unified studio.
                  </p>
                  <div className="pt-2 flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={signIn}
                      disabled={!authReady || signingIn}
                      className="px-5 py-2.5 rounded-lg text-sm font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-60 disabled:cursor-not-allowed transition-colors flex items-center gap-2"
                    >
                      <LogIn className="w-4 h-4" />
                      {signingIn ? 'Signing in...' : 'Sign In with Google to Start'}
                    </button>
                    <span className="text-xs text-zinc-400">
                      Includes 250 starter credits · Cloud project library · Multi-track MP4 export
                    </span>
                  </div>
                </div>
                <div className="lg:w-80 shrink-0 rounded-lg overflow-hidden border border-zinc-800">
                  <img
                    src={STARTER_VISUAL_PRESETS[0].imageUrl}
                    alt="Cinematic noir starter frame"
                    referrerPolicy="no-referrer"
                    className="w-full h-48 object-cover"
                  />
                </div>
              </div>

              {/* Curated Visual Starter Presets */}
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold text-zinc-100">
                    Production Starter Presets
                  </h2>
                  <span className="text-xs text-zinc-400">
                    Sign in to load presets into Video &amp; Character Studio
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
                  {STARTER_VISUAL_PRESETS.map((preset) => (
                    <div
                      key={preset.id}
                      className="bg-[#111218] border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col"
                    >
                      <div className="aspect-video bg-zinc-900 overflow-hidden">
                        <img
                          src={preset.imageUrl}
                          alt={preset.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div className="p-4 flex-1 flex flex-col justify-between space-y-3">
                        <div className="space-y-1">
                          <h3 className="text-sm font-semibold text-zinc-100">{preset.title}</h3>
                          <p className="text-xs text-zinc-400">
                            {preset.mode} · {preset.visualStyle} · {preset.aspectRatio}
                          </p>
                        </div>
                        <button
                          type="button"
                          disabled={!authReady || signingIn}
                          onClick={() => {
                            setVideoDraftImage(preset.imageUrl);
                            setVideoDraftPrompt(preset.prompt);
                            signIn();
                          }}
                          className="w-full py-2 px-3 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-800/80 hover:bg-zinc-800 disabled:opacity-60 disabled:cursor-not-allowed transition-colors"
                        >
                          {signingIn ? 'Signing in...' : 'Sign In & Load Preset'}
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>

      {/* Quick Create Project Modal */}
      {newProjectOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
          <form
            onSubmit={handleCreateQuickProject}
            className="w-full max-w-md bg-[#111218] border border-zinc-800 rounded-xl p-5 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h3 className="text-base font-semibold text-zinc-100">Create New Studio Project</h3>
              <button
                type="button"
                onClick={() => setNewProjectOpen(false)}
                className="p-1 text-zinc-400 hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-zinc-300">Project Title</label>
              <input
                type="text"
                required
                maxLength={140}
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="e.g., Cyberpunk Short Film — Episode 1"
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100 focus:outline-none focus:border-indigo-500"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewProjectOpen(false)}
                className="px-4 py-2 text-xs font-medium text-zinc-300 bg-zinc-800 rounded-lg hover:bg-zinc-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-indigo-600 rounded-lg hover:bg-indigo-500"
              >
                Create Project
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Credit & Cost Confirmation Gate */}
      <ConfirmGenerationModal
        confirmation={pendingConfirmation}
        remainingCredits={profile?.credits ?? 0}
        isRunning={confirming}
        onCancel={cancelConfirmation}
        onConfirm={executeConfirmation}
      />
    </div>
  );
};
