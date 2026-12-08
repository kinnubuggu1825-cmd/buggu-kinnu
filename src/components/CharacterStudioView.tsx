import React, { useState } from 'react';
import {
  AlertTriangle,
  Clapperboard,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  Upload,
  UserCheck,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest, fileToBase64 } from '../lib/apiClient';
import {
  Character,
  STARTER_VISUAL_PRESETS,
  VOICE_LANGUAGES,
  VOICE_PRESETS,
  VOICE_STYLES,
} from '../types/studio';

export const CharacterStudioView: React.FC = () => {
  const {
    characters,
    createCharacter,
    updateCharacter,
    deleteCharacter,
    adminConfig,
    saveMediaAsset,
    deductCredits,
    requestConfirmation,
    setBannerMessage,
    setVideoDraftImage,
    setVideoDraftPrompt,
    setActiveTab,
  } = useStudio();

  const [editingId, setEditingId] = useState<string>('');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [faceDetails, setFaceDetails] = useState('');
  const [hairstyle, setHairstyle] = useState('');
  const [clothes, setClothes] = useState('');
  const [bodyShape, setBodyShape] = useState('');
  const [appearanceNotes, setAppearanceNotes] = useState('');
  const [referenceImageUrl, setReferenceImageUrl] = useState('');
  const [voicePreset, setVoicePreset] = useState('Charon');
  const [voiceLanguage, setVoiceLanguage] = useState('English');
  const [voiceStyle, setVoiceStyle] = useState('Character Dialogue');
  const [portraitStyle, setPortraitStyle] = useState('Realistic Cinematic');

  const [uploading, setUploading] = useState(false);
  const [generatingPortrait, setGeneratingPortrait] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const resetForm = () => {
    setEditingId('');
    setName('');
    setDescription('');
    setFaceDetails('');
    setHairstyle('');
    setClothes('');
    setBodyShape('');
    setAppearanceNotes('');
    setReferenceImageUrl('');
    setVoicePreset('Charon');
    setVoiceLanguage('English');
    setVoiceStyle('Character Dialogue');
    setErrorMsg('');
  };

  const loadCharacterIntoForm = (c: Character) => {
    setEditingId(c.id);
    setName(c.name);
    setDescription(c.description);
    setFaceDetails(c.faceDetails);
    setHairstyle(c.hairstyle);
    setClothes(c.clothes);
    setBodyShape(c.bodyShape);
    setAppearanceNotes(c.appearanceNotes);
    setReferenceImageUrl(c.referenceImageUrl);
    setVoicePreset(c.voicePreset || 'Charon');
    setVoiceLanguage(c.voiceLanguage || 'English');
    setVoiceStyle(c.voiceStyle || 'Character Dialogue');
    setErrorMsg('');
  };

  const handleUploadImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploading(true);
    setErrorMsg('');
    try {
      const { base64Data, mimeType } = await fileToBase64(file);
      const res = await apiRequest<{ url: string }>('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({ base64Data, mimeType, prefix: 'char' }),
      });
      setReferenceImageUrl(res.url);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Image upload failed.');
    } finally {
      setUploading(false);
    }
  };

  const runPortraitGeneration = async () => {
    setGeneratingPortrait(true);
    setErrorMsg('');
    const portraitPrompt = [
      `Consistent character studio reference portrait of ${name || 'a character'}.`,
      description,
      faceDetails ? `Face: ${faceDetails}.` : '',
      hairstyle ? `Hairstyle: ${hairstyle}.` : '',
      clothes ? `Wardrobe: ${clothes}.` : '',
      bodyShape ? `Build: ${bodyShape}.` : '',
      appearanceNotes,
      'Clean neutral studio backdrop, clear front-facing lighting for character reference.',
    ].filter(Boolean).join(' ');

    try {
      const res = await apiRequest<{ images: Array<{ url: string; mimeType: string }>; model: string }>(
        '/api/ai/image',
        {
          method: 'POST',
          body: JSON.stringify({
            prompt: portraitPrompt,
            style: portraitStyle,
            aspectRatio: '1:1',
            variations: 1,
            quality: '1K',
            referenceImageUrl,
          }),
        }
      );
      const img = res.images[0];
      if (img) {
        setReferenceImageUrl(img.url);
        await deductCredits(adminConfig.imageCostPerGen || 5);
        await saveMediaAsset({
          projectId: '',
          type: 'image',
          title: `Character Portrait: ${name || 'Character'}`,
          prompt: portraitPrompt,
          style: portraitStyle,
          url: img.url,
          mimeType: img.mimeType,
          duration: 0,
          aspectRatio: '1:1',
          provider: res.model,
        });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Character portrait generation failed.');
    } finally {
      setGeneratingPortrait(false);
    }
  };

  const handleRequestPortrait = () => {
    if (!name.trim() && !description.trim() && !faceDetails.trim()) {
      setErrorMsg('Provide character name or appearance details before generating a portrait.');
      return;
    }
    requestConfirmation({
      title: 'Generate Character Reference Portrait',
      description: 'Create a 1:1 character reference image from your appearance attributes.',
      providerName: 'Nano Banana Image Studio',
      modelName: 'gemini-3.1-flash-lite-image',
      creditCost: adminConfig.imageCostPerGen || 5,
      requiresPaidKey: true,
      details: [`1:1 Square Portrait · ${portraitStyle}`],
      onConfirm: runPortraitGeneration,
    });
  };

  const handleSaveCharacter = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) {
      setErrorMsg('Character name is required.');
      return;
    }
    const payload = {
      name: name.trim(),
      description: description.trim(),
      faceDetails: faceDetails.trim(),
      hairstyle: hairstyle.trim(),
      clothes: clothes.trim(),
      bodyShape: bodyShape.trim(),
      appearanceNotes: appearanceNotes.trim(),
      referenceImageUrl: referenceImageUrl.trim(),
      voicePreset,
      voiceLanguage,
      voiceStyle,
    };

    if (editingId) {
      await updateCharacter(editingId, payload);
      setBannerMessage({ type: 'success', text: `Character "${name.trim()}" updated.` });
    } else {
      await createCharacter(payload);
      setBannerMessage({ type: 'success', text: `Character "${name.trim()}" saved to library.` });
    }
    resetForm();
  };

  return (
    <div className="max-w-[1440px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Character Builder Form (Left 5 cols) */}
      <form
        onSubmit={handleSaveCharacter}
        className="xl:col-span-5 bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4"
      >
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
          <h1 className="text-base font-display font-bold text-white">
            {editingId ? 'Edit Character Sheet' : 'Create Consistent Character'}
          </h1>
          {editingId && (
            <button
              type="button"
              onClick={resetForm}
              className="text-xs text-zinc-400 hover:text-white"
            >
              + New Character
            </button>
          )}
        </div>

        {errorMsg && (
          <div className="bg-rose-950/35 border border-rose-500/30 rounded-lg p-3 flex items-start gap-2 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Reference Portrait Preview & Actions */}
        <div className="flex items-center gap-4 bg-[#09090d] border border-zinc-800/80 rounded-lg p-3.5">
          <div className="w-20 h-20 rounded-lg bg-zinc-900 border border-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
            {referenceImageUrl ? (
              <img
                src={referenceImageUrl}
                alt={name || 'Character reference'}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            ) : (
              <UserCheck className="w-6 h-6 text-zinc-600" />
            )}
          </div>
          <div className="flex-1 space-y-2">
            <div className="flex flex-wrap gap-2">
              <label className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer flex items-center gap-1.5">
                <Upload className="w-3.5 h-3.5" />
                {uploading ? 'Uploading...' : 'Upload Reference'}
                <input
                  type="file"
                  accept="image/png,image/jpeg,image/webp"
                  onChange={handleUploadImage}
                  className="hidden"
                />
              </label>
              <button
                type="button"
                onClick={handleRequestPortrait}
                disabled={generatingPortrait}
                className="px-2.5 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 flex items-center gap-1.5"
              >
                {generatingPortrait ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5" />
                )}
                Generate Portrait
              </button>
            </div>
            <div className="flex items-center gap-2">
              <select
                value={portraitStyle}
                onChange={(e) => setPortraitStyle(e.target.value)}
                className="bg-[#14151f] border border-zinc-800 rounded px-2 py-1 text-[11px] text-zinc-300"
              >
                <option value="Realistic Cinematic">Realistic Cinematic</option>
                <option value="Original 3D Animation">Original 3D Animation</option>
                <option value="3D Cartoon">3D Cartoon</option>
                <option value="Anime">Anime</option>
                <option value="Photorealistic">Photorealistic</option>
              </select>
              <button
                type="button"
                onClick={() => {
                  setName('Mira Vance');
                  setReferenceImageUrl(STARTER_VISUAL_PRESETS[1].imageUrl);
                  setFaceDetails('Warm hazel eyes, light freckles, expressive brows');
                  setHairstyle('Chestnut wavy hair tied in a loose ponytail');
                  setClothes('Cobalt aerospace utility jacket with brass goggles on forehead');
                  setBodyShape('Athletic medium build');
                }}
                className="text-[11px] text-indigo-400 hover:text-indigo-300"
              >
                Load Sample
              </button>
            </div>
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-400">Character Name</label>
          <input
            type="text"
            required
            maxLength={100}
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g., Detective Aarav"
            className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
          />
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-400">Character Bio &amp; Role</label>
          <textarea
            rows={2}
            maxLength={1200}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Personality, age, archetype, and role in the film..."
            className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-2.5 text-xs text-zinc-100"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Face Details</label>
            <input
              type="text"
              maxLength={500}
              value={faceDetails}
              onChange={(e) => setFaceDetails(e.target.value)}
              placeholder="Jawline, eyes, beard, scars..."
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Hairstyle</label>
            <input
              type="text"
              maxLength={300}
              value={hairstyle}
              onChange={(e) => setHairstyle(e.target.value)}
              placeholder="Length, color, parting..."
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Wardrobe / Clothes</label>
            <input
              type="text"
              maxLength={500}
              value={clothes}
              onChange={(e) => setClothes(e.target.value)}
              placeholder="Coat, armor, color palette..."
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium text-zinc-400">Body Shape</label>
            <input
              type="text"
              maxLength={300}
              value={bodyShape}
              onChange={(e) => setBodyShape(e.target.value)}
              placeholder="Height, build, posture..."
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
            />
          </div>
        </div>

        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-400">Consistency Lock Notes</label>
          <input
            type="text"
            maxLength={600}
            value={appearanceNotes}
            onChange={(e) => setAppearanceNotes(e.target.value)}
            placeholder="Distinguishing accessories, glasses, tattoos, lighting cues..."
            className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-3 py-2 text-xs text-zinc-100"
          />
        </div>

        {/* Character Voice Assignment */}
        <div className="grid grid-cols-3 gap-2.5 pt-2 border-t border-zinc-800/80">
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">Voice Preset</label>
            <select
              value={voicePreset}
              onChange={(e) => setVoicePreset(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {VOICE_PRESETS.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.id}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">Language</label>
            <select
              value={voiceLanguage}
              onChange={(e) => setVoiceLanguage(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {VOICE_LANGUAGES.map((l) => (
                <option key={l} value={l}>
                  {l}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">Delivery Style</label>
            <select
              value={voiceStyle}
              onChange={(e) => setVoiceStyle(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-1.5 text-xs text-zinc-200"
            >
              {VOICE_STYLES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button
          type="submit"
          className="w-full py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 transition-colors flex items-center justify-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          {editingId ? 'Update Character in Library' : 'Save Character Permanently'}
        </button>
      </form>

      {/* Saved Character Library (Right 7 cols) */}
      <div className="xl:col-span-7 space-y-4">
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-zinc-100">Permanent Character Library</h2>
            <p className="text-xs text-zinc-400">
              Select saved characters inside Video Studio or Multi-Scene Studio to lock identity across shots.
            </p>
          </div>
          <span className="font-mono text-xs text-zinc-400 tabular-nums">
            {characters.length} saved
          </span>
        </div>

        {characters.length === 0 ? (
          <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-12 text-center space-y-2">
            <p className="text-sm font-medium text-zinc-300">No characters saved yet</p>
            <p className="text-xs text-zinc-500">
              Create your first character on the left or generate one automatically via the AI Story Assistant.
            </p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {characters.map((c) => (
              <div
                key={c.id}
                className="bg-[#111218] border border-zinc-800/80 rounded-xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start gap-3.5">
                  <div className="w-16 h-16 rounded-lg bg-zinc-900 border border-zinc-800 overflow-hidden flex items-center justify-center shrink-0">
                    {c.referenceImageUrl ? (
                      <img
                        src={c.referenceImageUrl}
                        alt={c.name}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <UserCheck className="w-5 h-5 text-zinc-600" />
                    )}
                  </div>
                  <div className="min-w-0 flex-1 space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h3 className="text-sm font-semibold text-zinc-100 truncate">{c.name}</h3>
                      <button
                        type="button"
                        onClick={() => deleteCharacter(c.id)}
                        className="text-zinc-500 hover:text-rose-400"
                        aria-label={`Delete ${c.name}`}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                    <p className="text-xs text-zinc-400 line-clamp-2">
                      {c.description || [c.faceDetails, c.clothes].filter(Boolean).join(' · ') || 'No bio notes'}
                    </p>
                    <p className="text-[11px] text-zinc-500">
                      Voice: {c.voicePreset} · {c.voiceLanguage}
                    </p>
                  </div>
                </div>

                <div className="text-[11px] text-zinc-400 space-y-1 border-t border-zinc-800/70 pt-2.5">
                  {c.hairstyle && <p className="truncate"><span className="text-zinc-500">Hair:</span> {c.hairstyle}</p>}
                  {c.clothes && <p className="truncate"><span className="text-zinc-500">Outfit:</span> {c.clothes}</p>}
                  {c.bodyShape && <p className="truncate"><span className="text-zinc-500">Build:</span> {c.bodyShape}</p>}
                </div>

                <div className="flex items-center gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => loadCharacterIntoForm(c)}
                    className="flex-1 py-1.5 rounded-lg text-xs font-medium bg-zinc-800 hover:bg-zinc-700 text-zinc-200 transition-colors"
                  >
                    Edit Sheet
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (c.referenceImageUrl) setVideoDraftImage(c.referenceImageUrl);
                      setVideoDraftPrompt(`${c.name} (${[c.faceDetails, c.hairstyle, c.clothes].filter(Boolean).join(', ')})`);
                      setActiveTab('video');
                    }}
                    className="flex-1 py-1.5 rounded-lg text-xs font-medium bg-indigo-600/20 text-indigo-300 border border-indigo-500/30 hover:bg-indigo-600/30 transition-colors flex items-center justify-center gap-1"
                  >
                    <Clapperboard className="w-3.5 h-3.5" />
                    Use in Video
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
