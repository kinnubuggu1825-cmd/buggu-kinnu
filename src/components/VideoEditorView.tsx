import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  Download,
  Film,
  Loader2,
  Music,
  Pause,
  Play,
  Scissors,
  Trash2,
  Type as TypeIcon,
  Volume2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest } from '../lib/apiClient';

interface EditorClip {
  id: string;
  sceneId: string;
  title: string;
  videoUrl: string;
  sourceDuration: number;
  trimStart: number;
  trimEnd: number;
  overlayText: string;
  subtitleText: string;
  transition: 'none' | 'fade';
}

interface EditorAudioLayer {
  id: string;
  title: string;
  trackType: 'voice' | 'music' | 'sfx';
  audioUrl: string;
  volume: number;
  startOffset: number;
}

export const VideoEditorView: React.FC = () => {
  const { activeProject, scenes, mediaAssets, saveMediaAsset, setBannerMessage } = useStudio();

  const readyScenes = useMemo(() => scenes.filter((s) => Boolean(s.videoUrl)), [scenes]);
  const savedVideos = useMemo(() => mediaAssets.filter((m) => m.type === 'video'), [mediaAssets]);
  const savedAudios = useMemo(
    () => mediaAssets.filter((m) => ['audio', 'music', 'sfx'].includes(m.type)),
    [mediaAssets]
  );

  const [clips, setClips] = useState<EditorClip[]>([]);
  const [audioLayers, setAudioLayers] = useState<EditorAudioLayer[]>([]);
  const [selectedClipId, setSelectedClipId] = useState<string>('');
  const [playingIdx, setPlayingIdx] = useState<number>(0);
  const [isPlaying, setIsPlaying] = useState<boolean>(false);
  const [exporting, setExporting] = useState<boolean>(false);
  const [exportedUrl, setExportedUrl] = useState<string>('');

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRefs = useRef<Record<string, HTMLAudioElement | null>>({});

  // Sync initial clips from ready scenes when project loads
  useEffect(() => {
    if (clips.length === 0 && readyScenes.length > 0) {
      setClips(
        readyScenes.map((s) => ({
          id: `clip_${s.id}`,
          sceneId: s.id,
          title: s.title,
          videoUrl: s.videoUrl,
          sourceDuration: s.duration || 20,
          trimStart: 0,
          trimEnd: s.duration || 20,
          overlayText: '',
          subtitleText: s.subtitleText || s.dialogueText || '',
          transition: 'fade',
        }))
      );
    }
  }, [readyScenes, clips.length]);

  const activeClip = clips[playingIdx] || clips[0] || null;
  const selectedClip = clips.find((c) => c.id === selectedClipId) || activeClip;

  const totalTimelineSec = useMemo(
    () => clips.reduce((acc, c) => acc + Math.max(1, c.trimEnd - c.trimStart), 0),
    [clips]
  );

  const handleTogglePlay = () => {
    if (!videoRef.current || clips.length === 0) return;
    if (isPlaying) {
      videoRef.current.pause();
      Object.values(audioRefs.current).forEach((el) => el?.pause());
      setIsPlaying(false);
    } else {
      videoRef.current.play().catch(() => {});
      Object.values(audioRefs.current).forEach((el) => {
        if (el) {
          el.currentTime = 0;
          el.play().catch(() => {});
        }
      });
      setIsPlaying(true);
    }
  };

  const handleSplitClip = (clip: EditorClip) => {
    const span = clip.trimEnd - clip.trimStart;
    if (span < 2) return;
    const mid = Math.round((clip.trimStart + span / 2) * 10) / 10;
    const partA: EditorClip = { ...clip, trimEnd: mid, title: `${clip.title} (Part A)` };
    const partB: EditorClip = {
      ...clip,
      id: `${clip.id}_split_${Date.now()}`,
      trimStart: mid,
      title: `${clip.title} (Part B)`,
    };
    setClips((prev) => prev.flatMap((c) => (c.id === clip.id ? [partA, partB] : [c])));
  };

  const handleMoveClip = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= clips.length) return;
    const copy = [...clips];
    const [item] = copy.splice(idx, 1);
    copy.splice(target, 0, item);
    setClips(copy);
  };

  const handleExportMp4 = async () => {
    if (clips.length === 0) {
      setBannerMessage({ type: 'error', text: 'Add at least one video clip to the timeline before exporting.' });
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
            clips: clips.map((c) => ({
              videoUrl: c.videoUrl,
              title: c.title,
              trimStart: c.trimStart,
              trimEnd: c.trimEnd,
              duration: c.trimEnd - c.trimStart,
              subtitleText: c.subtitleText,
              overlayText: c.overlayText,
              transition: c.transition,
            })),
            audioTracks: audioLayers.map((a) => ({
              audioUrl: a.audioUrl,
              volume: a.volume,
              startOffset: a.startOffset,
            })),
            aspectRatio: activeProject?.aspectRatio || '16:9',
            resolution: activeProject?.resolution || '720p',
            fps: activeProject?.fps || 24,
          }),
        }
      );

      setExportedUrl(res.url);
      await saveMediaAsset({
        projectId: activeProject?.id || '',
        type: 'video',
        title: `${activeProject?.name || 'Timeline'} (Master Export)`,
        prompt: `Edited timeline (${clips.length} clips)`,
        style: 'Master MP4',
        url: res.url,
        mimeType: 'video/mp4',
        duration: res.durationSec,
        aspectRatio: activeProject?.aspectRatio || '16:9',
        provider: 'ffmpeg-editor',
      });
      setBannerMessage({ type: 'success', text: 'Master MP4 rendered successfully.' });
    } catch (err) {
      setBannerMessage({
        type: 'error',
        text: err instanceof Error ? err.message : 'MP4 export failed.',
      });
    } finally {
      setExporting(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto space-y-5">
      {/* Top Toolbar */}
      <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-lg font-display font-bold text-white">Timeline Video Editor</h1>
          <p className="text-xs text-zinc-400">
            <span className="font-mono tabular-nums">{clips.length}</span> video clips
            <span className="mx-2" aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{audioLayers.length}</span> audio layers
            <span className="mx-2" aria-hidden="true">·</span>
            Total duration <span className="font-mono tabular-nums">{totalTimelineSec.toFixed(1)}s</span>
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2.5">
          {exportedUrl && (
            <a
              href={exportedUrl}
              download={`${activeProject?.name || 'auteur_export'}.mp4`}
              className="px-3.5 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5"
            >
              <Download className="w-3.5 h-3.5" />
              Download MP4
            </a>
          )}
          <button
            type="button"
            onClick={handleExportMp4}
            disabled={exporting || clips.length === 0}
            className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 flex items-center gap-1.5"
          >
            {exporting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Film className="w-3.5 h-3.5" />}
            {exporting ? 'Rendering MP4...' : 'Export MP4'}
          </button>
        </div>
      </div>

      {/* Preview Monitor + Clip Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-7 bg-[#111218] border border-zinc-800/80 rounded-xl overflow-hidden">
          <div className="aspect-video bg-[#07070b] relative flex items-center justify-center">
            {activeClip ? (
              <>
                <video
                  ref={videoRef}
                  key={activeClip.videoUrl}
                  src={activeClip.videoUrl}
                  onEnded={() => {
                    if (playingIdx + 1 < clips.length) {
                      setPlayingIdx(playingIdx + 1);
                    } else {
                      setIsPlaying(false);
                      setPlayingIdx(0);
                    }
                  }}
                  className="w-full h-full object-contain bg-black"
                />
                {activeClip.overlayText && (
                  <div className="pointer-events-none absolute top-6 inset-x-6 text-center">
                    <span className="inline-block bg-black/60 px-3 py-1 rounded text-sm font-semibold text-white">
                      {activeClip.overlayText}
                    </span>
                  </div>
                )}
                {activeClip.subtitleText && (
                  <div className="pointer-events-none absolute bottom-6 inset-x-6 text-center">
                    <span className="inline-block bg-black/75 px-3 py-1 rounded text-xs text-white">
                      {activeClip.subtitleText}
                    </span>
                  </div>
                )}
              </>
            ) : (
              <p className="text-xs text-zinc-500">
                Add generated video clips from your project or media library below.
              </p>
            )}
          </div>

          <div className="px-4 py-3 border-t border-zinc-800/80 flex items-center justify-between">
            <button
              type="button"
              onClick={handleTogglePlay}
              disabled={clips.length === 0}
              className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-indigo-600 hover:bg-indigo-500 text-white disabled:opacity-40 flex items-center gap-1.5"
            >
              {isPlaying ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
              {isPlaying ? 'Pause' : 'Play Sequence'}
            </button>
            <span className="text-xs font-mono text-zinc-400 tabular-nums">
              Clip {clips.length ? playingIdx + 1 : 0} / {clips.length}
            </span>
          </div>

          {/* Hidden synced audio players */}
          <div className="hidden">
            {audioLayers.map((a) => (
              <audio
                key={a.id}
                ref={(el) => {
                  audioRefs.current[a.id] = el;
                  if (el) el.volume = Math.min(1, Math.max(0, a.volume));
                }}
                src={a.audioUrl}
              />
            ))}
          </div>
        </div>

        {/* Clip Inspector & Media Adder */}
        <div className="lg:col-span-5 space-y-4">
          {selectedClip && (
            <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 space-y-3">
              <div className="flex items-center justify-between pb-2 border-b border-zinc-800/80">
                <h2 className="text-sm font-semibold text-zinc-100 truncate">
                  Clip Inspector: {selectedClip.title}
                </h2>
                <button
                  type="button"
                  onClick={() => handleSplitClip(selectedClip)}
                  className="px-2.5 py-1 rounded text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 flex items-center gap-1"
                >
                  <Scissors className="w-3 h-3" />
                  Split
                </button>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Trim Start (s)</label>
                  <input
                    type="number"
                    min={0}
                    max={Math.max(0, selectedClip.trimEnd - 1)}
                    step={0.5}
                    value={selectedClip.trimStart}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, trimStart: val } : c))
                      );
                    }}
                    className="w-full bg-[#09090d] border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[11px] text-zinc-400">Trim End (s)</label>
                  <input
                    type="number"
                    min={selectedClip.trimStart + 1}
                    max={selectedClip.sourceDuration}
                    step={0.5}
                    value={selectedClip.trimEnd}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setClips((prev) =>
                        prev.map((c) => (c.id === selectedClip.id ? { ...c, trimEnd: val } : c))
                      );
                    }}
                    className="w-full bg-[#09090d] border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-mono text-zinc-100"
                  />
                </div>
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400 flex items-center gap-1">
                  <TypeIcon className="w-3 h-3 text-indigo-400" />
                  Text Overlay
                </label>
                <input
                  type="text"
                  value={selectedClip.overlayText}
                  onChange={(e) =>
                    setClips((prev) =>
                      prev.map((c) =>
                        c.id === selectedClip.id ? { ...c, overlayText: e.target.value } : c
                      )
                    )
                  }
                  placeholder="Title card or lower-third overlay..."
                  className="w-full bg-[#09090d] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Subtitles</label>
                <input
                  type="text"
                  value={selectedClip.subtitleText}
                  onChange={(e) =>
                    setClips((prev) =>
                      prev.map((c) =>
                        c.id === selectedClip.id ? { ...c, subtitleText: e.target.value } : c
                      )
                    )
                  }
                  placeholder="Subtitle caption burned into exported MP4..."
                  className="w-full bg-[#09090d] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-100"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] text-zinc-400">Transition</label>
                <select
                  value={selectedClip.transition}
                  onChange={(e) =>
                    setClips((prev) =>
                      prev.map((c) =>
                        c.id === selectedClip.id
                          ? { ...c, transition: e.target.value as 'none' | 'fade' }
                          : c
                      )
                    )
                  }
                  className="w-full bg-[#09090d] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
                >
                  <option value="fade">Smooth Fade</option>
                  <option value="none">Hard Cut</option>
                </select>
              </div>
            </div>
          )}

          {/* Add Clips & Audio Tracks */}
          <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-300">Insert Media into Timeline</h3>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <select
                defaultValue=""
                onChange={(e) => {
                  const asset = savedVideos.find((v) => v.id === e.target.value);
                  if (!asset) return;
                  setClips((prev) => [
                    ...prev,
                    {
                      id: `clip_${asset.id}_${Date.now()}`,
                      sceneId: '',
                      title: asset.title,
                      videoUrl: asset.url,
                      sourceDuration: asset.duration || 10,
                      trimStart: 0,
                      trimEnd: asset.duration || 10,
                      overlayText: '',
                      subtitleText: '',
                      transition: 'fade',
                    },
                  ]);
                  e.target.value = '';
                }}
                className="bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
              >
                <option value="">+ Add Video Track Clip</option>
                {savedVideos.map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.title} ({v.duration}s)
                  </option>
                ))}
              </select>

              <select
                defaultValue=""
                onChange={(e) => {
                  const asset = savedAudios.find((a) => a.id === e.target.value);
                  if (!asset) return;
                  setAudioLayers((prev) => [
                    ...prev,
                    {
                      id: `aud_${asset.id}_${Date.now()}`,
                      title: asset.title,
                      trackType: asset.type === 'music' ? 'music' : asset.type === 'sfx' ? 'sfx' : 'voice',
                      audioUrl: asset.url,
                      volume: asset.type === 'music' ? 0.45 : 1.0,
                      startOffset: 0,
                    },
                  ]);
                  e.target.value = '';
                }}
                className="bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
              >
                <option value="">+ Add Audio / BGM / SFX</option>
                {savedAudios.map((a) => (
                  <option key={a.id} value={a.id}>
                    [{a.type.toUpperCase()}] {a.title}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>
      </div>

      {/* Multi-Track Timeline */}
      <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 space-y-4">
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="font-medium text-zinc-200">V1 · Primary Video Track</span>
            <span className="font-mono tabular-nums">{totalTimelineSec.toFixed(1)}s</span>
          </div>
          {clips.length === 0 ? (
            <div className="h-20 rounded-lg border border-dashed border-zinc-800 flex items-center justify-center text-xs text-zinc-500">
              No video clips on timeline yet.
            </div>
          ) : (
            <div className="flex gap-2 overflow-x-auto pb-2">
              {clips.map((clip, idx) => {
                const dur = Math.max(1, clip.trimEnd - clip.trimStart);
                const selected = selectedClip?.id === clip.id;
                return (
                  <div
                    key={clip.id}
                    onClick={() => {
                      setSelectedClipId(clip.id);
                      setPlayingIdx(idx);
                    }}
                    style={{ minWidth: `${Math.max(160, dur * 14)}px` }}
                    className={`cursor-pointer rounded-lg border p-2.5 space-y-1.5 shrink-0 transition-colors ${
                      selected
                        ? 'bg-indigo-950/40 border-indigo-500'
                        : 'bg-[#09090d] border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-medium text-zinc-100 truncate">{clip.title}</span>
                      <span className="font-mono text-[11px] text-indigo-300 tabular-nums">
                        {dur.toFixed(1)}s
                      </span>
                    </div>
                    <div className="flex items-center justify-between pt-1">
                      <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          onClick={() => handleMoveClip(idx, -1)}
                          disabled={idx === 0}
                          className="p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                        >
                          <ArrowLeft className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleMoveClip(idx, 1)}
                          disabled={idx === clips.length - 1}
                          className="p-1 text-zinc-400 hover:text-white disabled:opacity-30"
                        >
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setClips((prev) => prev.filter((c) => c.id !== clip.id));
                        }}
                        className="p-1 text-zinc-500 hover:text-rose-400"
                      >
                        <Trash2 className="w-3 h-3" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Audio, Music & SFX Tracks */}
        <div className="space-y-2 pt-2 border-t border-zinc-800/80">
          <div className="flex items-center justify-between text-xs text-zinc-400">
            <span className="font-medium text-zinc-200 flex items-center gap-1.5">
              <Music className="w-3.5 h-3.5 text-indigo-400" />
              A1–A3 · Voiceover, Background Music &amp; Sound Effects
            </span>
          </div>
          {audioLayers.length === 0 ? (
            <p className="text-xs text-zinc-500">
              No audio layers attached. Use the selector above to add voiceover, music, or SFX tracks.
            </p>
          ) : (
            <div className="space-y-2">
              {audioLayers.map((layer) => (
                <div
                  key={layer.id}
                  className="bg-[#09090d] border border-zinc-800 rounded-lg p-3 flex flex-wrap items-center justify-between gap-4"
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <span className="text-[11px] font-mono text-indigo-300 uppercase">
                      {layer.trackType}
                    </span>
                    <span className="text-xs font-medium text-zinc-200 truncate">{layer.title}</span>
                  </div>
                  <div className="flex flex-wrap items-center gap-4">
                    <label className="flex items-center gap-2 text-xs text-zinc-400">
                      <Volume2 className="w-3.5 h-3.5" />
                      <input
                        type="range"
                        min={0}
                        max={1.5}
                        step={0.05}
                        value={layer.volume}
                        onChange={(e) => {
                          const v = Number(e.target.value);
                          setAudioLayers((prev) =>
                            prev.map((a) => (a.id === layer.id ? { ...a, volume: v } : a))
                          );
                        }}
                        className="w-24 accent-indigo-500"
                      />
                      <span className="font-mono w-9 tabular-nums">{Math.round(layer.volume * 100)}%</span>
                    </label>
                    <label className="flex items-center gap-1.5 text-xs text-zinc-400">
                      Offset (s)
                      <input
                        type="number"
                        min={0}
                        max={300}
                        step={0.5}
                        value={layer.startOffset}
                        onChange={(e) => {
                          const off = Number(e.target.value);
                          setAudioLayers((prev) =>
                            prev.map((a) => (a.id === layer.id ? { ...a, startOffset: off } : a))
                          );
                        }}
                        className="w-16 bg-[#14151f] border border-zinc-800 rounded px-2 py-1 text-xs font-mono text-zinc-100"
                      />
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setAudioLayers((prev) => prev.filter((a) => a.id !== layer.id))
                      }
                      className="text-zinc-500 hover:text-rose-400"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
