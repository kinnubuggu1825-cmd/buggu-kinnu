import React, { useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Download,
  Film,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Trash2,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { ApiError, apiRequest } from '../lib/apiClient';
import {
  AspectRatio,
  CAMERA_ANGLES,
  CAMERA_MOVEMENTS,
  LIGHTING_PRESETS,
  Scene,
  VIDEO_MODES,
  VideoFps,
  VideoResolution,
  VISUAL_STYLES,
} from '../types/studio';

export const SceneStudioView: React.FC = () => {
  const {
    activeProject,
    createProject,
    scenes,
    createScene,
    updateScene,
    deleteScene,
    reorderScenes,
    characters,
    providers,
    adminConfig,
    saveMediaAsset,
    logGenerationJob,
    updateGenerationJob,
    deductCredits,
    requestConfirmation,
    setBannerMessage,
    setActiveTab,
  } = useStudio();

  const [selectedSceneId, setSelectedSceneId] = useState<string>('');
  const [generatingSceneId, setGeneratingSceneId] = useState<string>('');
  const [previewAllIndex, setPreviewAllIndex] = useState<number | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportedUrl, setExportedUrl] = useState('');
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);

  const readyScenes = useMemo(() => scenes.filter((s) => Boolean(s.videoUrl)), [scenes]);
  const activeScene = useMemo(
    () => scenes.find((s) => s.id === selectedSceneId) || scenes[0] || null,
    [scenes, selectedSceneId]
  );

  const totalDuration = useMemo(
    () => scenes.reduce((sum, s) => sum + (s.duration || 20), 0),
    [scenes]
  );

  const handleAddScene = async () => {
    let projectId = activeProject?.id;
    if (!projectId) {
      const created = await createProject({ name: 'Multi-Scene Production', defaultDuration: 20 });
      projectId = created?.id;
    }
    if (!projectId) return;
    const createdScene = await createScene(projectId, {
      title: `Scene ${scenes.length + 1}`,
      duration: activeProject?.defaultDuration || 20,
      aspectRatio: activeProject?.aspectRatio || '16:9',
      resolution: activeProject?.resolution || '720p',
      fps: activeProject?.fps || 24,
      visualStyle: activeProject?.visualStyle || 'Cinematic',
      prompt: '',
    });
    if (createdScene) {
      setSelectedSceneId(createdScene.id);
    }
  };

  const handleMove = async (index: number, direction: -1 | 1) => {
    if (!activeProject) return;
    const target = index + direction;
    if (target < 0 || target >= scenes.length) return;
    const ids = scenes.map((s) => s.id);
    const [moved] = ids.splice(index, 1);
    ids.splice(target, 0, moved);
    await reorderScenes(activeProject.id, ids);
  };

  const runGenerateScene = async (scene: Scene) => {
    if (!activeProject) return;
    setGeneratingSceneId(scene.id);
    const cost = adminConfig.videoCostPerGen || 25;
    await updateScene(activeProject.id, scene.id, { status: 'generating', errorMessage: '' });

    const charRefs = characters.filter((c) => scene.characterIds.includes(c.id));
    const provider = providers.find((p) => p.id === scene.providerId) || providers[0];

    const jobId = await logGenerationJob({
      projectId: activeProject.id,
      type: 'video',
      provider: scene.providerId || 'gemini-omni',
      model: provider?.model || 'gemini-omni-1.2-flash',
      prompt: scene.prompt,
      status: 'processing',
      creditCost: cost,
      errorMessage: '',
      outputUrl: '',
    });

    try {
      const result = await apiRequest<{
        videoUrl: string;
        interactionId: string;
        duration: number;
        model: string;
      }>('/api/ai/video', {
        method: 'POST',
        body: JSON.stringify({
          providerId: scene.providerId || 'gemini-omni',
          mode: scene.mode,
          prompt: scene.prompt,
          duration: scene.duration,
          aspectRatio: scene.aspectRatio,
          resolution: scene.resolution,
          fps: scene.fps,
          quality: scene.quality,
          cameraMovement: scene.cameraMovement,
          cameraAngle: scene.cameraAngle,
          lighting: scene.lighting,
          visualStyle: scene.visualStyle,
          motionIntensity: scene.motionIntensity,
          background: scene.background,
          colorGrading: scene.colorGrading,
          lookType: scene.lookType,
          referenceImageUrl: scene.referenceImageUrl,
          characterReferences: charRefs,
        }),
      });

      await updateScene(activeProject.id, scene.id, {
        videoUrl: result.videoUrl,
        interactionId: result.interactionId || '',
        status: 'ready',
        errorMessage: '',
        creditCost: cost,
      });

      await deductCredits(cost);
      if (jobId) {
        await updateGenerationJob(jobId, { status: 'completed', outputUrl: result.videoUrl });
      }
      await saveMediaAsset({
        projectId: activeProject.id,
        type: 'video',
        title: `${activeProject.name} · ${scene.title}`,
        prompt: scene.prompt,
        style: scene.visualStyle,
        url: result.videoUrl,
        mimeType: 'video/mp4',
        duration: result.duration || scene.duration,
        aspectRatio: scene.aspectRatio,
        provider: result.model,
      });

      setBannerMessage({ type: 'success', text: `Scene "${scene.title}" generated successfully.` });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : 'Scene generation failed.';
      await updateScene(activeProject.id, scene.id, {
        status: 'failed',
        errorMessage: msg,
      });
      if (jobId) {
        await updateGenerationJob(jobId, { status: 'failed', errorMessage: msg });
      }
    } finally {
      setGeneratingSceneId('');
    }
  };

  const handleRequestSceneGen = (scene: Scene) => {
    if (!scene.prompt.trim()) {
      setBannerMessage({ type: 'error', text: 'Write a scene prompt before generating.' });
      return;
    }
    const cost = adminConfig.videoCostPerGen || 25;
    requestConfirmation({
      title: `Generate Scene: ${scene.title}`,
      description: 'Generate or regenerate this individual scene clip via the server video provider.',
      providerName: 'Gemini Omni Flash (Veo Engine)',
      modelName: 'gemini-omni-1.2-flash',
      creditCost: cost,
      requiresPaidKey: true,
      details: [`${scene.duration}s · ${scene.aspectRatio} · ${scene.resolution}`],
      onConfirm: () => runGenerateScene(scene),
    });
  };

  const handleCombineAndExport = async () => {
    if (readyScenes.length === 0) {
      setBannerMessage({ type: 'error', text: 'Generate at least one scene video first before combining.' });
      return;
    }
    setExporting(true);
    setExportedUrl('');
    try {
      const res = await apiRequest<{ url: string; filename: string; durationSec: number }>(
        '/api/video/export',
        {
          method: 'POST',
          body: JSON.stringify({
            clips: readyScenes.map((s) => ({
              videoUrl: s.videoUrl,
              title: s.title,
              duration: s.duration,
              subtitleText: s.subtitleText || s.dialogueText,
            })),
            audioTracks: readyScenes
              .filter((s) => Boolean(s.audioUrl))
              .map((s, idx) => ({
                audioUrl: s.audioUrl,
                volume: 1,
                startOffset: readyScenes.slice(0, idx).reduce((acc, item) => acc + item.duration, 0),
              })),
            aspectRatio: activeProject?.aspectRatio || '16:9',
            resolution: activeProject?.resolution || '720p',
            fps: activeProject?.fps || 24,
          }),
        }
      );
      setExportedUrl(res.url);
      if (activeProject) {
        await saveMediaAsset({
          projectId: activeProject.id,
          type: 'video',
          title: `${activeProject.name} (Combined Cut)`,
          prompt: `Combined ${readyScenes.length} scenes`,
          style: activeProject.visualStyle,
          url: res.url,
          mimeType: 'video/mp4',
          duration: res.durationSec,
          aspectRatio: activeProject.aspectRatio,
          provider: 'ffmpeg-combiner',
        });
      }
      setBannerMessage({ type: 'success', text: 'All ready scenes combined into a final MP4.' });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'Failed to combine scenes.',
      });
    } finally {
      setExporting(false);
    }
  };

  const currentPreviewScene =
    previewAllIndex !== null ? readyScenes[previewAllIndex] : activeScene;

  return (
    <div className="max-w-[1440px] mx-auto space-y-6">
      {/* Studio Header Bar */}
      <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="space-y-0.5">
          <h1 className="text-lg font-display font-bold text-white">Multi-Scene Video Studio</h1>
          <p className="text-xs text-zinc-400">
            <span className="font-mono tabular-nums">{scenes.length}</span> scenes
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{readyScenes.length}</span> rendered
            <span className="mx-2" aria-hidden="true">·</span>
            Total sequence <span className="font-mono tabular-nums">{totalDuration}s</span>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleAddScene}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Scene (20s)
          </button>
          <button
            type="button"
            onClick={() => {
              if (readyScenes.length === 0) return;
              setPreviewAllIndex(0);
            }}
            disabled={readyScenes.length === 0}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Play className="w-3.5 h-3.5" />
            Preview Full Sequence
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('editor')}
            className="px-3.5 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            <Scissors className="w-3.5 h-3.5" />
            Open Timeline Editor
          </button>
          <button
            type="button"
            onClick={handleCombineAndExport}
            disabled={exporting || readyScenes.length === 0}
            className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-blue-600 hover:bg-blue-500 disabled:opacity-40 transition-colors flex items-center gap-1.5 whitespace-nowrap"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
            {exporting ? 'Combining MP4...' : 'Combine & Export MP4'}
          </button>
        </div>
      </div>

      {/* Exported MP4 Download Banner */}
      {exportedUrl && (
        <div className="bg-emerald-950/35 border border-emerald-500/30 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
          <div className="text-xs text-emerald-200">
            <span className="font-semibold text-emerald-100">Combined MP4 Ready:</span> All rendered scenes have been stitched with ffmpeg.
          </div>
          <a
            href={exportedUrl}
            download={`${activeProject?.name || 'auteur_film'}.mp4`}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            Download Final MP4
          </a>
        </div>
      )}

      {/* Main Split: Scene List + Active Scene Editor & Preview */}
      {scenes.length === 0 ? (
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-12 text-center space-y-4">
          <p className="text-base font-semibold text-zinc-200">No scenes in this project yet</p>
          <p className="text-xs text-zinc-400 max-w-md mx-auto">
            Add scenes manually to direct shot-by-shot, or use the AI Story Assistant to generate a complete multi-scene storyboard automatically.
          </p>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={handleAddScene}
              className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500"
            >
              Create First Scene
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('story')}
              className="px-4 py-2 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700"
            >
              Generate Storyboard with AI
            </button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Scene Queue (Left 5 cols) */}
          <div className="lg:col-span-5 space-y-2.5">
            {scenes.map((scene, idx) => {
              const selected = activeScene?.id === scene.id;
              const isBusy = generatingSceneId === scene.id;
              return (
                <div
                  key={scene.id}
                  onClick={() => {
                    setPreviewAllIndex(null);
                    setSelectedSceneId(scene.id);
                  }}
                  className={`cursor-pointer rounded-xl border p-3.5 transition-colors space-y-2.5 ${
                    selected
                      ? 'bg-[#151722] border-indigo-500/60'
                      : 'bg-[#111218] border-zinc-800/80 hover:border-zinc-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="font-mono text-xs text-zinc-500 tabular-nums">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      <span className="text-sm font-semibold text-zinc-100 truncate">
                        {scene.title}
                      </span>
                    </div>
                    <div className="flex items-center gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                      <button
                        type="button"
                        onClick={() => handleMove(idx, -1)}
                        disabled={idx === 0}
                        className="p-1.5 rounded text-zinc-400 hover:text-white disabled:opacity-30"
                        aria-label="Move scene up"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleMove(idx, 1)}
                        disabled={idx === scenes.length - 1}
                        className="p-1.5 rounded text-zinc-400 hover:text-white disabled:opacity-30"
                        aria-label="Move scene down"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => activeProject && deleteScene(activeProject.id, scene.id)}
                        className="p-1.5 rounded text-zinc-400 hover:text-rose-400"
                        aria-label="Delete scene"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-xs text-zinc-400 line-clamp-2">
                    {scene.prompt || 'No prompt written yet.'}
                  </p>

                  <div className="flex items-center justify-between text-[11px] text-zinc-400 pt-1">
                    <span>
                      <span className="font-mono tabular-nums">{scene.duration}s</span>
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      {scene.aspectRatio}
                      <span className="mx-1.5" aria-hidden="true">·</span>
                      <span
                        className={
                          scene.status === 'ready'
                            ? 'text-emerald-400'
                            : scene.status === 'failed'
                            ? 'text-rose-400'
                            : scene.status === 'generating'
                            ? 'text-indigo-400'
                            : 'text-zinc-400'
                        }
                      >
                        {isBusy ? 'Generating...' : scene.status}
                      </span>
                    </span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        handleRequestSceneGen(scene);
                      }}
                      disabled={isBusy}
                      className="px-2.5 py-1 rounded-md text-xs font-medium bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30 transition-colors flex items-center gap-1"
                    >
                      {scene.videoUrl ? (
                        <>
                          <RefreshCw className="w-3 h-3" />
                          Regenerate
                        </>
                      ) : (
                        <>
                          <Wand2 className="w-3 h-3" />
                          Generate
                        </>
                      )}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected Scene Preview & Inspector (Right 7 cols) */}
          {activeScene && activeProject && (
            <div className="lg:col-span-7 space-y-4">
              {/* Preview Player */}
              <div className="bg-[#111218] border border-zinc-800/80 rounded-xl overflow-hidden">
                <div className="px-4 py-2.5 border-b border-zinc-800/80 flex items-center justify-between text-xs">
                  <span className="font-medium text-zinc-200">
                    {previewAllIndex !== null
                      ? `Sequence Preview: Scene ${previewAllIndex + 1} of ${readyScenes.length} (${currentPreviewScene?.title})`
                      : `Scene Preview: ${activeScene.title}`}
                  </span>
                  {previewAllIndex !== null && (
                    <button
                      type="button"
                      onClick={() => setPreviewAllIndex(null)}
                      className="text-indigo-400 hover:text-indigo-300"
                    >
                      Exit Full Preview
                    </button>
                  )}
                </div>

                <div className="aspect-video bg-[#07070b] flex items-center justify-center relative">
                  {generatingSceneId === activeScene.id ? (
                    <div className="flex flex-col items-center gap-2 text-xs text-zinc-300">
                      <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
                      <span>Rendering scene via Gemini Omni Flash...</span>
                    </div>
                  ) : currentPreviewScene?.videoUrl ? (
                    <video
                      ref={previewVideoRef}
                      key={currentPreviewScene.videoUrl}
                      src={currentPreviewScene.videoUrl}
                      controls
                      autoPlay
                      onEnded={() => {
                        if (previewAllIndex !== null) {
                          const next = previewAllIndex + 1;
                          if (next < readyScenes.length) {
                            setPreviewAllIndex(next);
                          } else {
                            setPreviewAllIndex(null);
                          }
                        }
                      }}
                      className="w-full h-full object-contain bg-black"
                    />
                  ) : (
                    <div className="text-center p-6 text-xs text-zinc-500">
                      This scene has not been generated yet. Edit the prompt and settings below, then click Generate Scene.
                    </div>
                  )}
                  {(currentPreviewScene?.subtitleText || currentPreviewScene?.dialogueText) && (
                    <div className="pointer-events-none absolute inset-x-6 bottom-10 text-center">
                      <span className="inline-block bg-black/75 px-3 py-1 rounded text-xs text-white">
                        {currentPreviewScene.subtitleText || currentPreviewScene.dialogueText}
                      </span>
                    </div>
                  )}
                </div>
              </div>

              {activeScene.errorMessage && (
                <div className="bg-rose-950/35 border border-rose-500/30 rounded-xl p-3.5 flex items-start gap-2.5 text-xs text-rose-200">
                  <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
                  <span>{activeScene.errorMessage}</span>
                </div>
              )}

              {/* Scene Prompt & Controls */}
              <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-400">Scene Title</label>
                    <input
                      type="text"
                      maxLength={140}
                      value={activeScene.title}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, { title: e.target.value })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                    />
                  </div>
                  <div className="space-y-1">
                    <label className="text-xs font-medium text-zinc-400">
                      Scene Duration (Max 20s):{' '}
                      <span className="font-mono text-zinc-200 tabular-nums">{activeScene.duration}s</span>
                    </label>
                    <input
                      type="range"
                      min={3}
                      max={20}
                      value={activeScene.duration}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          duration: Number(e.target.value),
                        })
                      }
                      className="w-full accent-indigo-500 mt-2"
                    />
                  </div>
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Scene Prompt</label>
                  <textarea
                    rows={3}
                    maxLength={3000}
                    value={activeScene.prompt}
                    onChange={(e) =>
                      updateScene(activeProject.id, activeScene.id, { prompt: e.target.value })
                    }
                    placeholder="Describe the visual action, camera motion, and atmosphere for this scene..."
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3 text-xs text-zinc-100"
                  />
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Mode</label>
                    <select
                      value={activeScene.mode}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, { mode: e.target.value })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      {VIDEO_MODES.map((m) => (
                        <option key={m} value={m}>
                          {m}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Aspect</label>
                    <select
                      value={activeScene.aspectRatio}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          aspectRatio: e.target.value as AspectRatio,
                        })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      <option value="16:9">16:9</option>
                      <option value="9:16">9:16</option>
                      <option value="1:1">1:1</option>
                      <option value="4:3">4:3</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Resolution</label>
                    <select
                      value={activeScene.resolution}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          resolution: e.target.value as VideoResolution,
                        })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      <option value="720p">720p</option>
                      <option value="1080p">1080p</option>
                      <option value="4k">4K</option>
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">FPS</label>
                    <select
                      value={activeScene.fps}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          fps: Number(e.target.value) as VideoFps,
                        })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      <option value={24}>24 fps</option>
                      <option value={30}>30 fps</option>
                      <option value={60}>60 fps</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Camera Motion</label>
                    <select
                      value={activeScene.cameraMovement}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          cameraMovement: e.target.value,
                        })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      {CAMERA_MOVEMENTS.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Camera Angle</label>
                    <select
                      value={activeScene.cameraAngle}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          cameraAngle: e.target.value,
                        })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      {CAMERA_ANGLES.map((a) => (
                        <option key={a} value={a}>
                          {a}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Lighting</label>
                    <select
                      value={activeScene.lighting}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, { lighting: e.target.value })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      {LIGHTING_PRESETS.map((l) => (
                        <option key={l} value={l}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1">
                    <label className="text-[11px] text-zinc-400">Visual Style</label>
                    <select
                      value={activeScene.visualStyle}
                      onChange={(e) =>
                        updateScene(activeProject.id, activeScene.id, {
                          visualStyle: e.target.value,
                        })
                      }
                      className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
                    >
                      {VISUAL_STYLES.map((s) => (
                        <option key={s} value={s}>
                          {s}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Characters in Scene */}
                <div className="space-y-1.5">
                  <span className="text-xs font-medium text-zinc-400 flex items-center gap-1.5">
                    <UserCheck className="w-3.5 h-3.5 text-indigo-400" />
                    Consistent Characters in Scene
                  </span>
                  {characters.length === 0 ? (
                    <p className="text-xs text-zinc-500">
                      Create characters in Character Studio to reuse them across scenes.
                    </p>
                  ) : (
                    <div className="flex flex-wrap gap-1.5">
                      {characters.map((c) => {
                        const active = activeScene.characterIds.includes(c.id);
                        return (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              const next = active
                                ? activeScene.characterIds.filter((id) => id !== c.id)
                                : [...activeScene.characterIds, c.id].slice(0, 6);
                              updateScene(activeProject.id, activeScene.id, { characterIds: next });
                            }}
                            className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                              active
                                ? 'bg-indigo-600 text-white'
                                : 'bg-[#09090d] text-zinc-400 border border-zinc-800 hover:text-white'
                            }`}
                          >
                            {c.name}
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>

                <div className="space-y-1">
                  <label className="text-xs font-medium text-zinc-400">Subtitle / Dialogue Line</label>
                  <input
                    type="text"
                    maxLength={1500}
                    value={activeScene.subtitleText}
                    onChange={(e) =>
                      updateScene(activeProject.id, activeScene.id, { subtitleText: e.target.value })
                    }
                    placeholder="Optional subtitle or character dialogue burned into timeline export..."
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>

                <div className="pt-2 flex items-center justify-between border-t border-zinc-800/80">
                  <span className="text-xs text-zinc-400">
                    Generation cost:{' '}
                    <span className="font-mono text-indigo-300 tabular-nums">
                      {adminConfig.videoCostPerGen || 25} credits
                    </span>
                  </span>
                  <button
                    type="button"
                    onClick={() => handleRequestSceneGen(activeScene)}
                    disabled={generatingSceneId === activeScene.id}
                    className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 flex items-center gap-1.5"
                  >
                    <Wand2 className="w-3.5 h-3.5" />
                    {activeScene.videoUrl ? 'Regenerate Scene' : 'Generate Scene'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
