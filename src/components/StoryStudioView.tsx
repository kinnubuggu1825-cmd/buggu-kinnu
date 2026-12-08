import React, { useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Check,
  Loader2,
  Music,
  Sparkles,
  UserCheck,
  Volume2,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest } from '../lib/apiClient';
import { StoryPackage, VISUAL_STYLES, VOICE_LANGUAGES } from '../types/studio';

export const StoryStudioView: React.FC = () => {
  const {
    activeProject,
    createProject,
    createCharacter,
    createScene,
    adminConfig,
    logGenerationJob,
    updateGenerationJob,
    deductCredits,
    requestConfirmation,
    setBannerMessage,
    setActiveTab,
  } = useStudio();

  const [idea, setIdea] = useState('');
  const [genre, setGenre] = useState('Cinematic Thriller');
  const [sceneCount, setSceneCount] = useState(4);
  const [defaultDuration, setDefaultDuration] = useState(20);
  const [language, setLanguage] = useState('English');
  const [lookType, setLookType] = useState<'realistic' | 'animated'>('realistic');

  const [isGenerating, setIsGenerating] = useState(false);
  const [savingToProject, setSavingToProject] = useState(false);
  const [storyPkg, setStoryPkg] = useState<StoryPackage | null>(null);
  const [errorMsg, setErrorMsg] = useState('');

  const runStoryGeneration = async () => {
    setIsGenerating(true);
    setErrorMsg('');
    const cost = adminConfig.storyCostPerGen || 2;

    const jobId = await logGenerationJob({
      projectId: activeProject?.id || '',
      type: 'story',
      provider: 'gemini-story',
      model: 'gemini-4-hydrogen',
      prompt: idea.trim(),
      status: 'processing',
      creditCost: cost,
      errorMessage: '',
      outputUrl: '',
    });

    try {
      const res = await apiRequest<{ story: StoryPackage; model: string }>('/api/ai/story', {
        method: 'POST',
        body: JSON.stringify({
          idea,
          genre,
          sceneCount,
          defaultDuration,
          language,
          lookType,
        }),
      });
      setStoryPkg(res.story);
      await deductCredits(cost);
      if (jobId) {
        await updateGenerationJob(jobId, { status: 'completed' });
      }
      setBannerMessage({
        type: 'success',
        text: 'Story package generated. Review & edit any fields before importing into your project.',
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Story generation failed.';
      setErrorMsg(msg);
      if (jobId) {
        await updateGenerationJob(jobId, { status: 'failed', errorMessage: msg });
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRequestGenerate = () => {
    if (!idea.trim()) {
      setErrorMsg('Enter a story concept or premise first.');
      return;
    }
    requestConfirmation({
      title: 'Generate AI Story & Production Script',
      description: 'Generate complete story, scene breakdown, image/video prompts, character sheets, dialogue, and audio cues.',
      providerName: 'Gemini Story Director',
      modelName: 'gemini-4-hydrogen',
      creditCost: adminConfig.storyCostPerGen || 2,
      requiresPaidKey: false,
      details: [`${sceneCount} scenes · ${defaultDuration}s default · ${language}`],
      onConfirm: runStoryGeneration,
    });
  };

  const handleImportToProject = async () => {
    if (!storyPkg) return;
    setSavingToProject(true);
    try {
      let projectId = activeProject?.id;
      if (!projectId) {
        const created = await createProject({
          name: storyPkg.title || 'AI Story Project',
          description: storyPkg.logline || '',
          defaultDuration,
          visualStyle: genre,
        });
        projectId = created?.id;
      }
      if (!projectId) return;

      const createdCharIds: string[] = [];
      for (const ch of storyPkg.characters || []) {
        const savedChar = await createCharacter({
          name: ch.name,
          description: ch.description,
          faceDetails: ch.faceDetails,
          hairstyle: ch.hairstyle,
          clothes: ch.clothes,
          bodyShape: ch.bodyShape,
          voiceLanguage: language,
          voiceStyle: ch.voiceStyle || 'Character Dialogue',
        });
        if (savedChar) createdCharIds.push(savedChar.id);
      }

      for (let i = 0; i < (storyPkg.scenes || []).length; i++) {
        const sc = storyPkg.scenes[i];
        await createScene(projectId, {
          orderIndex: i,
          title: sc.title || `Scene ${i + 1}`,
          mode: sc.mode || 'Cinematic Video',
          prompt: sc.videoPrompt || sc.imagePrompt || '',
          duration: Math.max(3, Math.min(20, Number(sc.duration) || defaultDuration)),
          cameraMovement: sc.cameraMovement || 'Smooth Tracking',
          cameraAngle: sc.cameraAngle || 'Eye Level',
          lighting: sc.lighting || 'Cinematic Volumetric',
          visualStyle: sc.visualStyle || 'Cinematic',
          lookType,
          characterIds: createdCharIds.slice(0, 6),
          dialogueText: sc.dialogueText || sc.narratorVoiceover || '',
          subtitleText: sc.narratorVoiceover || sc.dialogueText || '',
          status: 'draft',
        });
      }

      setBannerMessage({
        type: 'success',
        text: `Imported ${storyPkg.characters?.length || 0} characters and ${storyPkg.scenes?.length || 0} editable scenes into your project.`,
      });
      setActiveTab('scenes');
    } finally {
      setSavingToProject(false);
    }
  };

  return (
    <div className="max-w-[1440px] mx-auto space-y-6">
      {/* Idea Input Card */}
      <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-zinc-800/80">
          <div>
            <h1 className="text-lg font-display font-bold text-white">AI Story &amp; Script Director</h1>
            <p className="text-xs text-zinc-400">
              Turn an idea into an editable story, character sheets, scene prompts, voiceovers, and BGM/SFX cues.
            </p>
          </div>
          <span className="font-mono text-xs text-indigo-300 tabular-nums">
            {adminConfig.storyCostPerGen || 2} credits
          </span>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-7 space-y-1.5">
            <label className="text-xs font-medium text-zinc-400">Story Concept / Premise</label>
            <textarea
              rows={4}
              value={idea}
              onChange={(e) => setIdea(e.target.value)}
              placeholder="e.g., A retired watchmaker in Mumbai discovers a mechanical timepiece that rewinds rain by 20 seconds..."
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3 text-sm text-zinc-100"
            />
          </div>
          <div className="lg:col-span-5 grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Genre / Style</label>
              <select
                value={genre}
                onChange={(e) => setGenre(e.target.value)}
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
              >
                {VISUAL_STYLES.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
                <option value="Horror Thriller">Horror Thriller</option>
                <option value="Motivational">Motivational</option>
                <option value="Comedy">Comedy</option>
                <option value="Product Commercial">Product Commercial</option>
              </select>
            </div>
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
              <label className="text-xs text-zinc-400">Scenes</label>
              <select
                value={sceneCount}
                onChange={(e) => setSceneCount(Number(e.target.value))}
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2.5 py-2 text-xs text-zinc-200"
              >
                {[2, 3, 4, 5, 6, 8].map((n) => (
                  <option key={n} value={n}>
                    {n} scenes
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Look &amp; Duration</label>
              <div className="flex gap-1.5">
                <select
                  value={lookType}
                  onChange={(e) => setLookType(e.target.value as 'realistic' | 'animated')}
                  className="flex-1 bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
                >
                  <option value="realistic">Realistic</option>
                  <option value="animated">Animated</option>
                </select>
                <input
                  type="number"
                  min={5}
                  max={20}
                  value={defaultDuration}
                  onChange={(e) => setDefaultDuration(Number(e.target.value))}
                  className="w-16 bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs font-mono text-zinc-200 text-center"
                />
              </div>
            </div>
          </div>
        </div>

        {errorMsg && (
          <div className="bg-rose-950/35 border border-rose-500/30 rounded-lg p-3 flex items-start gap-2 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="button"
            onClick={handleRequestGenerate}
            disabled={isGenerating}
            className="px-5 py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 flex items-center gap-2"
          >
            {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            {isGenerating ? 'Writing Story Package...' : 'Generate Complete Storyboard'}
          </button>
        </div>
      </div>

      {/* Editable Story Output */}
      {storyPkg && (
        <div className="space-y-6">
          <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-4 pb-3 border-b border-zinc-800/80">
              <div className="flex items-center gap-2">
                <BookOpen className="w-4 h-4 text-indigo-400" />
                <h2 className="text-base font-semibold text-white">Editable Production Bible</h2>
              </div>
              <button
                type="button"
                onClick={handleImportToProject}
                disabled={savingToProject}
                className="px-4 py-2 rounded-lg text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-500 flex items-center gap-1.5"
              >
                {savingToProject ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
                Save Characters &amp; Scenes to Project
              </button>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Title</label>
                <input
                  type="text"
                  value={storyPkg.title}
                  onChange={(e) => setStoryPkg({ ...storyPkg, title: e.target.value })}
                  className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-sm text-zinc-100"
                />
              </div>
              <div className="space-y-1">
                <label className="text-xs text-zinc-400">Background Music Suggestion</label>
                <div className="flex items-center gap-2 bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2">
                  <Music className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                  <input
                    type="text"
                    value={storyPkg.bgmSuggestion}
                    onChange={(e) => setStoryPkg({ ...storyPkg, bgmSuggestion: e.target.value })}
                    className="w-full bg-transparent text-xs text-zinc-200 focus:outline-none"
                  />
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-xs text-zinc-400">Full Narrative Story</label>
              <textarea
                rows={4}
                value={storyPkg.fullStory}
                onChange={(e) => setStoryPkg({ ...storyPkg, fullStory: e.target.value })}
                className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3 text-xs text-zinc-200 leading-relaxed"
              />
            </div>

            {/* Characters */}
            <div className="space-y-2.5 pt-2">
              <h3 className="text-xs font-semibold text-zinc-300 flex items-center gap-1.5">
                <UserCheck className="w-3.5 h-3.5 text-indigo-400" />
                Characters ({storyPkg.characters?.length || 0})
              </h3>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {(storyPkg.characters || []).map((ch, idx) => (
                  <div key={idx} className="bg-[#09090d] border border-zinc-800 rounded-lg p-3.5 space-y-2">
                    <input
                      type="text"
                      value={ch.name}
                      onChange={(e) => {
                        const next = [...storyPkg.characters];
                        next[idx] = { ...ch, name: e.target.value };
                        setStoryPkg({ ...storyPkg, characters: next });
                      }}
                      className="w-full bg-[#14151f] border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-semibold text-zinc-100"
                    />
                    <textarea
                      rows={2}
                      value={ch.description}
                      onChange={(e) => {
                        const next = [...storyPkg.characters];
                        next[idx] = { ...ch, description: e.target.value };
                        setStoryPkg({ ...storyPkg, characters: next });
                      }}
                      className="w-full bg-[#14151f] border border-zinc-800 rounded p-2 text-xs text-zinc-300"
                    />
                    <p className="text-[11px] text-zinc-400">
                      Face: {ch.faceDetails} · Outfit: {ch.clothes} · Voice: {ch.voiceStyle}
                    </p>
                  </div>
                ))}
              </div>
            </div>

            {/* Editable Scene-by-Scene Breakdown */}
            <div className="space-y-3 pt-2">
              <h3 className="text-xs font-semibold text-zinc-300">
                Editable Scene-by-Scene Breakdown ({storyPkg.scenes?.length || 0})
              </h3>
              {(storyPkg.scenes || []).map((sc, idx) => (
                <div key={idx} className="bg-[#09090d] border border-zinc-800 rounded-lg p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <input
                      type="text"
                      value={sc.title}
                      onChange={(e) => {
                        const next = [...storyPkg.scenes];
                        next[idx] = { ...sc, title: e.target.value };
                        setStoryPkg({ ...storyPkg, scenes: next });
                      }}
                      className="bg-[#14151f] border border-zinc-800 rounded px-2.5 py-1.5 text-xs font-semibold text-zinc-100 w-64"
                    />
                    <span className="text-[11px] text-zinc-400 font-mono tabular-nums">
                      Scene {idx + 1} · {sc.duration}s · {sc.cameraMovement} · {sc.lighting}
                    </span>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">Video Prompt</label>
                      <textarea
                        rows={3}
                        value={sc.videoPrompt}
                        onChange={(e) => {
                          const next = [...storyPkg.scenes];
                          next[idx] = { ...sc, videoPrompt: e.target.value };
                          setStoryPkg({ ...storyPkg, scenes: next });
                        }}
                        className="w-full bg-[#14151f] border border-zinc-800 rounded p-2 text-xs text-zinc-200"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">Image Keyframe Prompt</label>
                      <textarea
                        rows={3}
                        value={sc.imagePrompt}
                        onChange={(e) => {
                          const next = [...storyPkg.scenes];
                          next[idx] = { ...sc, imagePrompt: e.target.value };
                          setStoryPkg({ ...storyPkg, scenes: next });
                        }}
                        className="w-full bg-[#14151f] border border-zinc-800 rounded p-2 text-xs text-zinc-200"
                      />
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400 flex items-center gap-1">
                        <Volume2 className="w-3 h-3 text-indigo-400" />
                        Narrator Voiceover
                      </label>
                      <input
                        type="text"
                        value={sc.narratorVoiceover}
                        onChange={(e) => {
                          const next = [...storyPkg.scenes];
                          next[idx] = { ...sc, narratorVoiceover: e.target.value };
                          setStoryPkg({ ...storyPkg, scenes: next });
                        }}
                        className="w-full bg-[#14151f] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[11px] text-zinc-400">
                        Character Dialogue · SFX: {sc.sfxSuggestion}
                      </label>
                      <input
                        type="text"
                        value={sc.dialogueText}
                        onChange={(e) => {
                          const next = [...storyPkg.scenes];
                          next[idx] = { ...sc, dialogueText: e.target.value };
                          setStoryPkg({ ...storyPkg, scenes: next });
                        }}
                        className="w-full bg-[#14151f] border border-zinc-800 rounded px-2.5 py-1.5 text-xs text-zinc-200"
                      />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
