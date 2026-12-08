import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { PendingConfirmation } from '../components/ConfirmGenerationModal';
import { apiRequest } from '../lib/apiClient';
import { auth, db, googleProvider, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AdminConfig,
  Character,
  FIELD_LIMITS,
  Folder,
  GenerationJob,
  MediaAsset,
  Project,
  ProviderInfo,
  Scene,
  StudioTab,
  UserProfile,
} from '../types/studio';

const DEFAULT_ADMIN_CONFIG: AdminConfig = {
  id: 'global',
  defaultVideoDuration: 20,
  maxSceneDuration: 20,
  defaultProvider: 'gemini-omni',
  videoCostPerGen: 25,
  imageCostPerGen: 5,
  audioCostPerGen: 3,
  musicCostPerGen: 8,
  storyCostPerGen: 2,
  starterCredits: 250,
  proCredits: 2000,
  studioCredits: 10000,
  maintenanceMode: false,
  updatedBy: 'system',
};

function makeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 16);
  return `${prefix}_${rand}`;
}

function clampStr(val: string | undefined, max: number): string {
  return (val || '').trim().slice(0, max);
}

interface StudioContextValue {
  user: User | null;
  authReady: boolean;
  profile: UserProfile | null;
  isAdmin: boolean;
  activeTab: StudioTab;
  setActiveTab: (tab: StudioTab) => void;
  projects: Project[];
  activeProject: Project | null;
  setActiveProjectId: (id: string) => void;
  scenes: Scene[];
  folders: Folder[];
  characters: Character[];
  mediaAssets: MediaAsset[];
  jobs: GenerationJob[];
  providers: ProviderInfo[];
  adminConfig: AdminConfig;
  refreshProviders: () => Promise<void>;
  signingIn: boolean;
  signIn: () => Promise<void>;
  logout: () => Promise<void>;
  createProject: (input: Partial<Project>) => Promise<Project | null>;
  updateProject: (projectId: string, patch: Partial<Project>) => Promise<void>;
  deleteProject: (projectId: string) => Promise<void>;
  createFolder: (name: string, color?: string) => Promise<void>;
  deleteFolder: (folderId: string) => Promise<void>;
  createScene: (projectId: string, input: Partial<Scene>) => Promise<Scene | null>;
  updateScene: (projectId: string, sceneId: string, patch: Partial<Scene>) => Promise<void>;
  deleteScene: (projectId: string, sceneId: string) => Promise<void>;
  reorderScenes: (projectId: string, orderedIds: string[]) => Promise<void>;
  createCharacter: (input: Partial<Character>) => Promise<Character | null>;
  updateCharacter: (characterId: string, patch: Partial<Character>) => Promise<void>;
  deleteCharacter: (characterId: string) => Promise<void>;
  saveMediaAsset: (input: Omit<MediaAsset, 'id' | 'ownerId' | 'createdAt'>) => Promise<MediaAsset | null>;
  deleteMediaAsset: (assetId: string) => Promise<void>;
  logGenerationJob: (input: Omit<GenerationJob, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>) => Promise<string | null>;
  updateGenerationJob: (jobId: string, patch: Partial<GenerationJob>) => Promise<void>;
  deductCredits: (cost: number) => Promise<void>;
  requestConfirmation: (pending: PendingConfirmation) => void;
  pendingConfirmation: PendingConfirmation | null;
  confirming: boolean;
  cancelConfirmation: () => void;
  executeConfirmation: () => Promise<void>;
  bannerMessage: { type: 'error' | 'success' | 'info'; text: string } | null;
  setBannerMessage: (msg: { type: 'error' | 'success' | 'info'; text: string } | null) => void;
  // Transfer state between studios (e.g. Image -> Video, Story -> Scenes)
  videoDraftImage: string;
  setVideoDraftImage: (url: string) => void;
  videoDraftPrompt: string;
  setVideoDraftPrompt: (prompt: string) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [hasAdminDoc, setHasAdminDoc] = useState(false);
  const [activeTab, setActiveTab] = useState<StudioTab>('video');

