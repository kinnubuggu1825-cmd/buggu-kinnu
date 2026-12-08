import React, { useMemo, useState } from 'react';
import {
  Check,
  Download,
  Edit3,
  Folder as FolderIcon,
  FolderPlus,
  Plus,
  Trash2,
  X,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';

export const LibraryView: React.FC = () => {
  const {
    projects,
    activeProject,
    setActiveProjectId,
    createProject,
    updateProject,
    deleteProject,
    folders,
    createFolder,
    deleteFolder,
    mediaAssets,
    deleteMediaAsset,
    setActiveTab,
  } = useStudio();

  const [selectedFolderId, setSelectedFolderId] = useState<string>('all');
  const [newFolderName, setNewFolderName] = useState('');
  const [newProjectName, setNewProjectName] = useState('');
  const [renamingId, setRenamingId] = useState('');
  const [renameText, setRenameText] = useState('');
  const [assetFilter, setAssetFilter] = useState<'all' | 'video' | 'image' | 'audio'>('all');

  const filteredProjects = useMemo(() => {
    if (selectedFolderId === 'all') return projects;
    return projects.filter((p) => p.folderId === selectedFolderId);
  }, [projects, selectedFolderId]);

  const filteredAssets = useMemo(() => {
    if (assetFilter === 'all') return mediaAssets;
    if (assetFilter === 'audio') {
      return mediaAssets.filter((m) => ['audio', 'music', 'sfx'].includes(m.type));
    }
    return mediaAssets.filter((m) => m.type === assetFilter);
  }, [mediaAssets, assetFilter]);

  const handleCreateFolder = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    await createFolder(newFolderName.trim());
    setNewFolderName('');
  };

  const handleCreateProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjectName.trim()) return;
    await createProject({
      name: newProjectName.trim(),
      folderId: selectedFolderId !== 'all' ? selectedFolderId : '',
      defaultDuration: 20,
    });
    setNewProjectName('');
  };

  return (
    <div className="max-w-[1440px] mx-auto space-y-8">
      {/* Projects & Folders Section */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Folders Sidebar (3 cols) */}
        <div className="lg:col-span-3 bg-[#111218] border border-zinc-800/80 rounded-xl p-4 space-y-4">
          <h2 className="text-sm font-semibold text-zinc-100">Project Folders</h2>

          <form onSubmit={handleCreateFolder} className="flex gap-1.5">
            <input
              type="text"
              maxLength={80}
              value={newFolderName}
              onChange={(e) => setNewFolderName(e.target.value)}
              placeholder="New folder..."
              className="flex-1 bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-100"
            />
            <button
              type="submit"
              className="p-2 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white"
              aria-label="Create folder"
            >
              <FolderPlus className="w-3.5 h-3.5" />
            </button>
          </form>

          <div className="space-y-1">
            <button
              type="button"
              onClick={() => setSelectedFolderId('all')}
              className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-medium ${
                selectedFolderId === 'all'
                  ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                  : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50'
              }`}
            >
              <span>All Projects</span>
              <span className="font-mono tabular-nums">{projects.length}</span>
            </button>
            {folders.map((f) => (
              <div
                key={f.id}
                className={`flex items-center justify-between px-3 py-2 rounded-lg text-xs ${
                  selectedFolderId === f.id
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/30'
                    : 'text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800/50'
                }`}
              >
                <button
                  type="button"
                  onClick={() => setSelectedFolderId(f.id)}
                  className="flex items-center gap-2 truncate flex-1 text-left"
                >
                  <FolderIcon className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">{f.name}</span>
                </button>
                <button
                  type="button"
                  onClick={() => deleteFolder(f.id)}
                  className="text-zinc-500 hover:text-rose-400 ml-2"
                  aria-label={`Delete folder ${f.name}`}
                >
                  <Trash2 className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* Projects Grid (9 cols) */}
        <div className="lg:col-span-9 space-y-4">
          <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
            <h1 className="text-base font-display font-bold text-white">Saved Studio Projects</h1>
            <form onSubmit={handleCreateProject} className="flex gap-2">
              <input
                type="text"
                maxLength={140}
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="New project name..."
                className="bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-1.5 text-xs text-zinc-100 w-52"
              />
              <button
                type="submit"
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                Create
              </button>
            </form>
          </div>

          {filteredProjects.length === 0 ? (
            <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-10 text-center text-xs text-zinc-500">
              No projects in this view yet. Create one above to organize scenes and renders.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {filteredProjects.map((p) => {
                const isCurrent = activeProject?.id === p.id;
                return (
                  <div
                    key={p.id}
                    className={`rounded-xl border p-4 space-y-3 ${
                      isCurrent
                        ? 'bg-[#151722] border-indigo-500/50'
                        : 'bg-[#111218] border-zinc-800/80'
                    }`}
                  >
                    {renamingId === p.id ? (
                      <div className="flex items-center gap-1.5">
                        <input
                          type="text"
                          value={renameText}
                          onChange={(e) => setRenameText(e.target.value)}
                          className="flex-1 bg-[#09090d] border border-zinc-700 rounded px-2 py-1 text-xs text-white"
                        />
                        <button
                          type="button"
                          onClick={async () => {
                            await updateProject(p.id, { name: renameText });
                            setRenamingId('');
                          }}
                          className="p-1 text-emerald-400"
                        >
                          <Check className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setRenamingId('')}
                          className="p-1 text-zinc-400"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-start justify-between gap-2">
                        <h3 className="text-sm font-semibold text-zinc-100 truncate">{p.name}</h3>
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingId(p.id);
                              setRenameText(p.name);
                            }}
                            className="p-1 text-zinc-500 hover:text-zinc-200"
                            aria-label="Rename project"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteProject(p.id)}
                            className="p-1 text-zinc-500 hover:text-rose-400"
                            aria-label="Delete project"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    )}

                    <p className="text-xs text-zinc-400 line-clamp-2">
                      {p.description || `${p.visualStyle} production`}
                    </p>

                    <div className="text-[11px] text-zinc-500 font-mono tabular-nums">
                      {p.defaultDuration}s · {p.aspectRatio} · {p.resolution} · {p.fps}fps
                    </div>

                    <div className="flex items-center gap-2 pt-1">
                      <select
                        value={p.folderId || ''}
                        onChange={(e) => updateProject(p.id, { folderId: e.target.value })}
                        className="bg-[#09090d] border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-300"
                        aria-label="Move project to folder"
                      >
                        <option value="">No Folder</option>
                        {folders.map((f) => (
                          <option key={f.id} value={f.id}>
                            {f.name}
                          </option>
                        ))}
                      </select>
                      <button
                        type="button"
                        onClick={() => {
                          setActiveProjectId(p.id);
                          setActiveTab('scenes');
                        }}
                        className="flex-1 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30"
                      >
                        Open Project
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>

      {/* Saved Media Assets Section */}
      <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-zinc-800/80">
          <h2 className="text-base font-semibold text-white">Generated Media &amp; Exports</h2>
          <div className="flex gap-1 p-1 bg-[#09090d] rounded-lg border border-zinc-800">
            {(
              [
                ['all', 'All Assets'],
                ['video', 'Videos'],
                ['image', 'Images'],
                ['audio', 'Audio & Music'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setAssetFilter(id)}
                className={`px-3 py-1 rounded-md text-xs font-medium ${
                  assetFilter === id ? 'bg-indigo-600 text-white' : 'text-zinc-400 hover:text-zinc-100'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        {filteredAssets.length === 0 ? (
          <p className="text-xs text-zinc-500 py-8 text-center">
            No saved media assets match this filter yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {filteredAssets.map((asset) => (
              <div
                key={asset.id}
                className="bg-[#09090d] border border-zinc-800/80 rounded-xl overflow-hidden flex flex-col"
              >
                {asset.type === 'video' ? (
                  <video src={asset.url} controls className="w-full aspect-video bg-black object-cover" />
                ) : asset.type === 'image' ? (
                  <img
                    src={asset.url}
                    alt={asset.title}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-video object-cover"
                  />
                ) : (
                  <div className="p-4 bg-[#0d0e14]">
                    <audio src={asset.url} controls className="w-full" />
                  </div>
                )}

                <div className="p-3 flex-1 flex flex-col justify-between space-y-2">
                  <div>
                    <p className="text-xs font-semibold text-zinc-100 truncate">{asset.title}</p>
                    <p className="text-[11px] text-zinc-500">
                      {asset.type} · {asset.provider}
                      {asset.duration ? ` · ${asset.duration}s` : ''}
                    </p>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <a
                      href={asset.url}
                      download
                      className="text-xs text-indigo-400 hover:text-indigo-300 flex items-center gap-1"
                    >
                      <Download className="w-3.5 h-3.5" />
                      Download
                    </a>
                    <button
                      type="button"
                      onClick={() => deleteMediaAsset(asset.id)}
                      className="text-zinc-500 hover:text-rose-400"
                      aria-label={`Delete ${asset.title}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
