import 'dotenv/config';
import express, { NextFunction, Request, Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Type } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import { getAiClient, getTtsAiClient, normalizeGeminiError } from './server/providers/geminiClient.js';
import { getRegisteredProviders } from './server/providers/registry.js';
import {
  resolveLocalAssetOrMedia,
  resolveSafeMediaPath,
  saveBase64Media,
  saveMediaBuffer,
} from './server/mediaStorage.js';
import { concatTwoVideos, exportTimelineToMp4, trimAudioClip } from './server/videoRenderer.js';

const firebaseConfig = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-applet-config.json'), 'utf8')
);

const adminApp = getApps().length
  ? getApp()
  : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

interface AuthenticatedRequest extends Request {
  uid?: string;
  userEmail?: string;
}

async function requireAuth(req: AuthenticatedRequest, res: Response, next: NextFunction) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please sign in.' });
    return;
  }
  const token = authHeader.slice('Bearer '.length).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    req.uid = decoded.uid;
    req.userEmail = decoded.email;
    next();
  } catch {
    res.status(401).json({ error: 'Invalid or expired session token. Please sign in again.' });
  }
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '30mb' }));

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'auteur-studio' });
  });

  // Serve locally generated or uploaded studio media safely
  app.get('/api/media/:filename', (req, res) => {
    const filename = String(req.params.filename || '');
    const safePath = resolveSafeMediaPath(filename);
    if (!safePath || !fs.existsSync(safePath)) {
      res.status(404).json({ error: 'Media asset not found.' });
      return;
    }
    res.sendFile(safePath);
  });

  // Upload image or audio reference file (authenticated)
  app.post('/api/media/upload', requireAuth, (req: AuthenticatedRequest, res) => {
    try {
      const { base64Data, mimeType, prefix } = req.body ?? {};
      if (typeof base64Data !== 'string' || typeof mimeType !== 'string') {
        res.status(400).json({ error: 'Missing base64Data or mimeType.' });
        return;
      }
      const saved = saveBase64Media(base64Data, mimeType, typeof prefix === 'string' ? prefix : 'upload');
      res.json({ url: saved.url, filename: saved.filename, mimeType: saved.mimeType });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Upload failed.';
      res.status(400).json({ error: message });
    }
  });

  // Provider registry (reports availability without exposing secrets)
  app.get('/api/providers', requireAuth, (_req, res) => {
    res.json({ providers: getRegisteredProviders() });
  });

  // AI Story Assistant (uses gemini-4-hydrogen with structured JSON schema)
  app.post('/api/ai/story', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { idea, genre, sceneCount, defaultDuration, language, lookType } = req.body ?? {};
      if (typeof idea !== 'string' || !idea.trim()) {
        res.status(400).json({ error: 'Please provide a story idea.' });
        return;
      }
      const targetScenes = Math.max(1, Math.min(8, Number(sceneCount) || 4));
      const targetDur = Math.max(5, Math.min(20, Number(defaultDuration) || 20));
      const ai = getAiClient();

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: `Create a complete multi-scene AI video production package for this idea: "${idea.trim()}".
Genre/Style: ${genre || 'Cinematic'}.
Target Look: ${lookType || 'realistic'}.
Primary Language for narration/dialogue: ${language || 'English'}.
Number of scenes: ${targetScenes}.
Default scene duration: ${targetDur} seconds per scene.
Provide detailed character consistency attributes, vivid image prompts, cinematic video generation prompts with camera movement/lighting, narrator voiceover, character dialogues, background music suggestion, and sound effects suggestions.`,
        config: {
          systemInstruction: 'You are an expert film director, screenwriter, and AI video production supervisor. Return strictly structured JSON matching the schema.',
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING },
              logline: { type: Type.STRING },
              fullStory: { type: Type.STRING },
              bgmSuggestion: { type: Type.STRING },
              sfxSuggestions: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
              },
              characters: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.STRING },
                    description: { type: Type.STRING },
                    faceDetails: { type: Type.STRING },
                    hairstyle: { type: Type.STRING },
                    clothes: { type: Type.STRING },
                    bodyShape: { type: Type.STRING },
                    voiceStyle: { type: Type.STRING },
                  },
                },
              },
              scenes: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    title: { type: Type.STRING },
                    duration: { type: Type.INTEGER },
                    mode: { type: Type.STRING },
                    imagePrompt: { type: Type.STRING },
                    videoPrompt: { type: Type.STRING },
                    cameraMovement: { type: Type.STRING },
                    cameraAngle: { type: Type.STRING },
                    lighting: { type: Type.STRING },
                    visualStyle: { type: Type.STRING },
                    narratorVoiceover: { type: Type.STRING },
                    dialogueText: { type: Type.STRING },
                    sfxSuggestion: { type: Type.STRING },
                  },
                },
              },
            },
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({ story: parsed, model: 'gemini-4-hydrogen' });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // AI Image Studio (Text-to-Image, Reference-to-Image, Character Portrait, Image Editing)
  app.post('/api/ai/image', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        prompt,
        style,
        aspectRatio = '16:9',
        variations = 1,
        quality = '1K',
        referenceImageUrl,
        referenceImageBase64,
        referenceMimeType,
      } = req.body ?? {};

      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Prompt is required for image generation.' });
        return;
      }

      const ai = getAiClient();
      const count = Math.max(1, Math.min(4, Number(variations) || 1));
      const useHighQuality = quality === '2K' || quality === '4K';
      const model = useHighQuality ? 'gemini-nano-banana-2.1' : 'gemini-3.1-flash-lite-image';

      const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [];

      if (typeof referenceImageBase64 === 'string' && referenceImageBase64.trim()) {
        const cleanData = referenceImageBase64.includes(',')
          ? referenceImageBase64.split(',')[1]
          : referenceImageBase64;
        parts.push({
          inlineData: {
            data: cleanData,
            mimeType: typeof referenceMimeType === 'string' ? referenceMimeType : 'image/png',
          },
        });
      } else if (typeof referenceImageUrl === 'string' && referenceImageUrl.trim()) {
        const resolved = resolveLocalAssetOrMedia(referenceImageUrl);
        if (resolved) {
          parts.push({
            inlineData: {
              data: resolved.buffer.toString('base64'),
              mimeType: resolved.mimeType,
            },
          });
        }
      }

      const fullPrompt = style && style !== 'Default'
        ? `${prompt.trim()}. Visual style: ${style}.`
        : prompt.trim();
      parts.push({ text: fullPrompt });

      const validRatio = ['1:1', '3:4', '4:3', '9:16', '16:9'].includes(aspectRatio) ? aspectRatio : '16:9';
      const results: Array<{ url: string; mimeType: string }> = [];

      for (let i = 0; i < count; i++) {
        const config: Record<string, unknown> = {
          imageConfig: useHighQuality
            ? { aspectRatio: validRatio, imageSize: quality }
            : { aspectRatio: validRatio },
        };
        const response = await ai.models.generateContent({
          model,
          contents: { parts },
          config,
        });

        let foundImage = false;
        for (const part of response.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            const mime = part.inlineData.mimeType ?? 'image/png';
            const saved = saveMediaBuffer(Buffer.from(part.inlineData.data, 'base64'), mime, 'img');
            results.push({ url: saved.url, mimeType: saved.mimeType });
            foundImage = true;
            break;
          }
        }
        if (!foundImage) {
          throw new Error('Image model returned no image bytes.');
        }
      }

      res.json({ images: results, model });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // AI Video Generation Studio (Provider-independent routing -> Gemini Omni Flash via Interactions API)
  app.post('/api/ai/video', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        providerId = 'gemini-omni',
        mode = 'Text to Video',
        prompt,
        duration = 20,
        aspectRatio = '16:9',
        resolution = '720p',
        fps = 24,
        quality = 'High',
        cameraMovement = 'Smooth Tracking',
        cameraAngle = 'Eye Level',
        lighting = 'Cinematic Volumetric',
        visualStyle = 'Cinematic',
        motionIntensity = 'Balanced',
        background = '',
        colorGrading = 'Film Neutral',
        lookType = 'realistic',
        referenceImageUrl = '',
        characterReferences = [],
        previousInteractionId = '',
        extendMode = false,
      } = req.body ?? {};

      if (providerId !== 'gemini-omni') {
        const provider = getRegisteredProviders().find((p) => p.id === providerId);
        if (!provider || !provider.configured) {
          res.status(400).json({
            error: `Provider "${providerId}" is not configured on the server. Configure ${provider?.envVarName || 'its API key'} in Settings > Secrets or switch to Gemini Omni Flash.`,
            code: 'PROVIDER_NOT_CONFIGURED',
          });
          return;
        }
      }

      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'A video prompt is required.' });
        return;
      }

      const ai = getAiClient();
      const requestedDuration = Math.max(3, Math.min(20, Number(duration) || 20));
      const omniAspect = aspectRatio === '9:16' ? '9:16' : '16:9';
      const omniRes = ['720p', '1080p', '4k'].includes(String(resolution).toLowerCase())
        ? String(resolution).toLowerCase()
        : '720p';

      // Build rich cinematographic prompt with character consistency notes
      const charNotes = Array.isArray(characterReferences) && characterReferences.length > 0
        ? ` Characters in scene: ${characterReferences.map((c: Record<string, string>) =>
            `${c.name} (${[c.faceDetails, c.hairstyle, c.clothes, c.bodyShape].filter(Boolean).join(', ')})`
          ).join('; ')}. Maintain strict visual consistency with reference character images.`
        : '';

      const enrichedPrompt = [
        `[${mode} | ${lookType === 'animated' ? 'Animated' : 'Photorealistic'} | ${visualStyle}]`,
        prompt.trim(),
        charNotes,
        `Camera: ${cameraMovement}, ${cameraAngle}.`,
        `Lighting: ${lighting}. Color grading: ${colorGrading}. Motion intensity: ${motionIntensity}. Quality: ${quality}, ${fps}fps.`,
        background ? `Environment/Background: ${background}.` : '',
      ].filter(Boolean).join(' ');

      const inputParts: Array<{ type: 'image' | 'text'; mime_type?: string; data?: string; text?: string }> = [];

      // Attach primary reference image if provided
      if (typeof referenceImageUrl === 'string' && referenceImageUrl.trim()) {
        const resolved = resolveLocalAssetOrMedia(referenceImageUrl);
        if (resolved) {
          inputParts.push({
            type: 'image',
            mime_type: resolved.mimeType,
            data: resolved.buffer.toString('base64'),
          });
        }
      }

      // Attach character reference images (up to 5 additional, max 6 total)
      if (Array.isArray(characterReferences)) {
        for (const charRef of characterReferences.slice(0, 5)) {
          if (charRef?.referenceImageUrl) {
            const resolved = resolveLocalAssetOrMedia(charRef.referenceImageUrl);
            if (resolved) {
              inputParts.push({
                type: 'image',
                mime_type: resolved.mimeType,
                data: resolved.buffer.toString('base64'),
              });
            }
          }
        }
      }

      inputParts.push({ type: 'text', text: enrichedPrompt });

      // Gemini Omni Flash supports 3s..15s per turn; for 16s..20s we run Turn 1 (10s, store: true) + Extension Turn 2 (remaining seconds) and stitch with ffmpeg
      const needsTwoTurnExtension = requestedDuration > 15 && !extendMode;
      const firstTurnSeconds = needsTwoTurnExtension ? 10 : requestedDuration;

      const interactionPayload: Record<string, unknown> = {
        model: 'gemini-omni-1.2-flash',
        input: inputParts.length === 1 ? enrichedPrompt : inputParts,
        background: false,
        store: true,
        stream: false,
        response_format: {
          type: 'video',
          aspect_ratio: omniAspect,
          duration: `${firstTurnSeconds}s`,
          resolution: omniRes,
        },
      };

      if (extendMode && typeof previousInteractionId === 'string' && previousInteractionId.trim()) {
        interactionPayload.previous_interaction_id = previousInteractionId.trim();
      }

      const interaction1 = await ai.interactions.create(
        interactionPayload as never,
        { timeout: 300000 }
      );

      const videoPart1 = interaction1.output_video;
      if (!videoPart1?.data) {
        throw new Error('Video generation completed without returning video data.');
      }

      const saved1 = saveMediaBuffer(
        Buffer.from(videoPart1.data, 'base64'),
        videoPart1.mime_type || 'video/mp4',
        'vid'
      );

      let finalUrl = saved1.url;
      let finalInteractionId = interaction1.id || '';
      let actualDuration = firstTurnSeconds;

      if (needsTwoTurnExtension && interaction1.id) {
        const extSec = Math.max(3, Math.min(10, requestedDuration - 10));
        const interaction2 = await ai.interactions.create(
          {
            model: 'gemini-omni-1.2-flash',
            previous_interaction_id: interaction1.id,
            input: `Continue this exact scene seamlessly for ${extSec} more seconds, maintaining character appearance, lighting, and ${cameraMovement} camera continuity: ${prompt.trim()}`,
            background: false,
            store: true,
            stream: false,
            response_format: {
              type: 'video',
              aspect_ratio: omniAspect,
              duration: `${extSec}s`,
              resolution: omniRes,
            },
          } as never,
          { timeout: 300000 }
        );

        const videoPart2 = interaction2.output_video;
        if (videoPart2?.data) {
          const saved2 = saveMediaBuffer(
            Buffer.from(videoPart2.data, 'base64'),
            videoPart2.mime_type || 'video/mp4',
            'vid_part2'
          );
          const stitched = await concatTwoVideos(saved1.filePath, saved2.filePath);
          finalUrl = stitched.url;
          finalInteractionId = interaction2.id || finalInteractionId;
          actualDuration = firstTurnSeconds + extSec;
        }
      }

      res.json({
        videoUrl: finalUrl,
        interactionId: finalInteractionId,
        duration: actualDuration,
        model: 'gemini-omni-1.2-flash',
        providerId,
      });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // Audio & Voice Studio: TTS (Single-speaker & Dual-speaker Character Dialogue)
  app.post('/api/ai/tts', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const {
        text,
        language = 'English',
        voicePreset = 'Charon',
        voiceStyle = 'Deep cinematic narrator',
        multiSpeaker = false,
        speakers = [],
      } = req.body ?? {};

      if (typeof text !== 'string' || !text.trim()) {
        res.status(400).json({ error: 'Voiceover script text is required.' });
        return;
      }

      const ttsAi = getTtsAiClient();
      const validVoices = ['Puck', 'Charon', 'Kore', 'Fenrir', 'Zephyr'];
      const chosenVoice = validVoices.includes(voicePreset) ? voicePreset : 'Charon';

      let response;
      if (multiSpeaker && Array.isArray(speakers) && speakers.length === 2) {
        const s1 = speakers[0];
        const s2 = speakers[1];
        response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `${s1.name}: ${s1.line}`,
                  speechMetadata: {
                    speaker: s1.name,
                    style: `${language} language, ${s1.style || 'expressive dialogue'}`,
                  },
                },
                {
                  text: `${s2.name}: ${s2.line}`,
                  speechMetadata: {
                    speaker: s2.name,
                    style: `${language} language, ${s2.style || 'expressive dialogue'}`,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              multiSpeakerVoiceConfig: {
                speakerVoiceConfigs: [
                  {
                    speaker: s1.name,
                    voiceConfig: {
                      prebuiltVoiceConfig: {
                        voiceName: validVoices.includes(s1.voicePreset) ? s1.voicePreset : 'Puck',
                      },
                    },
                  },
                  {
                    speaker: s2.name,
                    voiceConfig: {
                      prebuiltVoiceConfig: {
                        voiceName: validVoices.includes(s2.voicePreset) ? s2.voicePreset : 'Kore',
                      },
                    },
                  },
                ],
              },
            },
          },
        } as never);
      } else {
        response = await ttsAi.models.generateContent({
          model: 'gemini-3.8-flash-lite-tts',
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: text.trim(),
                  speechMetadata: {
                    style: `Speak in ${language}. Style: ${voiceStyle}`,
                  },
                },
              ],
            },
          ],
          config: {
            responseModalities: ['AUDIO'],
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: chosenVoice },
              },
            },
          },
        } as never);
      }

      const base64Audio = response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data;
      if (!base64Audio) {
        throw new Error('TTS model returned no audio output.');
      }
      const wavBuffer = Buffer.from(base64Audio, 'base64');
      const saved = saveMediaBuffer(wavBuffer, 'audio/wav', 'tts');
      // 24kHz mono 16-bit PCM = 48000 bytes/sec
      const durationEstimate = Math.max(1, Math.round((Math.max(0, wavBuffer.length - 44) / 48000) * 10) / 10);

      res.json({
        audioUrl: saved.url,
        mimeType: 'audio/wav',
        duration: durationEstimate,
        model: multiSpeaker ? 'gemini-3.8-flash-tts' : 'gemini-3.8-flash-lite-tts',
      });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // Audio Studio: Background Music & Sound Effects (Lyria)
  app.post('/api/ai/music', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { prompt, mode = 'music', sfxDuration = 6, referenceImageUrl = '' } = req.body ?? {};
      if (typeof prompt !== 'string' || !prompt.trim()) {
        res.status(400).json({ error: 'Music or sound effect description is required.' });
        return;
      }

      const ai = getAiClient();
      const fullPrompt = mode === 'sfx'
        ? `Cinematic sound effect audio design only, no vocals, isolated clean foley: ${prompt.trim()}`
        : prompt.trim();

      const parts: Array<{ text?: string; inlineData?: { data: string; mimeType: string } }> = [{ text: fullPrompt }];
      if (referenceImageUrl) {
        const resolved = resolveLocalAssetOrMedia(referenceImageUrl);
        if (resolved) {
          parts.push({
            inlineData: {
              data: resolved.buffer.toString('base64'),
              mimeType: resolved.mimeType,
            },
          });
        }
      }

      const stream = await ai.models.generateContentStream({
        model: 'lyria-3-clip-preview',
        contents: parts.length === 1 ? fullPrompt : { parts },
      });

      const chunks: Buffer[] = [];
      let lyrics = '';
      let mimeType = 'audio/mpeg';

      for await (const chunk of stream) {
        for (const part of chunk.candidates?.[0]?.content?.parts ?? []) {
          if (part.inlineData?.data) {
            if (chunks.length === 0 && part.inlineData.mimeType) {
              mimeType = part.inlineData.mimeType;
            }
            chunks.push(Buffer.from(part.inlineData.data, 'base64'));
          }
          if (part.text) {
            lyrics += part.text;
          }
        }
      }

      if (chunks.length === 0) {
        throw new Error('Lyria returned no audio chunks.');
      }

      const saved = saveMediaBuffer(Buffer.concat(chunks), mimeType, mode === 'sfx' ? 'sfx_raw' : 'bgm');
      let finalUrl = saved.url;
      let finalDuration = 30;

      if (mode === 'sfx') {
        const trimmed = await trimAudioClip(saved.filePath, Number(sfxDuration) || 6);
        finalUrl = trimmed.url;
        finalDuration = Math.max(1, Math.min(30, Number(sfxDuration) || 6));
      }

      res.json({
        audioUrl: finalUrl,
        mimeType: 'audio/mpeg',
        lyrics: lyrics.trim(),
        duration: finalDuration,
        model: 'lyria-3-clip-preview',
      });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // Automatic Subtitles & Audio Transcription (gemini-3.5-transcribe)
  app.post('/api/ai/transcribe', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { audioUrl } = req.body ?? {};
      if (typeof audioUrl !== 'string' || !audioUrl.trim()) {
        res.status(400).json({ error: 'An audio URL is required to transcribe subtitles.' });
        return;
      }

      const resolved = resolveLocalAssetOrMedia(audioUrl);
      if (!resolved) {
        res.status(404).json({ error: 'Audio file not found on server.' });
        return;
      }

      const ai = getAiClient();
      const response = await ai.models.generateContent({
        model: 'gemini-3.5-transcribe',
        contents: {
          parts: [
            {
              inlineData: {
                mimeType: resolved.mimeType,
                data: resolved.buffer.toString('base64'),
              },
            },
            {
              text: 'Transcribe this audio accurately with clean punctuation suitable for video subtitles.',
            },
          ],
        },
      });

      res.json({
        transcript: (response.text ?? '').trim(),
        model: 'gemini-3.5-transcribe',
      });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // Lip-Sync Generation (Experimental via Omni Flash video editing with audio/dialogue reference)
  app.post('/api/ai/lipsync', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { videoUrl, dialogueText, characterName } = req.body ?? {};
      if (typeof videoUrl !== 'string' || !videoUrl.trim() || typeof dialogueText !== 'string' || !dialogueText.trim()) {
        res.status(400).json({ error: 'Both a video clip and spoken dialogue text are required for lip-sync.' });
        return;
      }

      const resolved = resolveLocalAssetOrMedia(videoUrl);
      if (!resolved) {
        res.status(404).json({ error: 'Source video clip not found.' });
        return;
      }

      const ai = getAiClient();
      const interaction = await ai.interactions.create(
        {
          model: 'gemini-omni-1.2-flash',
          input: [
            {
              type: 'video',
              mime_type: resolved.mimeType,
              data: resolved.buffer.toString('base64'),
            },
            {
              type: 'text',
              text: `Synchronize ${characterName ? `${characterName}'s` : 'the speaking character’s'} lip movements and natural facial expressions cleanly to speak this exact dialogue: "${dialogueText.trim()}". Keep lighting, background, and identity identical.`,
            },
          ],
          background: false,
          store: false,
          stream: false,
          response_format: { type: 'video' },
        } as never,
        { timeout: 300000 }
      );

      const videoPart = interaction.output_video;
      if (!videoPart?.data) {
        throw new Error('Lip-sync pass returned no video output.');
      }
      const saved = saveMediaBuffer(Buffer.from(videoPart.data, 'base64'), videoPart.mime_type || 'video/mp4', 'lipsync');
      res.json({ videoUrl: saved.url, model: 'gemini-omni-1.2-flash' });
    } catch (err) {
      const normalized = normalizeGeminiError(err);
      res.status(normalized.status).json({
        error: normalized.message,
        code: normalized.code,
        requiresPaidKey: normalized.requiresPaidKey,
      });
    }
  });

  // Export Multi-Scene Timeline to Final MP4
  app.post('/api/video/export', requireAuth, async (req: AuthenticatedRequest, res) => {
    try {
      const { clips, audioTracks = [], aspectRatio = '16:9', resolution = '720p', fps = 24 } = req.body ?? {};
      if (!Array.isArray(clips) || clips.length === 0) {
        res.status(400).json({ error: 'At least one generated scene video clip is required to export MP4.' });
        return;
      }
      const result = await exportTimelineToMp4({
        clips,
        audioTracks: Array.isArray(audioTracks) ? audioTracks : [],
        aspectRatio,
        resolution,
        fps: Number(fps) || 24,
      });
      res.json(result);
    } catch (err) {
      const message = err instanceof Error ? err.message : 'MP4 export failed.';
      res.status(500).json({ error: message });
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(3000, '0.0.0.0', () => {
    console.log('Auteur Studio server running on http://0.0.0.0:3000');
  });
}

startServer().catch((err) => {
  console.error('Fatal server error:', err);
  process.exit(1);
});