  const [projects, setProjects] = useState<Project[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string>('');
  const [scenes, setScenes] = useState<Scene[]>([]);
  const [folders, setFolders] = useState<Folder[]>([]);
  const [characters, setCharacters] = useState<Character[]>([]);
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [jobs, setJobs] = useState<GenerationJob[]>([]);
  const [providers, setProviders] = useState<ProviderInfo[]>([]);
  const [adminConfig, setAdminConfig] = useState<AdminConfig>(DEFAULT_ADMIN_CONFIG);

  const [pendingConfirmation, setPendingConfirmation] = useState<PendingConfirmation | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const signInInFlightRef = useRef(false);
  const [bannerMessage, setBannerMessage] = useState<{ type: 'error' | 'success' | 'info'; text: string } | null>(null);
  const [videoDraftImage, setVideoDraftImage] = useState('');
  const [videoDraftPrompt, setVideoDraftPrompt] = useState('');

  const isAdmin = useMemo(() => {
    if (!user) return false;
    return (
      hasAdminDoc ||
      profile?.role === 'admin' ||
      (user.emailVerified && user.email === 'kinnubuggu1825@gmail.com')
    );
  }, [user, hasAdminDoc, profile?.role]);

  const refreshProviders = useCallback(async () => {
    if (!auth.currentUser) return;
    try {
      const res = await apiRequest<{ providers: ProviderInfo[] }>('/api/providers');
      setProviders(res.providers || []);
    } catch {
      // Ignore until auth finishes
    }
  }, []);

  // Auth listener & User Profile bootstrap
  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      setAuthReady(true);

      if (!firebaseUser) {
        setProfile(null);
        setHasAdminDoc(false);
        setProjects([]);
        setScenes([]);
        setFolders([]);
        setCharacters([]);
        setMediaAssets([]);
        setJobs([]);
        setProviders([]);
        return;
      }

      try {
        const userRef = doc(db, 'users', firebaseUser.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const newProfile: UserProfile = {
            uid: firebaseUser.uid,
            email: clampStr(firebaseUser.email || 'creator@studio.local', 254),
            displayName: clampStr(firebaseUser.displayName || 'Studio Creator', 120) || 'Studio Creator',
            role: 'creator',
            plan: 'starter',
            credits: 250,
            dailyLimit: 50,
            totalGenerations: 0,
            status: 'active',
          };
          await setDoc(userRef, {
            ...newProfile,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        }
        const adminSnap = await getDoc(doc(db, 'admins', firebaseUser.uid));
        setHasAdminDoc(adminSnap.exists());
      } catch (err) {
        console.error('Bootstrap profile error:', err);
      }
      refreshProviders();
    });
    return unsub;
  }, [refreshProviders]);

  // Live subscriptions for authenticated user
  useEffect(() => {
    if (!authReady || !user) return;
    const uid = user.uid;

    const unsubProfile = onSnapshot(
      doc(db, 'users', uid),
      (snap) => {
        if (snap.exists()) {
          setProfile(snap.data() as UserProfile);
        }
      },
      (err) => handleFirestoreError(err, OperationType.GET, `users/${uid}`)
    );

    const unsubConfig = onSnapshot(
      doc(db, 'adminConfig', 'global'),
      (snap) => {
        if (snap.exists()) {
          setAdminConfig(snap.data() as AdminConfig);
        }
      },
      () => {
        // Fallback to default config if not created yet
      }
    );

    const unsubFolders = onSnapshot(
      query(collection(db, 'folders'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setFolders(snap.docs.map((d) => d.data() as Folder));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'folders')
    );

    const unsubProjects = onSnapshot(
      query(collection(db, 'projects'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Project);
        setProjects(list);
        setActiveProjectId((prev) => {
          if (prev && list.some((p) => p.id === prev)) return prev;
          return list[0]?.id || '';
        });
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'projects')
    );

    const unsubCharacters = onSnapshot(
      query(collection(db, 'characters'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setCharacters(snap.docs.map((d) => d.data() as Character));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'characters')
    );

    const unsubMedia = onSnapshot(
      query(collection(db, 'mediaAssets'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setMediaAssets(snap.docs.map((d) => d.data() as MediaAsset));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'mediaAssets')
    );

    const unsubJobs = onSnapshot(
      query(collection(db, 'generationJobs'), where('ownerId', '==', uid), limit(50)),
      (snap) => {
        setJobs(snap.docs.map((d) => d.data() as GenerationJob));
      },
      (err) => handleFirestoreError(err, OperationType.LIST, 'generationJobs')
    );

    return () => {
      unsubProfile();
      unsubConfig();
      unsubFolders();
      unsubProjects();
      unsubCharacters();
      unsubMedia();
      unsubJobs();
    };
  }, [authReady, user]);

  // Subscribe to scenes of active project
  useEffect(() => {
    if (!authReady || !user || !activeProjectId) {
      setScenes([]);
      return;
    }
    const q = query(
      collection(db, 'projects', activeProjectId, 'scenes'),
      where('ownerId', '==', user.uid),
      limit(50)
    );
    const unsub = onSnapshot(
      q,
      (snap) => {
        const list = snap.docs.map((d) => d.data() as Scene);
        list.sort((a, b) => (a.orderIndex ?? 0) - (b.orderIndex ?? 0));
        setScenes(list);
      },
      (err) => handleFirestoreError(err, OperationType.LIST, `projects/${activeProjectId}/scenes`)
    );
    return unsub;
  }, [authReady, user, activeProjectId]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) || null,
    [projects, activeProjectId]
  );

  const signIn = useCallback(async () => {
    if (signInInFlightRef.current) return;
    signInInFlightRef.current = true;
    setSigningIn(true);
    setBannerMessage(null);
    try {
      await signInWithPopup(auth, googleProvider);
      setBannerMessage({ type: 'success', text: 'Signed in to Auteur Studio.' });
    } catch (err) {
      const code = (err as { code?: string })?.code;
      if (code === 'auth/cancelled-popup-request' || code === 'auth/popup-closed-by-user') {
        setBannerMessage({
          type: 'info',
          text: 'Sign-in window was closed before completing. Click Sign In to try again.',
        });
      } else if (code === 'auth/popup-blocked') {
        setBannerMessage({
          type: 'error',
          text: 'Your browser blocked the Google sign-in popup. Allow popups for this site and click Sign In again.',
        });
      } else {
        const msg = err instanceof Error ? err.message : 'Sign-in failed. Please try again.';
        setBannerMessage({ type: 'error', text: msg });
      }
    } finally {
      signInInFlightRef.current = false;
      setSigningIn(false);
    }
  }, []);

  const logout = useCallback(async () => {
    await signOut(auth);
    setBannerMessage(null);
  }, []);

  const createProject = useCallback(async (input: Partial<Project>): Promise<Project | null> => {
    if (!user) return null;
    const id = makeId('proj');
    const docData: Project = {
      id,
      ownerId: user.uid,
      folderId: clampStr(input.folderId || '', 128),
      name: clampStr(input.name || 'Untitled Film Project', FIELD_LIMITS.NAME) || 'Untitled Film Project',
      description: clampStr(input.description || '', FIELD_LIMITS.DESCRIPTION),
      aspectRatio: input.aspectRatio || '16:9',
      resolution: input.resolution || '720p',
      fps: input.fps || 24,
      defaultDuration: Math.max(3, Math.min(20, Math.round(input.defaultDuration ?? 20))),
      visualStyle: clampStr(input.visualStyle || 'Cinematic', 80),
      status: input.status || 'draft',
    };
    try {
      await setDoc(doc(db, 'projects', id), {
        ...docData,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      setActiveProjectId(id);
      return docData;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projects/${id}`);
    }
  }, [user]);

  const updateProject = useCallback(async (projectId: string, patch: Partial<Project>) => {
    try {
      const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.folderId !== undefined) safePatch.folderId = clampStr(patch.folderId, 128);
      if (patch.name !== undefined) safePatch.name = clampStr(patch.name, FIELD_LIMITS.NAME) || 'Untitled';
      if (patch.description !== undefined) safePatch.description = clampStr(patch.description, FIELD_LIMITS.DESCRIPTION);
      if (patch.aspectRatio !== undefined) safePatch.aspectRatio = patch.aspectRatio;
      if (patch.resolution !== undefined) safePatch.resolution = patch.resolution;
      if (patch.fps !== undefined) safePatch.fps = patch.fps;
      if (patch.defaultDuration !== undefined) safePatch.defaultDuration = Math.max(3, Math.min(20, Math.round(patch.defaultDuration)));
      if (patch.visualStyle !== undefined) safePatch.visualStyle = clampStr(patch.visualStyle, 80);
      if (patch.status !== undefined) safePatch.status = patch.status;
      await updateDoc(doc(db, 'projects', projectId), safePatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}`);
    }
  }, []);

  const deleteProject = useCallback(async (projectId: string) => {
    try {
      await deleteDoc(doc(db, 'projects', projectId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}`);
    }
  }, []);

  const createFolder = useCallback(async (name: string, color = '#6366f1') => {
    if (!user) return;
    const id = makeId('fld');
    try {
      await setDoc(doc(db, 'folders', id), {
        id,
        ownerId: user.uid,
        name: clampStr(name, 80) || 'New Folder',
        color: clampStr(color, 32) || '#6366f1',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `folders/${id}`);
    }
  }, [user]);

  const deleteFolder = useCallback(async (folderId: string) => {
    try {
      await deleteDoc(doc(db, 'folders', folderId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `folders/${folderId}`);
    }
  }, []);

  const createScene = useCallback(async (projectId: string, input: Partial<Scene>): Promise<Scene | null> => {
    if (!user || !projectId) return null;
    const id = makeId('scn');
    const scene: Scene = {
      id,
      projectId,
      ownerId: user.uid,
      orderIndex: typeof input.orderIndex === 'number' ? input.orderIndex : scenes.length,
      title: clampStr(input.title || `Scene ${scenes.length + 1}`, FIELD_LIMITS.NAME) || `Scene ${scenes.length + 1}`,
      mode: clampStr(input.mode || 'Text to Video', 64),
      prompt: clampStr(input.prompt || '', FIELD_LIMITS.PROMPT),
      duration: Math.max(1, Math.min(20, Math.round(input.duration ?? 20))),
      aspectRatio: input.aspectRatio || '16:9',
      resolution: input.resolution || '720p',
      fps: input.fps || 24,
      quality: clampStr(input.quality || 'High', 40),
      cameraMovement: clampStr(input.cameraMovement || 'Smooth Tracking', 64),
      cameraAngle: clampStr(input.cameraAngle || 'Eye Level', 64),
      lighting: clampStr(input.lighting || 'Cinematic Volumetric', 64),
      visualStyle: clampStr(input.visualStyle || 'Cinematic', 64),
      motionIntensity: clampStr(input.motionIntensity || 'Balanced', 40),
      background: clampStr(input.background || '', 240),
      colorGrading: clampStr(input.colorGrading || 'Film Neutral', 64),
      lookType: input.lookType || 'realistic',
      characterIds: Array.isArray(input.characterIds) ? input.characterIds.slice(0, 6) : [],
      referenceImageUrl: clampStr(input.referenceImageUrl || '', 512),
      videoUrl: clampStr(input.videoUrl || '', 512),
      thumbnailUrl: clampStr(input.thumbnailUrl || '', 512),
      audioUrl: clampStr(input.audioUrl || '', 512),
      dialogueText: clampStr(input.dialogueText || '', 1500),
      subtitleText: clampStr(input.subtitleText || '', 1500),
      interactionId: clampStr(input.interactionId || '', 256),
      status: input.status || 'draft',
      errorMessage: clampStr(input.errorMessage || '', 600),
      providerId: clampStr(input.providerId || 'gemini-omni', 64),
      creditCost: Math.max(0, Math.round(input.creditCost ?? 0)),
    };
    try {
      await setDoc(doc(db, 'projects', projectId, 'scenes', id), {
        ...scene,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return scene;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `projects/${projectId}/scenes/${id}`);
    }
  }, [user, scenes.length]);

  const updateScene = useCallback(async (projectId: string, sceneId: string, patch: Partial<Scene>) => {
    try {
      const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const strFields: Array<[keyof Scene, number]> = [
        ['title', FIELD_LIMITS.NAME],
        ['mode', 64],
        ['prompt', FIELD_LIMITS.PROMPT],
        ['quality', 40],
        ['cameraMovement', 64],
        ['cameraAngle', 64],
        ['lighting', 64],
        ['visualStyle', 64],
        ['motionIntensity', 40],
        ['background', 240],
        ['colorGrading', 64],
        ['referenceImageUrl', 512],
        ['videoUrl', 512],
        ['thumbnailUrl', 512],
        ['audioUrl', 512],
        ['dialogueText', 1500],
        ['subtitleText', 1500],
        ['interactionId', 256],
        ['errorMessage', 600],
        ['providerId', 64],
      ];
      for (const [key, max] of strFields) {
        if (patch[key] !== undefined) {
          safePatch[key] = clampStr(String(patch[key]), max);
        }
      }
      if (patch.orderIndex !== undefined) safePatch.orderIndex = Math.max(0, Math.round(patch.orderIndex));
      if (patch.duration !== undefined) safePatch.duration = Math.max(1, Math.min(20, Math.round(patch.duration)));
      if (patch.aspectRatio !== undefined) safePatch.aspectRatio = patch.aspectRatio;
      if (patch.resolution !== undefined) safePatch.resolution = patch.resolution;
      if (patch.fps !== undefined) safePatch.fps = patch.fps;
      if (patch.lookType !== undefined) safePatch.lookType = patch.lookType;
      if (patch.characterIds !== undefined) safePatch.characterIds = patch.characterIds.slice(0, 6);
      if (patch.status !== undefined) safePatch.status = patch.status;
      if (patch.creditCost !== undefined) safePatch.creditCost = Math.max(0, Math.round(patch.creditCost));

      await updateDoc(doc(db, 'projects', projectId, 'scenes', sceneId), safePatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `projects/${projectId}/scenes/${sceneId}`);
    }
  }, []);

  const deleteScene = useCallback(async (projectId: string, sceneId: string) => {
    try {
      await deleteDoc(doc(db, 'projects', projectId, 'scenes', sceneId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `projects/${projectId}/scenes/${sceneId}`);
    }
  }, []);

  const reorderScenes = useCallback(async (projectId: string, orderedIds: string[]) => {
    for (let i = 0; i < orderedIds.length; i++) {
      await updateScene(projectId, orderedIds[i], { orderIndex: i });
    }
  }, [updateScene]);

  const createCharacter = useCallback(async (input: Partial<Character>): Promise<Character | null> => {
    if (!user) return null;
    const id = makeId('char');
    const charDoc: Character = {
      id,
      ownerId: user.uid,
      name: clampStr(input.name || 'Unnamed Character', FIELD_LIMITS.CHAR_NAME) || 'Unnamed Character',
      description: clampStr(input.description || '', FIELD_LIMITS.CHAR_DESC),
      faceDetails: clampStr(input.faceDetails || '', 500),
      hairstyle: clampStr(input.hairstyle || '', 300),
      clothes: clampStr(input.clothes || '', 500),
      bodyShape: clampStr(input.bodyShape || '', 300),
      appearanceNotes: clampStr(input.appearanceNotes || '', 600),
      referenceImageUrl: clampStr(input.referenceImageUrl || '', 512),
      voicePreset: clampStr(input.voicePreset || 'Charon', 64),
      voiceLanguage: clampStr(input.voiceLanguage || 'English', 40),
      voiceStyle: clampStr(input.voiceStyle || 'Character Dialogue', 200),
    };
    try {
      await setDoc(doc(db, 'characters', id), {
        ...charDoc,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return charDoc;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `characters/${id}`);
    }
  }, [user]);

  const updateCharacter = useCallback(async (characterId: string, patch: Partial<Character>) => {
    try {
      const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      const fields: Array<[keyof Character, number]> = [
        ['name', FIELD_LIMITS.CHAR_NAME],
        ['description', FIELD_LIMITS.CHAR_DESC],
        ['faceDetails', 500],
        ['hairstyle', 300],
        ['clothes', 500],
        ['bodyShape', 300],
        ['appearanceNotes', 600],
        ['referenceImageUrl', 512],
        ['voicePreset', 64],
        ['voiceLanguage', 40],
        ['voiceStyle', 200],
      ];
      for (const [k, max] of fields) {
        if (patch[k] !== undefined) safePatch[k] = clampStr(String(patch[k]), max);
      }
      await updateDoc(doc(db, 'characters', characterId), safePatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `characters/${characterId}`);
    }
  }, []);

  const deleteCharacter = useCallback(async (characterId: string) => {
    try {
      await deleteDoc(doc(db, 'characters', characterId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `characters/${characterId}`);
    }
  }, []);

  const saveMediaAsset = useCallback(async (
    input: Omit<MediaAsset, 'id' | 'ownerId' | 'createdAt'>
  ): Promise<MediaAsset | null> => {
    if (!user) return null;
    const id = makeId('ast');
    const asset: MediaAsset = {
      id,
      ownerId: user.uid,
      projectId: clampStr(input.projectId, 128),
      type: input.type,
      title: clampStr(input.title || 'Studio Asset', FIELD_LIMITS.TITLE) || 'Studio Asset',
      prompt: clampStr(input.prompt, 2500),
      style: clampStr(input.style, 100),
      url: clampStr(input.url, 512),
      mimeType: clampStr(input.mimeType, 80),
      duration: Math.max(0, Math.min(3600, Number(input.duration) || 0)),
      aspectRatio: clampStr(input.aspectRatio, 20),
      provider: clampStr(input.provider, 80),
    };
    try {
      await setDoc(doc(db, 'mediaAssets', id), {
        ...asset,
        createdAt: serverTimestamp(),
      });
      return asset;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `mediaAssets/${id}`);
    }
  }, [user]);

  const deleteMediaAsset = useCallback(async (assetId: string) => {
    try {
      await deleteDoc(doc(db, 'mediaAssets', assetId));
    } catch (err) {
      handleFirestoreError(err, OperationType.DELETE, `mediaAssets/${assetId}`);
    }
  }, []);

  const logGenerationJob = useCallback(async (
    input: Omit<GenerationJob, 'id' | 'ownerId' | 'createdAt' | 'updatedAt'>
  ): Promise<string | null> => {
    if (!user) return null;
    const id = makeId('job');
    try {
      await setDoc(doc(db, 'generationJobs', id), {
        id,
        ownerId: user.uid,
        projectId: clampStr(input.projectId, 128),
        type: input.type,
        provider: clampStr(input.provider, 80),
        model: clampStr(input.model, 120),
        prompt: clampStr(input.prompt, 2000),
        status: input.status,
        creditCost: Math.max(0, Math.round(input.creditCost)),
        errorMessage: clampStr(input.errorMessage, 800),
        outputUrl: clampStr(input.outputUrl, 512),
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      return id;
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `generationJobs/${id}`);
    }
  }, [user]);

  const updateGenerationJob = useCallback(async (jobId: string, patch: Partial<GenerationJob>) => {
    try {
      const safePatch: Record<string, unknown> = { updatedAt: serverTimestamp() };
      if (patch.status !== undefined) safePatch.status = patch.status;
      if (patch.errorMessage !== undefined) safePatch.errorMessage = clampStr(patch.errorMessage, 800);
      if (patch.outputUrl !== undefined) safePatch.outputUrl = clampStr(patch.outputUrl, 512);
      await updateDoc(doc(db, 'generationJobs', jobId), safePatch);
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `generationJobs/${jobId}`);
    }
  }, []);

  const deductCredits = useCallback(async (cost: number) => {
    if (!user || !profile || cost <= 0) return;
    const nextCredits = Math.max(0, profile.credits - Math.round(cost));
    try {
      await updateDoc(doc(db, 'users', user.uid), {
        credits: nextCredits,
        totalGenerations: (profile.totalGenerations || 0) + 1,
        updatedAt: serverTimestamp(),
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.UPDATE, `users/${user.uid}`);
    }
  }, [user, profile]);

  const requestConfirmation = useCallback((pending: PendingConfirmation) => {
    if (adminConfig.maintenanceMode && !isAdmin) {
      setBannerMessage({
        type: 'error',
        text: 'Studio generation is temporarily paused for maintenance by the administrator.',
      });
      return;
    }
    setPendingConfirmation(pending);
  }, [adminConfig.maintenanceMode, isAdmin]);

  const cancelConfirmation = useCallback(() => {
    if (!confirming) setPendingConfirmation(null);
  }, [confirming]);

  const executeConfirmation = useCallback(async () => {
    if (!pendingConfirmation) return;
    setConfirming(true);
    try {
      const fn = pendingConfirmation.onConfirm;
      setPendingConfirmation(null);
      await fn();
    } finally {
      setConfirming(false);
    }
  }, [pendingConfirmation]);

  const value: StudioContextValue = {
    user,
    authReady,
    profile,
    isAdmin,
    activeTab,
    setActiveTab,
    projects,
    activeProject,
    setActiveProjectId,
    scenes,
    folders,
    characters,
    mediaAssets,
    jobs,
    providers,
    adminConfig,
    refreshProviders,
    signingIn,
    signIn,
    logout,
    createProject,
    updateProject,
    deleteProject,
    createFolder,
    deleteFolder,
    createScene,
    updateScene,
    deleteScene,
    reorderScenes,
    createCharacter,
    updateCharacter,
    deleteCharacter,
    saveMediaAsset,
    deleteMediaAsset,
    logGenerationJob,
    updateGenerationJob,
    deductCredits,
    requestConfirmation,
    pendingConfirmation,
    confirming,
    cancelConfirmation,
    executeConfirmation,
    bannerMessage,
    setBannerMessage,
    videoDraftImage,
    setVideoDraftImage,
    videoDraftPrompt,
    setVideoDraftPrompt,
  };

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) throw new Error('useStudio must be used inside StudioProvider');
  return ctx;
}
