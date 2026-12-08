export type StudioTab =
  | 'video'
  | 'scenes'
  | 'characters'
  | 'images'
  | 'audio'
  | 'story'
  | 'editor'
  | 'library'
  | 'admin';

export type AspectRatio = '16:9' | '9:16' | '1:1' | '4:3';
export type VideoResolution = '720p' | '1080p' | '4k';
export type VideoFps = 24 | 30 | 60;
export type LookType = 'realistic' | 'animated';

export interface UserProfile {
  uid: string;
  email: string;
  displayName: string;
  role: 'creator' | 'admin';
  plan: 'starter' | 'pro' | 'studio';
  credits: number;
  dailyLimit: number;
  totalGenerations: number;
  status: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Folder {
  id: string;
  ownerId: string;
  name: string;
  color: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Project {
  id: string;
  ownerId: string;
  folderId: string;
  name: string;
  description: string;
  aspectRatio: AspectRatio;
  resolution: VideoResolution;
  fps: VideoFps;
  defaultDuration: number;
  visualStyle: string;
  status: 'draft' | 'in_production' | 'completed';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Scene {
  id: string;
  projectId: string;
  ownerId: string;
  orderIndex: number;
  title: string;
  mode: string;
  prompt: string;
  duration: number;
  aspectRatio: AspectRatio;
  resolution: VideoResolution;
  fps: VideoFps;
  quality: string;
  cameraMovement: string;
  cameraAngle: string;
  lighting: string;
  visualStyle: string;
  motionIntensity: string;
  background: string;
  colorGrading: string;
  lookType: LookType;
  characterIds: string[];
  referenceImageUrl: string;
  videoUrl: string;
  thumbnailUrl: string;
  audioUrl: string;
  dialogueText: string;
  subtitleText: string;
  interactionId: string;
  status: 'draft' | 'generating' | 'ready' | 'failed';
  errorMessage: string;
  providerId: string;
  creditCost: number;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface Character {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  faceDetails: string;
  hairstyle: string;
  clothes: string;
  bodyShape: string;
  appearanceNotes: string;
  referenceImageUrl: string;
  voicePreset: string;
  voiceLanguage: string;
  voiceStyle: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface MediaAsset {
  id: string;
  ownerId: string;
  projectId: string;
  type: 'image' | 'video' | 'audio' | 'music' | 'sfx';
  title: string;
  prompt: string;
  style: string;
  url: string;
  mimeType: string;
  duration: number;
  aspectRatio: string;
  provider: string;
  createdAt?: unknown;
}

export interface GenerationJob {
  id: string;
  ownerId: string;
  projectId: string;
  type: 'video' | 'image' | 'audio' | 'music' | 'story' | 'transcribe' | 'lipsync';
  provider: string;
  model: string;
  prompt: string;
  status: 'queued' | 'processing' | 'completed' | 'failed';
  creditCost: number;
  errorMessage: string;
  outputUrl: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface AdminConfig {
  id: string;
  defaultVideoDuration: number;
  maxSceneDuration: number;
  defaultProvider: string;
  videoCostPerGen: number;
  imageCostPerGen: number;
  audioCostPerGen: number;
  musicCostPerGen: number;
  storyCostPerGen: number;
  starterCredits: number;
  proCredits: number;
  studioCredits: number;
  maintenanceMode: boolean;
  updatedBy: string;
  updatedAt?: unknown;
}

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

export interface StoryPackage {
  title: string;
  logline: string;
  fullStory: string;
  bgmSuggestion: string;
  sfxSuggestions: string[];
  characters: Array<{
    name: string;
    description: string;
    faceDetails: string;
    hairstyle: string;
    clothes: string;
    bodyShape: string;
    voiceStyle: string;
  }>;
  scenes: Array<{
    title: string;
    duration: number;
    mode: string;
    imagePrompt: string;
    videoPrompt: string;
    cameraMovement: string;
    cameraAngle: string;
    lighting: string;
    visualStyle: string;
    narratorVoiceover: string;
    dialogueText: string;
    sfxSuggestion: string;
  }>;
}

export const FIELD_LIMITS = {
  NAME: 140,
  DESCRIPTION: 1000,
  PROMPT: 3000,
  CHAR_NAME: 100,
  CHAR_DESC: 1200,
  TEXT_SHORT: 300,
  TEXT_MED: 500,
  TITLE: 160,
} as const;

export const VIDEO_MODES = [
  'Text to Video',
  'Image to Video',
  'Image + Text to Video',
  'Reference Image to Video',
  'Character-based Video',
  'Cinematic Video',
  'Animation Video',
  'Realistic Video',
  'Cartoon Video',
  'Horror Video',
  'Comedy Video',
  'Motivational Video',
  'Educational Video',
  'Product Advertisement',
  'Music Video',
  'Custom Video',
] as const;

export const CAMERA_MOVEMENTS = [
  'Static Locked',
  'Smooth Tracking',
  'Slow Dolly In',
  'Slow Dolly Out',
  'Orbital Pan',
  'Steadicam Follow',
  'Aerial Drone Sweep',
  'Handheld Documentary',
  'Whip Pan',
  'Crane Rise',
] as const;

export const CAMERA_ANGLES = [
  'Eye Level',
  'Low Angle Hero',
  'High Angle Overview',
  'Close-Up Portrait',
  'Extreme Close-Up',
  'Wide Establishing',
  'Over the Shoulder',
  'Dutch Tilt',
] as const;

export const LIGHTING_PRESETS = [
  'Cinematic Volumetric',
  'Golden Hour Natural',
  'Chiaroscuro Noir',
  'Soft Studio Diffused',
  'Moonlit Cold Night',
  'Dramatic Rim Light',
  'High-Key Commercial',
  'Moody Candlelight',
] as const;

export const VISUAL_STYLES = [
  'Cinematic',
  'Photorealistic',
  '3D Cartoon',
  'Original 3D Animation',
  'Anime',
  'Realistic Cinematic',
  'Product Photography',
  'Documentary Film',
  'Dark Horror',
  'Vintage 35mm',
] as const;

export const COLOR_GRADINGS = [
  'Film Neutral',
  'Teal & Amber Cinema',
  'High Contrast Noir',
  'Warm Analog Film',
  'Desaturated Thriller',
  'Vibrant Commercial',
  'Cool Steel Sci-Fi',
] as const;

export const MOTION_INTENSITIES = ['Subtle', 'Balanced', 'Dynamic', 'High Action'] as const;
export const VIDEO_QUALITIES = ['Standard', 'High', 'Master'] as const;

export const VOICE_PRESETS = [
  { id: 'Charon', label: 'Charon — Deep Male Narrator' },
  { id: 'Kore', label: 'Kore — Clear Female Narrator' },
  { id: 'Fenrir', label: 'Fenrir — Dramatic / Horror Bass' },
  { id: 'Puck', label: 'Puck — Energetic / Motivational' },
  { id: 'Zephyr', label: 'Zephyr — Warm Conversational' },
] as const;

export const VOICE_LANGUAGES = [
  'Hindi',
  'English',
  'Spanish',
  'French',
  'German',
  'Japanese',
  'Korean',
  'Arabic',
  'Portuguese',
  'Tamil',
  'Bengali',
] as const;

export const VOICE_STYLES = [
  'Deep Male Narrator',
  'Female Narrator',
  'Emotional & Intimate',
  'Horror & Suspense Narrator',
  'Motivational Keynote',
  'Documentary Calm',
  'Character Dialogue',
] as const;

export const STARTER_VISUAL_PRESETS = [
  {
    id: 'preset_noir',
    title: 'Midnight Cobblestone Noir',
    mode: 'Cinematic Video',
    visualStyle: 'Realistic Cinematic',
    aspectRatio: '16:9' as AspectRatio,
    imageUrl: '/src/assets/images/preset_cinematic_noir_1796739340802.jpg',
    prompt: 'Slow steadicam tracking shot following a trench-coated traveler walking down a rain-slicked midnight cobblestone street lit by warm amber streetlamps, subtle mist rising from the stones.',
  },
  {
    id: 'preset_inventor',
    title: 'Mira — Aerospace Inventor',
    mode: 'Character-based Video',
    visualStyle: 'Original 3D Animation',
    aspectRatio: '1:1' as AspectRatio,
    imageUrl: '/src/assets/images/preset_3d_character_1796739341344.jpg',
    prompt: 'Animated close-up of Mira adjusting her brass goggles in her workshop, warm tungsten desk lamp illuminating blueprints behind her, expressive smile and natural micro-movements.',
  },
  {
    id: 'preset_watch',
    title: 'Obsidian Chronograph Spot',
    mode: 'Product Advertisement',
    visualStyle: 'Product Photography',
    aspectRatio: '16:9' as AspectRatio,
    imageUrl: '/src/assets/images/preset_product_luxury_1796739340853.jpg',
    prompt: 'Macro orbital camera glide around a matte black mechanical watch resting on wet basalt rock, crisp specular rim lighting catching water droplets and brushed steel.',
  },
  {
    id: 'preset_observatory',
    title: 'Coastal Twilight Observatory',
    mode: 'Text to Video',
    visualStyle: 'Cinematic',
    aspectRatio: '16:9' as AspectRatio,
    imageUrl: '/src/assets/images/preset_scifi_horizon_1796739341240.jpg',
    prompt: 'Wide aerial drone sweep toward a glass architectural observatory perched on misty coastal cliffs at twilight as warm interior lights glow against cool indigo waves.',
  },
] as const;
