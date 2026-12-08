import { getGeminiApiKey } from './geminiClient.js';

export interface ProviderInfo {
  id: string;
  name: string;
  category: 'video' | 'image' | 'audio' | 'story';
  model: string;
  configured: boolean;
  requiresPaidKey: boolean;
  maxSceneDurationSec: number;
  supportedAspectRatios: string[];
  supportedResolutions: string[];
  supportedFps: number[];
  supportsReferenceImages: boolean;
  supportsExtension: boolean;
  envVarName: string;
  description: string;
}

export function getRegisteredProviders(): ProviderInfo[] {
  const hasGemini = Boolean(getGeminiApiKey());
  const hasRunway = Boolean(process.env.RUNWAY_API_KEY?.trim());
  const hasKling = Boolean(process.env.KLING_API_KEY?.trim());
  const hasElevenLabs = Boolean(process.env.ELEVENLABS_API_KEY?.trim());

  return [
    {
      id: 'gemini-omni',
      name: 'Gemini Omni Flash (Veo Engine)',
      category: 'video',
      model: 'gemini-omni-1.2-flash',
      configured: hasGemini,
      requiresPaidKey: true,
      maxSceneDurationSec: 20, // Up to 15s native + seamless extension to 20s
      supportedAspectRatios: ['16:9', '9:16'],
      supportedResolutions: ['720p', '1080p', '4k'],
      supportedFps: [24, 30],
      supportsReferenceImages: true,
      supportsExtension: true,
      envVarName: 'GEMINI_API_KEY',
      description: 'Primary multimodal video generation, storyboard character reference, video editing, and 20s scene extension.',
    },
    {
      id: 'gemini-image',
      name: 'Nano Banana Image Studio',
      category: 'image',
      model: 'gemini-3.1-flash-lite-image',
      configured: hasGemini,
      requiresPaidKey: true,
      maxSceneDurationSec: 0,
      supportedAspectRatios: ['1:1', '3:4', '4:3', '9:16', '16:9'],
      supportedResolutions: ['1K', '2K', '4K'],
      supportedFps: [],
      supportsReferenceImages: true,
      supportsExtension: false,
      envVarName: 'GEMINI_API_KEY',
      description: 'Text-to-image, character portraits, style transfer, and image editing.',
    },
    {
      id: 'gemini-tts',
      name: 'Gemini Neural Voice & Dubbing',
      category: 'audio',
      model: 'gemini-3.8-flash-tts',
      configured: hasGemini,
      requiresPaidKey: false,
      maxSceneDurationSec: 0,
      supportedAspectRatios: [],
      supportedResolutions: [],
      supportedFps: [],
      supportsReferenceImages: false,
      supportsExtension: false,
      envVarName: 'GEMINI_API_KEY',
      description: 'Multi-language voiceovers (Hindi, English, etc.), character voices, and dual-speaker dialogue.',
    },
    {
      id: 'gemini-lyria',
      name: 'Lyria Score & SFX Engine',
      category: 'audio',
      model: 'lyria-3-clip-preview',
      configured: hasGemini,
      requiresPaidKey: true,
      maxSceneDurationSec: 30,
      supportedAspectRatios: [],
      supportedResolutions: [],
      supportedFps: [],
      supportsReferenceImages: true,
      supportsExtension: false,
      envVarName: 'GEMINI_API_KEY',
      description: 'Original 30s background scores and cinematic sound design.',
    },
    {
      id: 'gemini-story',
      name: 'Gemini Story Director',
      category: 'story',
      model: 'gemini-4-hydrogen',
      configured: hasGemini,
      requiresPaidKey: false,
      maxSceneDurationSec: 0,
      supportedAspectRatios: [],
      supportedResolutions: [],
      supportedFps: [],
      supportsReferenceImages: false,
      supportsExtension: false,
      envVarName: 'GEMINI_API_KEY',
      description: 'Complete scripts, scene breakdowns, character sheets, and audio direction.',
    },
    {
      id: 'runway-gen',
      name: 'Runway External Connector',
      category: 'video',
      model: 'gen4_turbo',
      configured: hasRunway,
      requiresPaidKey: true,
      maxSceneDurationSec: 10,
      supportedAspectRatios: ['16:9', '9:16', '1:1'],
      supportedResolutions: ['720p', '1080p'],
      supportedFps: [24],
      supportsReferenceImages: true,
      supportsExtension: false,
      envVarName: 'RUNWAY_API_KEY',
      description: 'Optional external video adapter configured via RUNWAY_API_KEY secret.',
    },
    {
      id: 'kling-pro',
      name: 'Kling External Connector',
      category: 'video',
      model: 'kling-v2-master',
      configured: hasKling,
      requiresPaidKey: true,
      maxSceneDurationSec: 10,
      supportedAspectRatios: ['16:9', '9:16', '1:1'],
      supportedResolutions: ['720p', '1080p'],
      supportedFps: [24, 30],
      supportsReferenceImages: true,
      supportsExtension: true,
      envVarName: 'KLING_API_KEY',
      description: 'Optional external video adapter configured via KLING_API_KEY secret.',
    },
    {
      id: 'elevenlabs-voice',
      name: 'ElevenLabs External Connector',
      category: 'audio',
      model: 'eleven_multilingual_v2',
      configured: hasElevenLabs,
      requiresPaidKey: true,
      maxSceneDurationSec: 0,
      supportedAspectRatios: [],
      supportedResolutions: [],
      supportedFps: [],
      supportsReferenceImages: false,
      supportsExtension: false,
      envVarName: 'ELEVENLABS_API_KEY',
      description: 'Optional external voice synthesis configured via ELEVENLABS_API_KEY secret.',
    },
  ];
}
