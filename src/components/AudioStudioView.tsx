import React, { useState } from 'react';
import {
  AlertTriangle,
  Captions,
  CheckCircle2,
  Download,
  Loader2,
  Mic2,
  Music,
  ShieldCheck,
  Upload,
  Volume2,
  Waves,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest, fileToBase64 } from '../lib/apiClient';
import { VOICE_LANGUAGES, VOICE_PRESETS, VOICE_STYLES } from '../types/studio';

export const AudioStudioView: React.FC = () => {
  const {
    activeProject,
    scenes,
    updateScene,
    characters,
    mediaAssets,
    adminConfig,
    saveMediaAsset,
    logGenerationJob,
    updateGenerationJob,
    deductCredits,
    requestConfirmation,
    setBannerMessage,
  } = useStudio();

  const [subTab, setSubTab] = useState<'voice' | 'dialogue' | 'music' | 'sfx' | 'lipsync'>('voice');
  const [language, setLanguage] = useState<string>('Hindi');
  const [voicePreset, setVoicePreset] = useState<string>('Charon');
  const [voiceStyle, setVoiceStyle] = useState<string>('Deep Male Narrator');
  const [scriptText, setScriptText] = useState<string>('');
  const [selectedCharacterId, setSelectedCharacterId] = useState<string>('');

  // Dual-speaker dialogue
  const [speaker1CharId, setSpeaker1CharId] = useState<string>('');
  const [speaker1Line, setSpeaker1Line] = useState<string>('');
  const [speaker2CharId, setSpeaker2CharId] = useState<string>('');
  const [speaker2Line, setSpeaker2Line] = useState<string>('');

  // Music / SFX
  const [musicPrompt, setMusicPrompt] = useState<string>('');
  const [sfxDuration, setSfxDuration] = useState<number>(6);

  // Voice consent & audio upload + sync
  const [consentChecked, setConsentChecked] = useState<boolean>(false);
  const [uploadingAudio, setUploadingAudio] = useState<boolean>(false);

  // Lip sync
  const [lipSyncSceneId, setLipSyncSceneId] = useState<string>('');
  const [lipSyncDialogue, setLipSyncDialogue] = useState<string>('');
  const [lipSyncCharName, setLipSyncCharName] = useState<string>('');

  // Results & Subtitles
  const [isBusy, setIsBusy] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [latestAudioUrl, setLatestAudioUrl] = useState('');
  const [latestDuration, setLatestDuration] = useState(0);
  const [transcript, setTranscript] = useState('');
  const [targetSceneId, setTargetSceneId] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const audioAssets = mediaAssets.filter((m) =>
    ['audio', 'music', 'sfx'].includes(m.type)
  );
  const readyScenes = scenes.filter((s) => Boolean(s.videoUrl));

  const applyCharacterVoice = (charId: string) => {
    setSelectedCharacterId(charId);
    const ch = characters.find((c) => c.id === charId);
    if (ch) {
      if (ch.voicePreset) setVoicePreset(ch.voicePreset);
      if (ch.voiceLanguage) setLanguage(ch.voiceLanguage);
      if (ch.voiceStyle) setVoiceStyle(ch.voiceStyle);
    }
  };

  const runTts = async (multiSpeaker: boolean) => {
    setIsBusy(true);
    setErrorMsg('');
    const cost = adminConfig.audioCostPerGen || 3;
    const jobId = await logGenerationJob({
      projectId: activeProject?.id || '',
      type: 'audio',
      provider: 'gemini-tts',
      model: multiSpeaker ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts',
      prompt: multiSpeaker ? `${speaker1Line} / ${speaker2Line}` : scriptText.trim(),
      status: 'processing',
      creditCost: cost,
      errorMessage: '',
      outputUrl: '',
    });

    try {
      const c1 = characters.find((c) => c.id === speaker1CharId);
      const c2 = characters.find((c) => c.id === speaker2CharId);

      const res = await apiRequest<{
        audioUrl: string;
        mimeType: string;
        duration: number;
        model: string;
      }>('/api/ai/tts', {
        method: 'POST',
        body: JSON.stringify(
          multiSpeaker
            ? {
                text: `${speaker1Line} ${speaker2Line}`,
                language,
                multiSpeaker: true,
                speakers: [
                  {
                    name: c1?.name || 'Speaker A',
                    line: speaker1Line,
                    voicePreset: c1?.voicePreset || 'Puck',
                    style: c1?.voiceStyle || 'Character Dialogue',
                  },
                  {
                    name: c2?.name || 'Speaker B',
                    line: speaker2Line,
                    voicePreset: c2?.voicePreset || 'Kore',
                    style: c2?.voiceStyle || 'Character Dialogue',
                  },
                ],
              }
            : {
                text: scriptText.trim(),
                language,
                voicePreset,
                voiceStyle,
                multiSpeaker: false,
              }
        ),
      });

      setLatestAudioUrl(res.audioUrl);
      setLatestDuration(res.duration);
      await deductCredits(cost);

      await saveMediaAsset({
        projectId: activeProject?.id || '',
        type: 'audio',
        title: multiSpeaker
          ? `Dialogue: ${c1?.name || 'A'} & ${c2?.name || 'B'}`
          : `${language} ${voiceStyle}: ${scriptText.trim().slice(0, 36)}`,
        prompt: multiSpeaker ? `${speaker1Line} | ${speaker2Line}` : scriptText.trim(),
        style: `${language} · ${voiceStyle}`,
        url: res.audioUrl,
        mimeType: res.mimeType,
        duration: res.duration,
        aspectRatio: 'audio',
        provider: res.model,
      });

      if (jobId) {
        await updateGenerationJob(jobId, { status: 'completed', outputUrl: res.audioUrl });
      }
      setBannerMessage({ type: 'success', text: 'Voiceover generated and saved to library.' });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Voice generation failed.';
      setErrorMsg(msg);
      if (jobId) await updateGenerationJob(jobId, { status: 'failed', errorMessage: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const runMusicOrSfx = async (mode: 'music' | 'sfx') => {
    setIsBusy(true);
    setErrorMsg('');
    const cost = adminConfig.musicCostPerGen || 8;
    const jobId = await logGenerationJob({
      projectId: activeProject?.id || '',
      type: 'music',
      provider: 'gemini-lyria',
      model: 'lyria-3-clip-preview',
      prompt: musicPrompt.trim(),
      status: 'processing',
      creditCost: cost,
      errorMessage: '',
      outputUrl: '',
    });

    try {
      const res = await apiRequest<{
        audioUrl: string;
        mimeType: string;
        duration: number;
        lyrics?: string;
        model: string;
      }>('/api/ai/music', {
        method: 'POST',
        body: JSON.stringify({
          prompt: musicPrompt.trim(),
          mode,
          sfxDuration,
        }),
      });

      setLatestAudioUrl(res.audioUrl);
      setLatestDuration(res.duration);
      await deductCredits(cost);

      await saveMediaAsset({
        projectId: activeProject?.id || '',
        type: mode,
        title: `${mode === 'sfx' ? 'SFX' : 'Score'}: ${musicPrompt.trim().slice(0, 40)}`,
        prompt: musicPrompt.trim(),
        style: mode === 'sfx' ? 'Sound Effect' : 'Background Music',
        url: res.audioUrl,
        mimeType: res.mimeType,
        duration: res.duration,
        aspectRatio: 'audio',
        provider: res.model,
      });

      if (jobId) {
        await updateGenerationJob(jobId, { status: 'completed', outputUrl: res.audioUrl });
      }
      setBannerMessage({
        type: 'success',
        text: `${mode === 'sfx' ? 'Sound effect' : 'Background music'} generated.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Audio generation failed.';
      setErrorMsg(msg);
      if (jobId) await updateGenerationJob(jobId, { status: 'failed', errorMessage: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const runLipSync = async () => {
    const scene = readyScenes.find((s) => s.id === lipSyncSceneId);
    if (!scene || !activeProject) return;
    setIsBusy(true);
    setErrorMsg('');
    const cost = adminConfig.videoCostPerGen || 25;

    const jobId = await logGenerationJob({
      projectId: activeProject.id,
      type: 'lipsync',
      provider: 'gemini-omni',
      model: 'gemini-omni-1.2-flash',
      prompt: lipSyncDialogue,
      status: 'processing',
      creditCost: cost,
      errorMessage: '',
      outputUrl: '',
    });

    try {
      const res = await apiRequest<{ videoUrl: string; model: string }>('/api/ai/lipsync', {
        method: 'POST',
        body: JSON.stringify({
          videoUrl: scene.videoUrl,
          dialogueText: lipSyncDialogue,
          characterName: lipSyncCharName,
        }),
      });
      await updateScene(activeProject.id, scene.id, {
        videoUrl: res.videoUrl,
        dialogueText: lipSyncDialogue,
      });
      await deductCredits(cost);
      if (jobId) await updateGenerationJob(jobId, { status: 'completed', outputUrl: res.videoUrl });
      setBannerMessage({ type: 'success', text: `Lip-synced scene "${scene.title}" updated.` });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Lip sync failed.';
      setErrorMsg(msg);
      if (jobId) await updateGenerationJob(jobId, { status: 'failed', errorMessage: msg });
    } finally {
      setIsBusy(false);
    }
  };

  const handleUploadAudio = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!consentChecked) {
      setErrorMsg('Confirm voice/audio rights consent before uploading custom voice or audio files.');
      return;
    }
    setUploadingAudio(true);
    setErrorMsg('');
    try {
      const { base64Data, mimeType } = await fileToBase64(file);
      const res = await apiRequest<{ url: string; mimeType: string }>('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({ base64Data, mimeType, prefix: 'aud' }),
      });

      // Measure real audio duration using browser Audio element
      const measuredDuration = await new Promise<number>((resolve) => {
        const audio = new Audio(res.url);
        audio.onloadedmetadata = () => resolve(Math.max(1, Math.round(audio.duration)));
        audio.onerror = () => resolve(10);
      });

      setLatestAudioUrl(res.url);
      setLatestDuration(measuredDuration);

      await saveMediaAsset({
        projectId: activeProject?.id || '',
        type: 'audio',
        title: `Uploaded: ${file.name}`,
        prompt: 'User uploaded audio',
        style: 'Custom Upload',
        url: res.url,
        mimeType: res.mimeType,
        duration: measuredDuration,
        aspectRatio: 'audio',
        provider: 'user-upload',
      });
      setBannerMessage({
        type: 'success',
        text: `Audio uploaded (${measuredDuration}s). You can now sync a scene to this duration or auto-generate subtitles.`,
      });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Audio upload failed.');
    } finally {
      setUploadingAudio(false);
    }
  };

  const handleAutoSubtitles = async (audioUrl: string) => {
    if (!audioUrl) return;
    setTranscribing(true);
    setErrorMsg('');
    try {
      const res = await apiRequest<{ transcript: string }>('/api/ai/transcribe', {
        method: 'POST',
        body: JSON.stringify({ audioUrl }),
      });
      setTranscript(res.transcript);
      if (activeProject && targetSceneId) {
        await updateScene(activeProject.id, targetSceneId, {
          audioUrl,
          subtitleText: res.transcript.slice(0, 1500),
        });
      }
      setBannerMessage({ type: 'success', text: 'Automatic subtitles generated from audio.' });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Subtitle transcription failed.');
    } finally {
      setTranscribing(false);
    }
  };

  const handleSyncToScene = async () => {
    if (!activeProject || !targetSceneId || !latestAudioUrl) return;
    const syncedDur = Math.max(1, Math.min(20, Math.round(latestDuration || 20)));
    await updateScene(activeProject.id, targetSceneId, {
      audioUrl: latestAudioUrl,
      duration: syncedDur,
      subtitleText: transcript || undefined,
    });
    setBannerMessage({
      type: 'success',
      text: `Scene synchronized with audio (${syncedDur}s) and subtitles.`,
    });
  };

  return (
    <div className="max-w-[1440px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Left 7 cols: Audio Generation Workspace */}
      <div className="xl:col-span-7 space-y-5">
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
            <h1 className="text-lg font-display font-bold text-white">Audio &amp; Voice Studio</h1>
            <div className="flex flex-wrap gap-1 p-1 bg-[#09090d] rounded-lg border border-zinc-800">
              {(
                [
                  ['voice', 'Voiceover'],
                  ['dialogue', 'Character Dialogue'],
                  ['music', 'Background Music'],
                  ['sfx', 'Sound Effects'],
                  ['lipsync', 'Lip Sync'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSubTab(id)}
                  className={`px-2.5 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                    subTab === id
                      ? 'bg-indigo-600 text-white'
                      : 'text-zinc-400 hover:text-zinc-100'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {/* Single Speaker Voiceover */}
          {subTab === 'voice' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Language</label>
                  <select
                    value={language}
                    onChange={(e) => setLanguage(e.target.value)}
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
                  >
                    {VOICE_LANGUAGES.map((l) => (
                      <option key={l} value={l}>
                        {l}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Narrator / Voice</label>
                  <select
                    value={voicePreset}
                    onChange={(e) => setVoicePreset(e.target.value)}
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
                  >
                    {VOICE_PRESETS.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Vocal Style</label>
                  <select
                    value={voiceStyle}
                    onChange={(e) => setVoiceStyle(e.target.value)}
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
                  >
                    {VOICE_STYLES.map((s) => (
                      <option key={s} value={s}>
                        {s}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {characters.length > 0 && (
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Load Character Voice Profile (Optional)</label>
                  <select
                    value={selectedCharacterId}
                    onChange={(e) => applyCharacterVoice(e.target.value)}
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
                  >
                    <option value="">Custom Narrator</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.voicePreset} · {c.voiceLanguage})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Voiceover Script (Hindi, English, or any selected language)</label>
                <textarea
                  rows={4}
                  value={scriptText}
                  onChange={(e) => setScriptText(e.target.value)}
                  placeholder="Enter narration or dialogue script..."
                  className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3 text-sm text-zinc-100"
                />
              </div>

              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (!scriptText.trim()) {
                    setErrorMsg('Enter a voiceover script first.');
                    return;
                  }
                  requestConfirmation({
                    title: 'Generate Neural Voiceover',
                    description: `Synthesize ${language} speech using ${voiceStyle} (${voicePreset}).`,
                    providerName: 'Gemini Neural Voice',
                    modelName: 'gemini-3.8-flash-lite-tts',
                    creditCost: adminConfig.audioCostPerGen || 3,
                    requiresPaidKey: false,
                    onConfirm: () => runTts(false),
                  });
                }}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-2"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Mic2 className="w-4 h-4" />}
                Generate Voiceover ({adminConfig.audioCostPerGen || 3} credits)
              </button>
            </div>
          )}

          {/* Dual-Speaker Character Dialogue */}
          {subTab === 'dialogue' && (
            <div className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div className="bg-[#09090d] border border-zinc-800 rounded-lg p-3 space-y-2">
                  <label className="text-xs font-medium text-zinc-300">Character 1</label>
                  <select
                    value={speaker1CharId}
                    onChange={(e) => setSpeaker1CharId(e.target.value)}
                    className="w-full bg-[#14151f] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="">Speaker A (Puck)</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.voicePreset})
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    value={speaker1Line}
                    onChange={(e) => setSpeaker1Line(e.target.value)}
                    placeholder="First character line..."
                    className="w-full bg-[#14151f] border border-zinc-800 rounded p-2 text-xs text-zinc-100"
                  />
                </div>
                <div className="bg-[#09090d] border border-zinc-800 rounded-lg p-3 space-y-2">
                  <label className="text-xs font-medium text-zinc-300">Character 2</label>
                  <select
                    value={speaker2CharId}
                    onChange={(e) => setSpeaker2CharId(e.target.value)}
                    className="w-full bg-[#14151f] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
                  >
                    <option value="">Speaker B (Kore)</option>
                    {characters.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name} ({c.voicePreset})
                      </option>
                    ))}
                  </select>
                  <textarea
                    rows={3}
                    value={speaker2Line}
                    onChange={(e) => setSpeaker2Line(e.target.value)}
                    placeholder="Second character reply..."
                    className="w-full bg-[#14151f] border border-zinc-800 rounded p-2 text-xs text-zinc-100"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (!speaker1Line.trim() || !speaker2Line.trim()) {
                    setErrorMsg('Provide dialogue lines for both characters.');
                    return;
                  }
                  requestConfirmation({
                    title: 'Generate Dual-Speaker Character Dialogue',
                    description: 'Synthesize multi-character dialogue with distinct voices.',
                    providerName: 'Gemini Neural Voice',
                    modelName: 'gemini-3.8-flash-tts',
                    creditCost: adminConfig.audioCostPerGen || 3,
                    requiresPaidKey: false,
                    onConfirm: () => runTts(true),
                  });
                }}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-2"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Volume2 className="w-4 h-4" />}
                Generate Dual Dialogue ({adminConfig.audioCostPerGen || 3} credits)
              </button>
            </div>
          )}

          {/* Background Music & Sound Effects */}
          {(subTab === 'music' || subTab === 'sfx') && (
            <div className="space-y-4">
              {subTab === 'sfx' && (
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">
                    SFX Duration: <span className="font-mono text-zinc-200 tabular-nums">{sfxDuration}s</span>
                  </label>
                  <input
                    type="range"
                    min={2}
                    max={20}
                    value={sfxDuration}
                    onChange={(e) => setSfxDuration(Number(e.target.value))}
                    className="w-full accent-indigo-500"
                  />
                </div>
              )}
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">
                  {subTab === 'music' ? 'Background Score Prompt (30s)' : 'Sound Effect Prompt'}
                </label>
                <textarea
                  rows={3}
                  value={musicPrompt}
                  onChange={(e) => setMusicPrompt(e.target.value)}
                  placeholder={
                    subTab === 'music'
                      ? 'e.g., Emotional orchestral strings with warm cello and subtle atmospheric synth pulse, 90 BPM'
                      : 'e.g., Heavy thunderstorm rain on cobblestones with distant metallic clock chimes'
                  }
                  className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3 text-xs text-zinc-100"
                />
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (!musicPrompt.trim()) {
                    setErrorMsg('Describe the music or sound effect first.');
                    return;
                  }
                  requestConfirmation({
                    title: subTab === 'music' ? 'Generate Background Music' : 'Generate Sound Effect',
                    description: 'Generate custom audio track using Lyria.',
                    providerName: 'Lyria Score & SFX Engine',
                    modelName: 'lyria-3-clip-preview',
                    creditCost: adminConfig.musicCostPerGen || 8,
                    requiresPaidKey: true,
                    onConfirm: () => runMusicOrSfx(subTab),
                  });
                }}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-2"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Music className="w-4 h-4" />}
                Generate {subTab === 'music' ? 'Background Music' : 'Sound Effect'} ({adminConfig.musicCostPerGen || 8} credits)
              </button>
            </div>
          )}

          {/* Lip Sync */}
          {subTab === 'lipsync' && (
            <div className="space-y-4">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Target Generated Scene</label>
                <select
                  value={lipSyncSceneId}
                  onChange={(e) => setLipSyncSceneId(e.target.value)}
                  className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-200"
                >
                  <option value="">Select a rendered video scene...</option>
                  {readyScenes.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.title} ({s.duration}s)
                    </option>
                  ))}
                </select>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Speaking Character Name</label>
                  <input
                    type="text"
                    value={lipSyncCharName}
                    onChange={(e) => setLipSyncCharName(e.target.value)}
                    placeholder="e.g., Mira"
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-xs text-zinc-400">Spoken Dialogue Line</label>
                  <input
                    type="text"
                    value={lipSyncDialogue}
                    onChange={(e) => setLipSyncDialogue(e.target.value)}
                    placeholder="Exact spoken words for lip synchronization..."
                    className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
                  />
                </div>
              </div>
              <button
                type="button"
                disabled={isBusy}
                onClick={() => {
                  if (!lipSyncSceneId || !lipSyncDialogue.trim()) {
                    setErrorMsg('Select a rendered scene and enter dialogue to lip-sync.');
                    return;
                  }
                  requestConfirmation({
                    title: 'Confirm Video Lip-Sync Pass',
                    description: 'Synchronize character lip motion in the selected scene to match the dialogue.',
                    providerName: 'Gemini Omni Flash',
                    modelName: 'gemini-omni-1.2-flash',
                    creditCost: adminConfig.videoCostPerGen || 25,
                    requiresPaidKey: true,
                    onConfirm: runLipSync,
                  });
                }}
                className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-2"
              >
                {isBusy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Waves className="w-4 h-4" />}
                Run Lip-Sync Pass ({adminConfig.videoCostPerGen || 25} credits)
              </button>
            </div>
          )}

          {errorMsg && (
            <div className="bg-rose-950/35 border border-rose-500/30 rounded-lg p-3 flex items-start gap-2 text-xs text-rose-200">
              <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Custom Audio Upload & Consent Gate */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Upload Audio &amp; Consent-Verified Voice Reference</h2>
            <ShieldCheck className="w-4 h-4 text-indigo-400" />
          </div>
          <label className="flex items-start gap-2.5 text-xs text-zinc-300 cursor-pointer">
            <input
              type="checkbox"
              checked={consentChecked}
              onChange={(e) => setConsentChecked(e.target.checked)}
              className="mt-0.5 accent-indigo-500"
            />
            <span>
              I confirm that I own the rights or have explicit written consent from the speaker for any uploaded audio or voice sample.
            </span>
          </label>
          <div className="flex items-center gap-3">
            <label
              className={`px-4 py-2 rounded-lg text-xs font-medium flex items-center gap-2 ${
                consentChecked
                  ? 'bg-zinc-800 hover:bg-zinc-700 text-zinc-100 cursor-pointer'
                  : 'bg-zinc-900 text-zinc-500 cursor-not-allowed'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              {uploadingAudio ? 'Uploading...' : 'Upload MP3 / WAV / OGG'}
              <input
                type="file"
                accept="audio/mp3,audio/mpeg,audio/wav,audio/ogg,audio/webm"
                disabled={!consentChecked || uploadingAudio}
                onChange={handleUploadAudio}
                className="hidden"
              />
            </label>
            <span className="text-xs text-zinc-500">
              Automatically measures audio duration for scene synchronization.
            </span>
          </div>
        </div>
      </div>

      {/* Right 5 cols: Active Audio Preview, Auto-Subtitles, Scene Sync & Saved Tracks */}
      <div className="xl:col-span-5 space-y-5">
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Audio Monitor &amp; Scene Sync</h2>
            {latestDuration > 0 && (
              <span className="font-mono text-xs text-indigo-300 tabular-nums">{latestDuration}s</span>
            )}
          </div>

          {latestAudioUrl ? (
            <div className="space-y-3">
              <audio key={latestAudioUrl} src={latestAudioUrl} controls className="w-full" />

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => handleAutoSubtitles(latestAudioUrl)}
                  disabled={transcribing}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 flex items-center gap-1.5"
                >
                  {transcribing ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Captions className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  Generate Automatic Subtitles
                </button>
                <a
                  href={latestAudioUrl}
                  download={`auteur_audio_${Date.now()}.wav`}
                  className="px-3 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-100 flex items-center gap-1.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </a>
              </div>

              {transcript && (
                <div className="bg-[#09090d] border border-zinc-800 rounded-lg p-3 space-y-1">
                  <span className="text-[11px] font-medium text-zinc-400">Transcribed Subtitles</span>
                  <p className="text-xs text-zinc-200 leading-relaxed">{transcript}</p>
                </div>
              )}

              {scenes.length > 0 && (
                <div className="pt-2 border-t border-zinc-800/80 space-y-2">
                  <label className="text-xs text-zinc-400">Synchronize to Project Scene</label>
                  <div className="flex gap-2">
                    <select
                      value={targetSceneId}
                      onChange={(e) => setTargetSceneId(e.target.value)}
                      className="flex-1 bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs text-zinc-200"
                    >
                      <option value="">Select scene...</option>
                      {scenes.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.duration}s)
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      disabled={!targetSceneId}
                      onClick={handleSyncToScene}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 flex items-center gap-1"
                    >
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Sync
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <p className="text-xs text-zinc-500 py-8 text-center">
              Generate or upload an audio track to preview, transcribe subtitles, or sync to a scene.
            </p>
          )}
        </div>

        {/* Saved Audio Assets */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-3">
          <h2 className="text-sm font-semibold text-zinc-100">Saved Audio &amp; Music Library</h2>
          {audioAssets.length === 0 ? (
            <p className="text-xs text-zinc-500">No audio tracks saved yet.</p>
          ) : (
            <div className="space-y-2.5 max-h-96 overflow-y-auto pr-1">
              {audioAssets.map((a) => (
                <div
                  key={a.id}
                  className="bg-[#09090d] border border-zinc-800/80 rounded-lg p-3 space-y-2"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-medium text-zinc-200 truncate">{a.title}</span>
                    <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                      {a.type} · {a.duration}s
                    </span>
                  </div>
                  <audio src={a.url} controls className="w-full h-8" />
                  <button
                    type="button"
                    onClick={() => {
                      setLatestAudioUrl(a.url);
                      setLatestDuration(a.duration);
                    }}
                    className="text-[11px] text-indigo-400 hover:text-indigo-300"
                  >
                    Load into Audio Monitor &amp; Subtitle Sync
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
