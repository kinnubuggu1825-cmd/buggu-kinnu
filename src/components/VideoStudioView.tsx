import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  Download,
  Film,
  Loader2,
  Plus,
  Sparkles,
  Upload,
  UserCheck,
  Wand2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { ApiError, apiRequest, fileToBase64 } from '../lib/apiClient';
import {
  AspectRatio,
  CAMERA_ANGLES,
  CAMERA_MOVEMENTS,
  COLOR_GRADINGS,
  LIGHTING_PRESETS,
  LookType,
  MOTION_INTENSITIES,
  STARTER_VISUAL_PRESETS,
  VIDEO_MODES,
  VIDEO_QUALITIES,
  VideoFps,
  VideoResolution,
  VISUAL_STYLES,
} from '../types/studio';

export const VideoStudioView: React.FC = () => {
  const {
    activeProject,
    createProject,
    createScene,
    characters,
    mediaAssets,
    providers,
    adminConfig,
    saveMediaAsset,
    logGenerationJob,
    updateGenerationJob,
    deductCredits,
    requestConfirmation,
    setBannerMessage,
    videoDraftImage,
    setVideoDraftImage,
    videoDraftPrompt,
    setVideoDraftPrompt,
    setActiveTab,
  } = useStudio();

  const [mode, setMode] = useState<string>('Text to Video');
  const [prompt, setPrompt] = useState<string>('');
  const [duration, setDuration] = useState<number>(20);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [resolution, setResolution] = useState<VideoResolution>('720p');
  const [fps, setFps] = useState<VideoFps>(24);
  const [quality, setQuality] = useState<string>('High');
  const [cameraMovement, setCameraMovement] = useState<string>('Smooth Tracking');
  const [cameraAngle, setCameraAngle] = useState<string>('Eye Level');
  const [lighting, setLighting] = useState<string>('Cinematic Volumetric');
  const [visualStyle, setVisualStyle] = useState<string>('Cinematic');
  const [motionIntensity, setMotionIntensity] = useState<string>('Balanced');
  const [background, setBackground] = useState<string>('');
  const [colorGrading, setColorGrading] = useState<string>('Film Neutral');
  const [lookType, setLookType] = useState<LookType>('realistic');
  const [providerId, setProviderId] = useState<string>(adminConfig.defaultProvider || 'gemini-omni');
  const [referenceImageUrl, setReferenceImageUrl] = useState<string>('');
  const [selectedCharIds, setSelectedCharIds] = useState<string[]>([]);

  const [isGenerating, setIsGenerating] = useState(false);
  const [progressLabel, setProgressLabel] = useState('');
  const [generatedVideoUrl, setGeneratedVideoUrl] = useState('');
  const [lastInteractionId, setLastInteractionId] = useState('');
  const [actualDuration, setActualDuration] = useState<number>(20);
  const [errorMsg, setErrorMsg] = useState('');
  const [uploadingRef, setUploadingRef] = useState(false);

  // Pick up drafts transferred from Image Studio or Presets
  useEffect(() => {
    if (videoDraftImage) {
      setReferenceImageUrl(videoDraftImage);
      setMode('Image + Text to Video');
      setVideoDraftImage('');
    }
    if (videoDraftPrompt) {
      setPrompt(videoDraftPrompt);
      setVideoDraftPrompt('');
    }
  }, [videoDraftImage, videoDraftPrompt, setVideoDraftImage, setVideoDraftPrompt]);

  const videoProviders = providers.filter((p) => p.category === 'video');
  const selectedProvider = videoProviders.find((p) => p.id === providerId) || videoProviders[0];
  const savedImages = mediaAssets.filter((m) => m.type === 'image');

  const toggleCharacter = (id: string) => {
    setSelectedCharIds((prev) => {
      if (prev.includes(id)) return prev.filter((c) => c !== id);
      if (prev.length >= 5) return prev;
      return [...prev, id];
    });
  };

  const handleUploadReference = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRef(true);
    setErrorMsg('');
    try {
      const { base64Data, mimeType } = await fileToBase64(file);
      const res = await apiRequest<{ url: string }>('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({ base64Data, mimeType, prefix: 'refimg' }),
      });
      setReferenceImageUrl(res.url);
      if (mode === 'Text to Video') setMode('Image + Text to Video');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reference image upload failed.');
    } finally {
      setUploadingRef(false);
    }
  };

  const runVideoGeneration = async (extendMode = false) => {
    setIsGenerating(true);
    setErrorMsg('');
    setProgressLabel(
      extendMode
        ? 'Extending generated clip seamlessly...'
        : duration > 15
        ? 'Generating 20s sequence (Pass 1 + seamless extension)...'
        : `Generating ${duration}s video via ${selectedProvider?.name || 'Gemini Omni Flash'}...`
    );

    const projectId = activeProject?.id || '';
    const charRefs = characters.filter((c) => selectedCharIds.includes(c.id));
    const creditCost = adminConfig.videoCostPerGen || 25;

    const jobId = await logGenerationJob({
      projectId,
      type: 'video',
      provider: providerId,
      model: selectedProvider?.model || 'gemini-omni-1.2-flash',
      prompt: prompt.trim(),
      status: 'processing',
      creditCost,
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
          providerId,
          mode,
          prompt,
          duration,
          aspectRatio,
          resolution,
          fps,
          quality,
          cameraMovement,
          cameraAngle,
          lighting,
          visualStyle,
          motionIntensity,
          background,
          colorGrading,
          lookType,
          referenceImageUrl,
          characterReferences: charRefs,
          previousInteractionId: extendMode ? lastInteractionId : '',
          extendMode,
        }),
      });

      setGeneratedVideoUrl(result.videoUrl);
      setLastInteractionId(result.interactionId || '');
      setActualDuration(result.duration || duration);

      await deductCredits(creditCost);

      if (jobId) {
        await updateGenerationJob(jobId, {
          status: 'completed',
          outputUrl: result.videoUrl,
        });
      }

      await saveMediaAsset({
        projectId,
        type: 'video',
        title: `${mode}: ${prompt.trim().slice(0, 48)}`,
        prompt: prompt.trim(),
        style: visualStyle,
        url: result.videoUrl,
        mimeType: 'video/mp4',
        duration: result.duration || duration,
        aspectRatio,
        provider: result.model,
      });

      setBannerMessage({ type: 'success', text: 'Video generated and saved to Project Library.' });
    } catch (err) {
      const msg =
        err instanceof ApiError
          ? err.message
          : err instanceof Error
          ? err.message
          : 'Video generation failed.';
      setErrorMsg(msg);
      if (jobId) {
        await updateGenerationJob(jobId, {
          status: 'failed',
          errorMessage: msg,
        });
      }
    } finally {
      setIsGenerating(false);
      setProgressLabel('');
    }
  };

  const handleRequestGenerate = (extendMode = false) => {
    if (!prompt.trim()) {
      setErrorMsg('Enter a prompt describing the video scene first.');
      return;
    }
    const cost = adminConfig.videoCostPerGen || 25;
    requestConfirmation({
      title: extendMode ? 'Confirm Video Extension' : 'Confirm Video Generation',
      description: extendMode
        ? 'Extend the current generated video clip seamlessly with matching lighting and characters.'
        : 'Generate a real AI video clip using the configured server-side provider.',
      providerName: selectedProvider?.name || 'Gemini Omni Flash',
      modelName: selectedProvider?.model || 'gemini-omni-1.2-flash',
      creditCost: cost,
      requiresPaidKey: selectedProvider?.requiresPaidKey ?? true,
      details: [
        `${extendMode ? 'Extension (+5-10s)' : `${duration}s default`} · ${aspectRatio} · ${resolution} · ${fps}fps`,
        `${mode} · ${visualStyle}`,
      ],
      onConfirm: () => runVideoGeneration(extendMode),
    });
  };

  const handleSaveAsScene = async () => {
    let targetProjectId = activeProject?.id;
    if (!targetProjectId) {
      const created = await createProject({
        name: prompt.trim().slice(0, 40) || 'New Video Project',
        aspectRatio,
        resolution,
        fps,
        defaultDuration: duration,
        visualStyle,
      });
      targetProjectId = created?.id;
    }
    if (!targetProjectId) return;

    await createScene(targetProjectId, {
      title: prompt.trim().slice(0, 50) || 'Generated Scene',
      mode,
      prompt: prompt.trim(),
      duration: actualDuration || duration,
      aspectRatio,
      resolution,
      fps,
      quality,
      cameraMovement,
      cameraAngle,
      lighting,
      visualStyle,
      motionIntensity,
      background,
      colorGrading,
      lookType,
      characterIds: selectedCharIds,
      referenceImageUrl,
      videoUrl: generatedVideoUrl,
      interactionId: lastInteractionId,
      status: generatedVideoUrl ? 'ready' : 'draft',
      providerId,
      creditCost: generatedVideoUrl ? adminConfig.videoCostPerGen : 0,
    });
    setBannerMessage({ type: 'success', text: 'Scene added to Multi-Scene Studio.' });
    setActiveTab('scenes');
  };

  return (
    <div className="max-w-[1440px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left/Center Column: Preview Stage & Prompt Editor */}
      <div className="xl:col-span-8 space-y-5">
        {/* Large Video Preview Window */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="px-4 py-3 border-b border-zinc-800/80 flex items-center justify-between gap-4">
            <div className="flex items-center gap-2 text-xs text-zinc-400">
              <Film className="w-4 h-4 text-indigo-400" />
              <span className="font-medium text-zinc-200">Studio Monitor</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{duration}s</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{aspectRatio}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{resolution}</span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">{fps}fps</span>
            </div>
            {generatedVideoUrl && (
              <div className="flex items-center gap-2">
                {lastInteractionId && (
                  <button
                    type="button"
                    onClick={() => handleRequestGenerate(true)}
                    disabled={isGenerating}
                    className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition-colors whitespace-nowrap"
                  >
                    Extend Clip
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleSaveAsScene}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 transition-colors whitespace-nowrap flex items-center gap-1.5"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Add to Scene Timeline
                </button>
                <a
                  href={generatedVideoUrl}
                  download={`auteur_video_${Date.now()}.mp4`}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 transition-colors flex items-center gap-1.5 whitespace-nowrap"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download MP4
                </a>
              </div>
            )}
          </div>

          <div className="aspect-video bg-[#07070b] flex items-center justify-center relative">
            {isGenerating ? (
              <div className="flex flex-col items-center gap-3 p-6 text-center max-w-md">
                <Loader2 className="w-8 h-8 text-indigo-400 animate-spin" />
                <p className="text-sm font-medium text-zinc-100">{progressLabel}</p>
                <p className="text-xs text-zinc-400">
                  Server-side rendering is in progress. Real AI video generation can take 1–3 minutes.
                </p>
              </div>
            ) : generatedVideoUrl ? (
              <video
                key={generatedVideoUrl}
                src={generatedVideoUrl}
                controls
                autoPlay
                loop
                className="w-full h-full object-contain bg-black"
              />
            ) : referenceImageUrl ? (
              <div className="relative w-full h-full">
                <img
                  src={referenceImageUrl}
                  alt="Selected visual reference frame"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-contain opacity-85"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 bg-gradient-to-t from-black/85 via-black/40 to-transparent flex items-center justify-between">
                  <span className="text-xs text-zinc-200">
                    Reference frame armed for {mode}
                  </span>
                  <button
                    type="button"
                    onClick={() => setReferenceImageUrl('')}
                    className="text-xs text-zinc-300 hover:text-white underline"
                  >
                    Clear Reference
                  </button>
                </div>
              </div>
            ) : (
              <div className="text-center p-8 max-w-md space-y-2">
                <p className="text-sm font-medium text-zinc-300">
                  Ready for Production
                </p>
                <p className="text-xs text-zinc-500 leading-relaxed">
                  Select a generation mode, configure camera &amp; lighting controls, attach optional character references, and confirm generation below.
                </p>
              </div>
            )}
          </div>
        </div>

        {/* Error Display (Honest Upstream Error Propagation) */}
        {errorMsg && (
          <div className="bg-rose-950/35 border border-rose-500/30 rounded-xl p-4 flex items-start gap-3 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold text-rose-100">Video Generation Error</p>
              <p className="leading-relaxed">{errorMsg}</p>
            </div>
          </div>
        )}

        {/* Mode Selector & Prompt Editor */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-zinc-300">Generation Mode (16 Formats)</label>
              <span className="text-xs text-zinc-500">Default 20s · Multi-character ready</span>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {VIDEO_MODES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setMode(m)}
                  className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors whitespace-nowrap ${
                    mode === m
                      ? 'bg-indigo-600 text-white'
                      : 'bg-[#181922] text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="video-prompt" className="text-xs font-semibold text-zinc-300">
                Scene Prompt &amp; Action Direction
              </label>
              <span className="text-xs font-mono text-zinc-500 tabular-nums">
                {prompt.length}/3000
              </span>
            </div>
            <textarea
              id="video-prompt"
              rows={4}
              maxLength={3000}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Describe subjects, motion, environment, dialogue beat, and atmosphere in detail..."
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3.5 text-sm text-zinc-100 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500 resize-y"
            />
          </div>

          {/* Reference Image & Character Consistency Row */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 pt-1">
            {/* Reference Image Picker */}
            <div className="bg-[#09090d] border border-zinc-800/80 rounded-lg p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300">Reference Frame / Image</span>
                <label className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer flex items-center gap-1">
                  <Upload className="w-3.5 h-3.5" />
                  {uploadingRef ? 'Uploading...' : 'Upload'}
                  <input
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleUploadReference}
                    className="hidden"
                  />
                </label>
              </div>
              <select
                value={referenceImageUrl}
                onChange={(e) => setReferenceImageUrl(e.target.value)}
                aria-label="Choose saved image reference"
                className="w-full bg-[#14151f] border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
              >
                <option value="">None (Text-driven)</option>
                {savedImages.map((img) => (
                  <option key={img.id} value={img.url}>
                    Saved: {img.title}
                  </option>
                ))}
                {STARTER_VISUAL_PRESETS.map((p) => (
                  <option key={p.id} value={p.imageUrl}>
                    Preset: {p.title}
                  </option>
                ))}
              </select>
            </div>

            {/* Character Consistency Selector */}
            <div className="bg-[#09090d] border border-zinc-800/80 rounded-lg p-3.5 space-y-2.5">
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-zinc-300 flex items-center gap-1.5">
                  <UserCheck className="w-3.5 h-3.5 text-indigo-400" />
                  Characters in Scene ({selectedCharIds.length}/5)
                </span>
                <button
                  type="button"
                  onClick={() => setActiveTab('characters')}
                  className="text-xs text-indigo-400 hover:text-indigo-300"
                >
                  Manage
                </button>
              </div>
              {characters.length === 0 ? (
                <p className="text-xs text-zinc-500">
                  No saved characters yet. Create one in Character Studio to lock appearance.
                </p>
              ) : (
                <div className="flex flex-wrap gap-1.5">
                  {characters.map((c) => {
                    const active = selectedCharIds.includes(c.id);
                    return (
                      <button
                        key={c.id}
                        type="button"
                        onClick={() => toggleCharacter(c.id)}
                        className={`px-2.5 py-1 rounded-md text-xs font-medium transition-colors ${
                          active
                            ? 'bg-indigo-600 text-white'
                            : 'bg-[#14151f] text-zinc-400 hover:text-zinc-200 border border-zinc-800'
                        }`}
                      >
                        {c.name}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          <div className="pt-2 flex flex-wrap items-center justify-between gap-4 border-t border-zinc-800/80">
            <div className="text-xs text-zinc-400">
              Estimated cost:{' '}
              <span className="font-mono font-semibold text-indigo-300 tabular-nums">
                {adminConfig.videoCostPerGen || 25} credits
              </span>
              <span className="mx-2" aria-hidden="true">·</span>
              <span>Provider: {selectedProvider?.name || 'Gemini Omni Flash'}</span>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={handleSaveAsScene}
                disabled={!prompt.trim()}
                className="px-4 py-2.5 rounded-lg text-xs font-medium text-zinc-200 bg-zinc-800 hover:bg-zinc-700 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                Save Draft Scene
              </button>
              <button
                type="button"
                onClick={() => handleRequestGenerate(false)}
                disabled={isGenerating}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-colors flex items-center gap-2 whitespace-nowrap"
              >
                <Wand2 className="w-3.5 h-3.5" />
                {isGenerating ? 'Generating...' : `Generate ${duration}s Video`}
              </button>
            </div>
          </div>
        </div>

        {/* Starter Inspiration Strip */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-indigo-400" />
              Quick Load Cinema Presets
            </h3>
            <span className="text-xs text-zinc-500">Click to populate prompt &amp; reference frame</span>
          </div>
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
            {STARTER_VISUAL_PRESETS.map((p) => (
              <button
                key={p.id}
                type="button"
                onClick={() => {
                  setMode(p.mode);
                  setVisualStyle(p.visualStyle);
                  setAspectRatio(p.aspectRatio);
                  setReferenceImageUrl(p.imageUrl);
                  setPrompt(p.prompt);
                }}
                className="group text-left bg-[#09090d] border border-zinc-800/80 hover:border-indigo-500/50 rounded-lg overflow-hidden transition-colors"
              >
                <div className="aspect-video overflow-hidden bg-zinc-900">
                  <img
                    src={p.imageUrl}
                    alt={p.title}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                  />
                </div>
                <div className="p-2.5">
                  <p className="text-xs font-medium text-zinc-200 truncate">{p.title}</p>
                  <p className="text-[11px] text-zinc-500 truncate">{p.mode}</p>
                </div>
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Right Column: Full Video Settings Panel */}
      <aside className="xl:col-span-4 bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
          <h2 className="text-sm font-semibold text-zinc-100">Video Production Settings</h2>
          <span className="text-xs font-mono text-indigo-300 tabular-nums">{duration}s</span>
        </div>

        {/* Provider */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400">AI Video Provider</label>
          <select
            value={providerId}
            onChange={(e) => setProviderId(e.target.value)}
            className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 focus:outline-none focus:border-indigo-500"
          >
            {videoProviders.length === 0 ? (
              <option value="gemini-omni">Gemini Omni Flash (Veo Engine)</option>
            ) : (
              videoProviders.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name} ({p.configured ? 'Ready' : 'Key Required'})
                </option>
              ))
            )}
          </select>
        </div>

        {/* Duration Slider (Default 20s) */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label className="font-medium text-zinc-400">Duration (Default 20s)</label>
            <span className="font-mono text-zinc-200 tabular-nums">{duration} seconds</span>
          </div>
          <input
            type="range"
            min={3}
            max={20}
            value={duration}
            onChange={(e) => setDuration(Number(e.target.value))}
            className="w-full accent-indigo-500"
          />
          <p className="text-[11px] text-zinc-500">
            Clips 16–20s use a seamless 2-turn extension pass up to provider limits.
          </p>
        </div>

        {/* Aspect Ratio & Look */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Aspect Ratio</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value as AspectRatio)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              <option value="16:9">16:9 Landscape</option>
              <option value="9:16">9:16 Vertical</option>
              <option value="1:1">1:1 Square</option>
              <option value="4:3">4:3 Classic</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Look Mode</label>
            <select
              value={lookType}
              onChange={(e) => setLookType(e.target.value as LookType)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              <option value="realistic">Realistic</option>
              <option value="animated">Animated</option>
            </select>
          </div>
        </div>

        {/* Resolution, FPS, Quality */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Resolution</label>
            <select
              value={resolution}
              onChange={(e) => setResolution(e.target.value as VideoResolution)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value="720p">720p</option>
              <option value="1080p">1080p</option>
              <option value="4k">4K</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">FPS</label>
            <select
              value={fps}
              onChange={(e) => setFps(Number(e.target.value) as VideoFps)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value={24}>24 fps</option>
              <option value={30}>30 fps</option>
              <option value={60}>60 fps</option>
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Quality</label>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              {VIDEO_QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {q}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Camera Controls */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Camera Movement</label>
            <select
              value={cameraMovement}
              onChange={(e) => setCameraMovement(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              {CAMERA_MOVEMENTS.map((c) => (
                <option key={c} value={c}>
                  {c}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Camera Angle</label>
            <select
              value={cameraAngle}
              onChange={(e) => setCameraAngle(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              {CAMERA_ANGLES.map((a) => (
                <option key={a} value={a}>
                  {a}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Visual Style & Lighting */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Visual Style</label>
            <select
              value={visualStyle}
              onChange={(e) => setVisualStyle(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              {VISUAL_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Lighting</label>
            <select
              value={lighting}
              onChange={(e) => setLighting(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              {LIGHTING_PRESETS.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Motion Intensity & Color Grading */}
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Motion Intensity</label>
            <select
              value={motionIntensity}
              onChange={(e) => setMotionIntensity(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              {MOTION_INTENSITIES.map((m) => (
                <option key={m} value={m}>
                  {m}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Color Grading</label>
            <select
              value={colorGrading}
              onChange={(e) => setColorGrading(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
            >
              {COLOR_GRADINGS.map((g) => (
                <option key={g} value={g}>
                  {g}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Background Environment */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400">Background / Set Environment</label>
          <input
            type="text"
            maxLength={240}
            value={background}
            onChange={(e) => setBackground(e.target.value)}
            placeholder="e.g., Rainy neon alley, sunlit architectural loft..."
            className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200 placeholder:text-zinc-600 focus:outline-none focus:border-indigo-500"
          />
        </div>
      </aside>
    </div>
  );
};
