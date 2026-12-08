import React, { useState } from 'react';
import {
  AlertTriangle,
  Clapperboard,
  Download,
  Image as ImageIcon,
  Loader2,
  Sparkles,
  Upload,
} from 'lucide-react';
import { useStudio } from '../context/StudioContext';
import { apiRequest, fileToBase64 } from '../lib/apiClient';

const IMAGE_MODES = [
  'Text to Image',
  'Reference Image to Image',
  'Character Image Generation',
  'Background Generation',
  'Image Editing',
] as const;

const IMAGE_STYLES = [
  '3D Cartoon',
  'Realistic Cinematic',
  'Anime',
  'Original 3D Animation',
  'Photorealistic',
  'Product Photography',
  'Dark Horror',
  'Architectural Concept',
] as const;

export const ImageStudioView: React.FC = () => {
  const {
    activeProject,
    mediaAssets,
    adminConfig,
    saveMediaAsset,
    logGenerationJob,
    updateGenerationJob,
    deductCredits,
    requestConfirmation,
    setBannerMessage,
    setVideoDraftImage,
    setVideoDraftPrompt,
    setActiveTab,
  } = useStudio();

  const [mode, setMode] = useState<string>('Text to Image');
  const [style, setStyle] = useState<string>('Realistic Cinematic');
  const [aspectRatio, setAspectRatio] = useState<string>('16:9');
  const [quality, setQuality] = useState<string>('1K');
  const [variations, setVariations] = useState<number>(1);
  const [prompt, setPrompt] = useState<string>('');
  const [referenceImageUrl, setReferenceImageUrl] = useState<string>('');

  const [isGenerating, setIsGenerating] = useState(false);
  const [uploadingRef, setUploadingRef] = useState(false);
  const [generatedImages, setGeneratedImages] = useState<Array<{ url: string; mimeType: string }>>([]);
  const [errorMsg, setErrorMsg] = useState('');

  const savedImages = mediaAssets.filter((m) => m.type === 'image');

  const handleUploadRef = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingRef(true);
    setErrorMsg('');
    try {
      const { base64Data, mimeType } = await fileToBase64(file);
      const res = await apiRequest<{ url: string }>('/api/media/upload', {
        method: 'POST',
        body: JSON.stringify({ base64Data, mimeType, prefix: 'imgref' }),
      });
      setReferenceImageUrl(res.url);
      if (mode === 'Text to Image') setMode('Reference Image to Image');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Reference upload failed.');
    } finally {
      setUploadingRef(false);
    }
  };

  const runImageGeneration = async () => {
    setIsGenerating(true);
    setErrorMsg('');
    const totalCost = (adminConfig.imageCostPerGen || 5) * variations;
    const modelName = quality === '1K' ? 'gemini-3.1-flash-lite-image' : 'gemini-nano-banana-2.1';

    const jobId = await logGenerationJob({
      projectId: activeProject?.id || '',
      type: 'image',
      provider: 'gemini-image',
      model: modelName,
      prompt: prompt.trim(),
      status: 'processing',
      creditCost: totalCost,
      errorMessage: '',
      outputUrl: '',
    });

    try {
      const res = await apiRequest<{
        images: Array<{ url: string; mimeType: string }>;
        model: string;
      }>('/api/ai/image', {
        method: 'POST',
        body: JSON.stringify({
          prompt: `[${mode}] ${prompt.trim()}`,
          style,
          aspectRatio,
          variations,
          quality,
          referenceImageUrl,
        }),
      });

      setGeneratedImages(res.images);
      await deductCredits(totalCost);

      for (let i = 0; i < res.images.length; i++) {
        await saveMediaAsset({
          projectId: activeProject?.id || '',
          type: 'image',
          title: `${style}: ${prompt.trim().slice(0, 42)}${res.images.length > 1 ? ` (#${i + 1})` : ''}`,
          prompt: prompt.trim(),
          style,
          url: res.images[i].url,
          mimeType: res.images[i].mimeType,
          duration: 0,
          aspectRatio,
          provider: res.model,
        });
      }

      if (jobId) {
        await updateGenerationJob(jobId, {
          status: 'completed',
          outputUrl: res.images[0]?.url || '',
        });
      }
      setBannerMessage({
        type: 'success',
        text: `Generated ${res.images.length} image variation(s) and saved to Project Library.`,
      });
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Image generation failed.';
      setErrorMsg(msg);
      if (jobId) {
        await updateGenerationJob(jobId, { status: 'failed', errorMessage: msg });
      }
    } finally {
      setIsGenerating(false);
    }
  };

  const handleRequestGenerate = () => {
    if (!prompt.trim()) {
      setErrorMsg('Enter an image prompt first.');
      return;
    }
    const totalCost = (adminConfig.imageCostPerGen || 5) * variations;
    const modelName = quality === '1K' ? 'gemini-3.1-flash-lite-image' : 'gemini-nano-banana-2.1';
    requestConfirmation({
      title: 'Confirm AI Image Generation',
      description: `Generate ${variations} image variation(s) in ${style} style.`,
      providerName: 'Nano Banana Image Studio',
      modelName,
      creditCost: totalCost,
      requiresPaidKey: true,
      details: [`${aspectRatio} · ${quality} · ${mode}`],
      onConfirm: runImageGeneration,
    });
  };

  const sendToVideoStudio = (imageUrl: string, itemPrompt?: string) => {
    setVideoDraftImage(imageUrl);
    if (itemPrompt) setVideoDraftPrompt(itemPrompt);
    setActiveTab('video');
  };

  return (
    <div className="max-w-[1440px] mx-auto grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
      {/* Controls Column (5 cols) */}
      <div className="xl:col-span-5 bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-zinc-800/80">
          <h1 className="text-base font-display font-bold text-white">AI Image Studio</h1>
          <span className="text-xs text-zinc-400 font-mono tabular-nums">
            {(adminConfig.imageCostPerGen || 5) * variations} credits
          </span>
        </div>

        {/* Mode */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400">Generation Mode</label>
          <div className="flex flex-wrap gap-1.5">
            {IMAGE_MODES.map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setMode(m)}
                className={`px-2.5 py-1.5 rounded-lg text-xs font-medium transition-colors ${
                  mode === m
                    ? 'bg-indigo-600 text-white'
                    : 'bg-[#09090d] text-zinc-400 border border-zinc-800 hover:text-zinc-100'
                }`}
              >
                {m}
              </button>
            ))}
          </div>
        </div>

        {/* Art Style */}
        <div className="space-y-1.5">
          <label className="text-xs font-medium text-zinc-400">Art Style</label>
          <div className="grid grid-cols-2 gap-1.5">
            {IMAGE_STYLES.map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStyle(s)}
                className={`px-2.5 py-2 rounded-lg text-xs font-medium text-left transition-colors ${
                  style === s
                    ? 'bg-indigo-600/20 text-indigo-300 border border-indigo-500/40'
                    : 'bg-[#09090d] text-zinc-400 border border-zinc-800 hover:text-zinc-200'
                }`}
              >
                {s}
              </button>
            ))}
          </div>
        </div>

        {/* Reference Image */}
        <div className="bg-[#09090d] border border-zinc-800/80 rounded-lg p-3 space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-zinc-300">Reference / Edit Source Image</span>
            <label className="text-xs text-indigo-400 hover:text-indigo-300 cursor-pointer flex items-center gap-1">
              <Upload className="w-3.5 h-3.5" />
              {uploadingRef ? 'Uploading...' : 'Upload Image'}
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp"
                onChange={handleUploadRef}
                className="hidden"
              />
            </label>
          </div>
          {referenceImageUrl ? (
            <div className="flex items-center gap-3">
              <img
                src={referenceImageUrl}
                alt="Reference source"
                referrerPolicy="no-referrer"
                className="w-12 h-12 rounded object-cover border border-zinc-800"
              />
              <button
                type="button"
                onClick={() => setReferenceImageUrl('')}
                className="text-xs text-rose-400 hover:text-rose-300"
              >
                Remove Reference
              </button>
            </div>
          ) : (
            <p className="text-[11px] text-zinc-500">
              Optional: Upload an image or pick from saved images for Reference-to-Image or Image Editing.
            </p>
          )}
        </div>

        {/* Aspect Ratio, Quality, Variations */}
        <div className="grid grid-cols-3 gap-2.5">
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">Aspect Ratio</label>
            <select
              value={aspectRatio}
              onChange={(e) => setAspectRatio(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value="16:9">16:9</option>
              <option value="9:16">9:16</option>
              <option value="1:1">1:1</option>
              <option value="4:3">4:3</option>
              <option value="3:4">3:4</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">Resolution</label>
            <select
              value={quality}
              onChange={(e) => setQuality(e.target.value)}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value="1K">1K Standard</option>
              <option value="2K">2K Pro</option>
              <option value="4K">4K Ultra</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] text-zinc-400">Variations</label>
            <select
              value={variations}
              onChange={(e) => setVariations(Number(e.target.value))}
              className="w-full bg-[#09090d] border border-zinc-800 rounded-lg px-2 py-2 text-xs text-zinc-200"
            >
              <option value={1}>1 Image</option>
              <option value={2}>2 Images</option>
              <option value={3}>3 Images</option>
              <option value={4}>4 Images</option>
            </select>
          </div>
        </div>

        {/* Prompt */}
        <div className="space-y-1">
          <label className="text-xs font-medium text-zinc-400">Image Prompt / Edit Instruction</label>
          <textarea
            rows={4}
            maxLength={2500}
            value={prompt}
            onChange={(e) => setPrompt(e.target.value)}
            placeholder="Describe subject, composition, camera lens, lighting, textures, or edit instruction..."
            className="w-full bg-[#09090d] border border-zinc-800 rounded-lg p-3 text-xs text-zinc-100"
          />
        </div>

        {errorMsg && (
          <div className="bg-rose-950/35 border border-rose-500/30 rounded-lg p-3 flex items-start gap-2 text-xs text-rose-200">
            <AlertTriangle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <button
          type="button"
          onClick={handleRequestGenerate}
          disabled={isGenerating}
          className="w-full py-2.5 rounded-lg text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-500 disabled:opacity-50 transition-colors flex items-center justify-center gap-2"
        >
          {isGenerating ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
          {isGenerating ? 'Generating Images...' : `Generate ${variations} Image(s)`}
        </button>
      </div>

      {/* Output & Saved Image Gallery (7 cols) */}
      <div className="xl:col-span-7 space-y-6">
        {/* Current Output */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Generated Results</h2>
            <span className="text-xs text-zinc-500">Send any frame directly to Video Studio</span>
          </div>

          {isGenerating ? (
            <div className="h-64 flex flex-col items-center justify-center gap-2 text-xs text-zinc-400">
              <Loader2 className="w-7 h-7 text-indigo-400 animate-spin" />
              <span>Rendering {variations} variation(s) via Nano Banana...</span>
            </div>
          ) : generatedImages.length === 0 ? (
            <div className="h-52 flex flex-col items-center justify-center gap-2 text-center text-xs text-zinc-500 border border-dashed border-zinc-800 rounded-lg">
              <ImageIcon className="w-6 h-6 text-zinc-600" />
              <p>Generated image variations will appear here.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {generatedImages.map((img, i) => (
                <div
                  key={i}
                  className="bg-[#09090d] border border-zinc-800 rounded-lg overflow-hidden space-y-2.5 p-2.5"
                >
                  <img
                    src={img.url}
                    alt={`Generated variation ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-video object-cover rounded"
                  />
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => sendToVideoStudio(img.url, prompt)}
                      className="flex-1 py-1.5 rounded bg-indigo-600 hover:bg-indigo-500 text-xs font-medium text-white flex items-center justify-center gap-1.5"
                    >
                      <Clapperboard className="w-3.5 h-3.5" />
                      Animate in Video Studio
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setReferenceImageUrl(img.url);
                        setMode('Image Editing');
                      }}
                      className="px-2.5 py-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-xs text-zinc-200"
                    >
                      Edit
                    </button>
                    <a
                      href={img.url}
                      download={`auteur_image_${i + 1}.png`}
                      className="p-1.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-200"
                      aria-label="Download image"
                    >
                      <Download className="w-3.5 h-3.5" />
                    </a>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Saved Image Library */}
        <div className="bg-[#111218] border border-zinc-800/80 rounded-xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-zinc-100">Saved Studio Images</h2>
            <span className="font-mono text-xs text-zinc-400 tabular-nums">{savedImages.length}</span>
          </div>
          {savedImages.length === 0 ? (
            <p className="text-xs text-zinc-500">No saved images yet.</p>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {savedImages.map((img) => (
                <div
                  key={img.id}
                  className="bg-[#09090d] border border-zinc-800/80 rounded-lg overflow-hidden flex flex-col"
                >
                  <img
                    src={img.url}
                    alt={img.title}
                    referrerPolicy="no-referrer"
                    className="w-full aspect-video object-cover"
                  />
                  <div className="p-2.5 space-y-2">
                    <p className="text-xs font-medium text-zinc-200 truncate">{img.title}</p>
                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => sendToVideoStudio(img.url, img.prompt)}
                        className="flex-1 py-1 rounded text-[11px] font-medium bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30"
                      >
                        To Video
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setReferenceImageUrl(img.url);
                          setMode('Reference Image to Image');
                        }}
                        className="px-2 py-1 rounded text-[11px] bg-zinc-800 text-zinc-300 hover:bg-zinc-700"
                      >
                        Ref
                      </button>
                    </div>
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
