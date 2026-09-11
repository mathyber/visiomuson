import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { useParams, useNavigate, useLocation, useBlocker, type BlockerFunction } from 'react-router-dom';
import { AudioSourceManager } from './audio/AudioSourceManager.js';
import { isSupersededAudioLoad } from './audio/audioLoadAbort.js';
import { VisualizerEngine } from './visualizer/VisualizerEngine.js';
import { DEFAULT_TRANSFORM, type EffectTransform } from './visualizer/transform.js';
import { generatePreviewClip } from './offline/generatePreviewClip.js';
import { initPalettes } from './visualizer/palettes.js';
import type { AudioSourceType } from './audio/types.js';
import { useT } from './i18n/index.js';
import Sidebar from './components/Sidebar.js';
import LayersSidebar from './components/LayersSidebar.js';
import QuickEffectSections from './quickCreate/QuickEffectSections.js';
import CanvasArea, { parseRatio, type AspectRatio, type PreviewWidth } from './components/CanvasArea.js';
import { useAuth } from './auth/AuthContext.js';
import {
  api,
  type Project,
  type Layer,
  type GlobalAiEffect,
  type SavedAiEffect,
  type UserAudioListItem,
  type ProcessorChainFields,
  extractProcessorChainFields,
  projectAudioSelectionKey,
} from './api/client.js';
import { useToast } from './components/Toast.js';
import ProjectTopBarActions from './components/ProjectTopBarActions.js';
import { TopBarSlot } from './components/TopBarSlotContext.js';
import { useRenderStatus } from './components/RenderStatusContext.js';
import PlaybackPanels from './components/PlaybackPanels.js';
import SidebarToggle from './components/SidebarToggle.js';
import Loader from './components/Loader.js';
import LayerTemplatePickerModal from './components/LayerTemplatePickerModal.js';
import { usePersistentSidebarState } from './hooks/usePersistentSidebarState.js';
import { useEditorHotkeys } from './hooks/useEditorHotkeys.js';
import { useAudioFileDrop } from './hooks/useAudioFileDrop.js';
import { useProjectRouting } from './hooks/useProjectRouting.js';
import { useInlineImageUpload } from './hooks/useInlineImageUpload.js';
import { useRenderAndRecording } from './hooks/useRenderAndRecording.js';
import { useVisualHistory, type VisualSnapshot } from './hooks/useVisualHistory.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BACKGROUND_COLOR, DEFAULT_CROSSING_CONFIG, DEFAULT_CROSSING_DETECTORS } from '@shared/audioDefaults.js';
import type { CrossingConfig } from '@shared/audioDefaults.js';
import {
  type ExportResolution,
  type RecordFps,
  type RecordQuality,
} from './render/exportOptions.js';
import { createCustomCodeEffectLayer, createDefaultSpectrumLayer, createGlobalAiEffectLayer, createLayerByType, createSavedAiEffectLayer, isUntouchedDefaultLayerSet, type LayerKind } from './layers/layerFactories.js';
import type { EffectName } from '@shared/effects/registry.js';
import type { SpectrumStyle } from '@shared/spectrum/registry.js';
import { resolveGeneratorType } from '@shared/modules/resolveGeneratorType.js';
import { ensureProcessorEnabled } from '@shared/modules/resolveProcessorChain.js';
import type { ThreeDEffectName } from './visualizer/threeDEffects/registry.js';
import { createRandomLayerSet } from './layers/randomizeLayers.js';
import Modal from './components/Modal.js';
import DangerConfirmContent from './components/DangerConfirmContent.js';
import {
  appendHexToAllPaletteLayers,
  applyPresetToAllLayers,
  collectOrderedUniqueLayerColors,
  normalizeHexColor,
  pickNewProjectAddColor,
  remapColorInAllLayers,
  removeColorFromAllLayers,
} from './layerColorRemap.js';
import { readMlVolume, writeMlVolume, readMlLoop, writeMlLoop, readMlMuted, writeMlMuted, readMlPreviewWidth, writeMlPreviewWidth } from './utils/mlVolumeStorage.js';
import { isMobileDevice } from './utils/deviceDetect.js';

const HISTORY_MAX = 50;
const DEFAULT_LIVE_RECORD_FPS: RecordFps = 60;
const MOBILE_SIDEBAR_QUERY = '(max-width: 500px)';

// Bitrates in bps per resolution × quality

function audioExtensionFromMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes('wav')) return 'wav';
  if (mime.includes('flac')) return 'flac';
  if (mime.includes('ogg')) return 'ogg';
  if (mime.includes('aac')) return 'aac';
  if (mime.includes('mp4') || mime.includes('m4a')) return 'm4a';
  return 'mp3';
}

const MAX_PROJECT_NAME_LEN = 255;

/** Base name of an audio file without extension (for default project title). */
function stemFromAudioFileName(fileName: string): string {
  const trimmed = fileName.trim();
  if (!trimmed) return '';
  const noExt = trimmed.replace(/\.[^/.]+$/, '');
  const stem = noExt.trim();
  return stem || trimmed;
}

export default function App() {
  const { showToast } = useToast();
  const { projectId, demoProjectId } = useParams<{ projectId: string; demoProjectId: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  // Quick Create (see quickCreate/QuickCreateTab.tsx, quickCreate/QuickEffectSections.tsx): the
  // project is already created (via the "Быстрое создание" nav tab) by the time this route is
  // ever visited — `/projects/:projectId/quick` renders this SAME `App` component, just with the
  // right sidebar hidden and the single layer's AI controls merged into the left `Sidebar` instead
  // (below). Canvas/playback/audio-source stay exactly as in the ordinary editor.
  const quickMode = location.pathname.endsWith('/quick');
  // Imperative refs — audio engine lives outside React
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const loadedFileRef = useRef<File | null>(null);
  const loadedUrlRef = useRef<string | null>(null);   // URL for server-loaded project audio
  const loadedUrlTrackNameRef = useRef<string>('');
  const pendingAudioUploadRef = useRef<File | null>(null);
  const isProjectAudioUploadingRef = useRef(false);
  // Set when a pending audio upload fails (e.g. storage limit exceeded) so autosave stops
  // hammering the endpoint every 3s with the same doomed request; cleared once a new file is
  // loaded or the upload succeeds. Manual Save still retries regardless.
  const audioUploadBlockedRef = useRef(false);
  const audioUploadInFlightRef = useRef<{
    projectId: string;
    file: File;
    promise: ReturnType<typeof api.projects.uploadAudio>;
  } | null>(null);
  const demoAudioUrl = useRef<string | null>(null);
  /** Bumped when starting a project `loadUrl` so stale loads do not clear `isProjectAudioLoading` or overwrite UI. */
  const projectAudioLoadGenerationRef = useRef(0);
  const audioManagerRef = useRef<AudioSourceManager | null>(null);
  const visualizerRef = useRef<VisualizerEngine | null>(null);  // fallback (Safari)
  const previewWorkerRef = useRef<Worker | null>(null);
  const loopRef = useRef(false);

  // Playback state
  const [isPlaying, setIsPlaying] = useState(false);
  const [isMicActive, setIsMicActive] = useState(false);
  const [duration, setDuration] = useState(0);
  const [audioManager, setAudioManager] = useState<AudioSourceManager | null>(null);
  const [trackName, setTrackName] = useState('');
  const [sourceType, setSourceType] = useState<AudioSourceType>('none');
  const [activeLayerId, setActiveLayerId] = useState<string | null>(null);
  const isMobileSidebarViewport = typeof window !== 'undefined' && (window.matchMedia(MOBILE_SIDEBAR_QUERY).matches || isMobileDevice());
  const sidebarStorageSuffix = isMobileSidebarViewport ? '-mobile' : '';
  const defaultSidebarOpen = !isMobileSidebarViewport;
  const { isOpen: leftSidebarOpen, toggle: toggleLeftSidebar } = usePersistentSidebarState(`sidebar-left${sidebarStorageSuffix}`, defaultSidebarOpen);
  const { isOpen: rightSidebarOpen, toggle: toggleRightSidebar } = usePersistentSidebarState(`sidebar-right${sidebarStorageSuffix}`, defaultSidebarOpen);
  // Visual settings
  const [layers, setLayers] = useState<Layer[]>([createDefaultSpectrumLayer()]);
  /** Drop or re-point selection when the active id is no longer in the list (e.g. after delete or project load). */
  useEffect(() => {
    setActiveLayerId((aid) => {
      if (!aid) return aid;
      if (layers.some((l) => l.id === aid)) return aid;
      return layers[0]?.id ?? null;
    });
  }, [layers]);
  const [volume, setVolume] = useState(() => readMlVolume());
  const [isMuted, setIsMuted] = useState(() => readMlMuted());
  const [sensitivity, setSensitivity] = useState(DEFAULT_AUDIO_SENSITIVITY);
  const [smoothing, setSmoothing] = useState(DEFAULT_AUDIO_SMOOTHING);
  const [crossingDetectors, setCrossingDetectors] = useState<CrossingConfig[]>([...DEFAULT_CROSSING_DETECTORS]);
  const [backgroundColor, setBackgroundColor] = useState(DEFAULT_BACKGROUND_COLOR);
  const [aspectRatio, setAspectRatio] = useState<AspectRatio>('16:9');
  const [cropToDefaultRatio, setCropToDefaultRatio] = useState(false);
  const [previewWidth, setPreviewWidth] = useState<PreviewWidth>(() => readMlPreviewWidth());
  const [transform, setTransform] = useState<EffectTransform>({ ...DEFAULT_TRANSFORM });
  /** Project-level processor chain (crop/pulse/warp/motion/postFx on the whole scene) — same
   * shape as a `Layer`'s, see `ProcessorChainFields` in `api/client.ts`. `transform` above is what
   * the chain's "Transform" step reads; this holds the other steps' values + `processors[]` order. */
  const [processing, setProcessing] = useState<ProcessorChainFields>({});
  const [exportResolution, setExportResolution] = useState<ExportResolution>('1080p');
  const [recordQuality, setRecordQuality] = useState<RecordQuality>('high');
  const [loop, setLoop] = useState(() => readMlLoop());
  const [timelineMode, setTimelineMode] = useState(false);
  const currentTimeRef = useRef(0);
  // keep ref in sync so the ended handler (created once) reads current value
  useEffect(() => { loopRef.current = loop; }, [loop]);

  // Deselect active layer on any mousedown outside the layer overlay / sidebar row
  useEffect(() => {
    if (!activeLayerId) return;
    const handler = () => setActiveLayerId(null);
    document.addEventListener('mousedown', handler);
    return () => document.removeEventListener('mousedown', handler);
  }, [activeLayerId]);

  // Project
  const [currentProject, setCurrentProject] = useState<Project | null>(null);
  const currentProjectRef = useRef<Project | null>(null);
  currentProjectRef.current = currentProject;
  const [projectName, setProjectName] = useState<string>('');
  const [isProjectLoading, setIsProjectLoading] = useState(false);
  const [isProjectAudioLoading, setIsProjectAudioLoading] = useState(false);
  const [isProjectAudioUploading, setIsProjectAudioUploading] = useState(false);
  const [adminCompareVideoUrl, setAdminCompareVideoUrl] = useState<string | null>(null);
  const [isDemoMode, setIsDemoMode] = useState(false);
  const [layerTemplatePickerOpen, setLayerTemplatePickerOpen] = useState(false);
  const [accountAudioItems, setAccountAudioItems] = useState<UserAudioListItem[]>([]);
  const [accountAudioListLoading, setAccountAudioListLoading] = useState(false);
  const accountAudioListFetchedRef = useRef(false);
  const accountAudioLoadInFlightRef = useRef(false);
  /** Bumped when `projectId` / `demoProjectId` changes so a stale list response cannot overwrite UI. */
  const accountAudioListGenRef = useRef(0);
  /** Picked from account library but not yet written to the project on the server (cleared on load / save / reset). */
  const [pendingAccountAudioAssetId, setPendingAccountAudioAssetId] = useState<string | null>(null);
  /** Bumped when the user loads a local file so the sidebar can offer "detach" without reading refs on render. */
  const [localAudioPickNonce, setLocalAudioPickNonce] = useState(0);
  const isDemoModeRef = useRef(false);
  useEffect(() => { isDemoModeRef.current = isDemoMode; }, [isDemoMode]);

  // Handle ?verifyToken= and ?resetToken= from email links
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyToken = params.get('verifyToken');
    const resetToken = params.get('resetToken');

    if (verifyToken) {
      window.history.replaceState({}, '', window.location.pathname);
      api.auth.verifyEmail(verifyToken)
        .then(() => showToast(t('emailVerifiedSuccess'), 'success'))
        .catch(() => showToast(t('emailVerifyFailed')));
    }

    if (resetToken) {
      window.history.replaceState({}, '', window.location.pathname);
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const {
    debounceTimerRef,
    isDirtyRef,
    markDirty,
    markPristine,
    resetForExternalState,
    undo,
    redo,
  } = useVisualHistory({
    snapshot: { layers, backgroundColor, sensitivity, smoothing, aspectRatio, cropToDefaultRatio, transform, processing },
    historyMax: HISTORY_MAX,
  });

  const {
    setLocalRenderState,
    registerLocalCancel,
    registerLocalRetry,
  } = useRenderStatus();

  const { user, loading: authLoading } = useAuth();
  const userRef = useRef(user);
  userRef.current = user;
  const canEditDemoProject = user?.role === 'admin';
  const adminCompareVideoRef = useRef<HTMLVideoElement | null>(null);

  useEffect(() => {
    if (!user || isDemoMode) {
      setAccountAudioItems([]);
      accountAudioListFetchedRef.current = false;
    }
  }, [user, isDemoMode]);

  /** One fetch per session (hover); server omits assets linked to the open project. */
  const requestAccountAudioList = useCallback(() => {
    if (!user || isDemoMode) return;
    if (accountAudioListFetchedRef.current || accountAudioLoadInFlightRef.current) return;
    accountAudioLoadInFlightRef.current = true;
    setAccountAudioListLoading(true);
    const listGen = accountAudioListGenRef.current;
    const omitProjectId = currentProjectRef.current?.id;
    void api.audioAssets
      .list(omitProjectId)
      .then((res) => {
        if (listGen !== accountAudioListGenRef.current) return;
        setAccountAudioItems(res.items);
        accountAudioListFetchedRef.current = true;
      })
      .catch(() => {
        setAccountAudioItems([]);
      })
      .finally(() => {
        accountAudioLoadInFlightRef.current = false;
        setAccountAudioListLoading(false);
      });
  }, [user, isDemoMode]);

  useEffect(() => {
    accountAudioListGenRef.current += 1;
    accountAudioListFetchedRef.current = false;
    setAccountAudioItems([]);
  }, [projectId, demoProjectId]);

  useEffect(() => {
    if (authLoading) return;
    if (user?.emailVerified === false && user.role !== 'admin') {
      navigate('/app?tab=profile', { replace: true });
    }
  }, [authLoading, navigate, user]);

  useEffect(() => {
    const video = adminCompareVideoRef.current;
    if (!video || !adminCompareVideoUrl) return;
    const previewTime = currentTimeRef.current;
    if (Math.abs(video.currentTime - previewTime) > 0.08) {
      video.currentTime = previewTime;
    }
    if (isPlaying) {
      void video.play().catch(() => {});
      return;
    }
    video.pause();
  }, [adminCompareVideoUrl, isPlaying]);

  // Snapshot of current visual settings for offscreen engine initialization
  const visualSettingsRef = useRef({
    layers: [...layers],
    transform: { ...DEFAULT_TRANSFORM },
    backgroundColor,
    processing: {} as ProcessorChainFields,
  });
  useEffect(() => {
    visualSettingsRef.current = { layers, transform, backgroundColor, processing };
  }, [layers, transform, backgroundColor, processing]);

  const { t } = useT();

  // Fetch server config once on mount to hydrate palette definitions
  useEffect(() => {
    api.config.get()
      .then(cfg => {
        initPalettes(cfg.palettes);
      })
      .catch(() => {}); // silently use fallback
  }, []);

  // Init audio manager
  useEffect(() => {
    const am = new AudioSourceManager();
    audioManagerRef.current = am;
    setAudioManager(am);

    am.setVolume(readMlMuted() ? 0 : readMlVolume());

    am.on('statechange', (state) => {
      setIsPlaying(state.isPlaying);
      currentTimeRef.current = state.currentTime;
      setDuration(state.duration);
      setSourceType(prev => {
        if (prev !== state.sourceType && state.sourceType !== 'file') {
          setTimelineMode(false);
        }
        return state.sourceType;
      });
      // Immediately sync visualizer realtime mode without waiting for React re-render
      const liveInput = state.sourceType === 'microphone' || state.sourceType === 'display';
      visualizerRef.current?.setRealtime(state.isPlaying || liveInput);
    });
    am.on('timeupdate', (state) => {
      currentTimeRef.current = state.currentTime;
      visualizerRef.current?.setCurrentTime(state.currentTime);
    });
    am.on('ended', () => {
      if (loopRef.current) {
        am.seek(0);
        am.play();
      } else {
        setIsPlaying(false);
      }
    });

    return () => {
      am.destroy();
      audioManagerRef.current = null;
    };
  }, []);

  // Init visualizer once canvas is mounted
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const viz = new VisualizerEngine(canvas);
    visualizerRef.current = viz;
    viz.setAudioDataSource(() =>
      audioManagerRef.current?.getPcmAudioData()
      ?? audioManagerRef.current?.getAnalyser()?.getRawAudioData(30)
      ?? null,
    );
    viz.setAudioSettings(sensitivity, smoothing);
    viz.setRealtime(false);
    return () => { viz.destroy(); visualizerRef.current = null; };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const liveInput = sourceType === 'microphone' || sourceType === 'display';
    visualizerRef.current?.setRealtime(isPlaying || liveInput);
  }, [isPlaying, sourceType]);

  // Sync visual settings to preview (worker or fallback engine)
  useEffect(() => {
    visualizerRef.current?.setLayers(layers);
    previewWorkerRef.current?.postMessage({ type: 'setLayers', layers });
  }, [layers]);
  useEffect(() => {
    visualizerRef.current?.setTransform(transform);
    previewWorkerRef.current?.postMessage({ type: 'setTransform', transform });
  }, [transform]);
  useEffect(() => {
    visualizerRef.current?.setProcessing(processing);
    previewWorkerRef.current?.postMessage({ type: 'setProcessing', processing });
  }, [processing]);
  useEffect(() => {
    visualizerRef.current?.setCropToDefaultRatio(cropToDefaultRatio);
    previewWorkerRef.current?.postMessage({ type: 'setCropToDefaultRatio', cropToDefaultRatio });
  }, [cropToDefaultRatio]);
  useEffect(() => {
    visualizerRef.current?.setBackgroundColor(backgroundColor);
    previewWorkerRef.current?.postMessage({ type: 'setBackground', backgroundColor });
  }, [backgroundColor]);
  useEffect(() => {
    visualizerRef.current?.setPreviewWidth(previewWidth);
  }, [previewWidth]);
  useEffect(() => {
    visualizerRef.current?.setAudioSettings(sensitivity, smoothing);
    previewWorkerRef.current?.postMessage({ type: 'setAudioSettings', sensitivity, smoothing, crossingDetectors });
  }, [sensitivity, smoothing, crossingDetectors]);
  useEffect(() => {
    visualizerRef.current?.setCrossingDetectors(crossingDetectors);
  }, [crossingDetectors]);
  useEffect(() => {
    visualizerRef.current?.setTimelineMode(timelineMode);
    previewWorkerRef.current?.postMessage({ type: 'setTimelineMode', timelineMode });
  }, [timelineMode]);

  // ── Handlers ──────────────────────────────────────────────

  const handleFileLoad = useCallback(async (file: File) => {
    const am = audioManagerRef.current;
    if (!am) return;
    try {
      setIsMicActive(false);
      await am.loadFile(file);
      loadedFileRef.current = file;
      loadedUrlRef.current = null;
      loadedUrlTrackNameRef.current = '';
      pendingAudioUploadRef.current = file;
      audioUploadBlockedRef.current = false;
      setPendingAccountAudioAssetId(null);
      markDirty();
      demoAudioUrl.current = null;
      setTrackName(file.name.replace(/\.[^/.]+$/, ''));
      setIsPlaying(false);
      setLocalAudioPickNonce((n) => n + 1);
    } catch (e) {
      if (isSupersededAudioLoad(e)) return;
      showToast(t('failedToLoadAudio'));
    }
  }, [t, showToast, markDirty]);

  const restorePrimaryAudioSource = useCallback(async (
    am: AudioSourceManager,
    options?: { setTrackNameFromFile?: boolean; clearTrackNameIfNone?: boolean },
  ) => {
    const setTrackFromFile = options?.setTrackNameFromFile ?? false;
    const clearTrackNameIfNone = options?.clearTrackNameIfNone ?? false;
    if (loadedFileRef.current) {
      await am.loadFile(loadedFileRef.current);
      if (setTrackFromFile) {
        setTrackName(loadedFileRef.current.name.replace(/\.[^/.]+$/, ''));
      }
      return;
    }
    if (loadedUrlRef.current) {
      await am.loadUrl(loadedUrlRef.current);
      setTrackName(loadedUrlTrackNameRef.current);
      return;
    }
    const demoUrl = demoAudioUrl.current;
    if (demoUrl) {
      await am.loadUrl(demoUrl);
      setTrackName(t('demoTrackName'));
      return;
    }
    if (clearTrackNameIfNone) {
      setTrackName('');
    }
  }, [t]);

  const handleDisplayToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (am.getState().sourceType === 'display') {
      await am.stopAll();
      const hadSourceBefore = Boolean(loadedFileRef.current || loadedUrlRef.current || demoAudioUrl.current);
      if (!hadSourceBefore) {
        const demoUrl = '/demo.mp3';
        demoAudioUrl.current = demoUrl;
        try {
          await am.loadUrl(demoUrl);
        } catch (e) {
          if (isSupersededAudioLoad(e)) return;
          demoAudioUrl.current = null;
          showToast(t('failedToLoadAudio'), 'error');
          return;
        }
        if (!trackName) setTrackName(t('demoTrackName'));
        return;
      }
      try {
        await restorePrimaryAudioSource(am);
      } catch (e) {
        if (isSupersededAudioLoad(e)) return;
        showToast(t('failedToLoadAudio'), 'error');
        return;
      }
    } else {
      try {
        await am.startDisplayAudio();
      } catch (err: unknown) {
        if (err instanceof Error) {
          if (err.message === 'no_audio') {
            showToast(t('displayAudioNoTracks'));
          } else if (err.name !== 'NotAllowedError') {
            // NotAllowedError = user cancelled the dialog, no need for toast
            showToast(t('displayAudioFailed'));
          }
        }
      }
    }
  }, [t, trackName, showToast, restorePrimaryAudioSource]);

  const handleMicToggle = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (isMicActive) {
      await am.stopAll();
      setIsMicActive(false);
      try {
        await restorePrimaryAudioSource(am, { setTrackNameFromFile: true, clearTrackNameIfNone: true });
      } catch (e) {
        if (isSupersededAudioLoad(e)) return;
        showToast(t('failedToLoadAudio'), 'error');
        return;
      }
    } else {
      try {
        await am.startMicrophone();
        setIsMicActive(true);
      } catch {
        showToast(t('micDenied'));
      }
    }
  }, [isMicActive, t, showToast, restorePrimaryAudioSource]);

  const handlePlayPause = useCallback(async () => {
    const am = audioManagerRef.current;
    if (!am) return;
    if (am.getState().isPlaying) {
      am.pause();
    } else if (am.getState().sourceType === 'none') {
      // After a superseded `loadUrl`/`stopAll`, the engine can be `none` while refs still point at project/file audio — do not jump to demo.
      if (loadedFileRef.current || loadedUrlRef.current || pendingAudioUploadRef.current) {
        try {
          await am.unlockAudio();
          await restorePrimaryAudioSource(am, { setTrackNameFromFile: true, clearTrackNameIfNone: true });
          const started = await am.play();
          if (!started) showToast(t('failedToLoadAudio'), 'error');
        } catch (e) {
          if (isSupersededAudioLoad(e)) return;
          showToast(t('failedToLoadAudio'), 'error');
        }
        return;
      }
      try {
        await am.unlockAudio();
        await am.loadUrl('/demo.mp3');
        demoAudioUrl.current = '/demo.mp3';
        setTrackName(t('demoTrackName'));
        const started = await am.play();
        if (!started) showToast(t('failedToLoadAudio'), 'error');
      } catch (e) {
        if (isSupersededAudioLoad(e)) return;
        // demo not available
      }
    } else {
      try {
        await am.unlockAudio();
        const started = await am.play();
        if (!started) showToast(t('failedToLoadAudio'), 'error');
      } catch {
        showToast(t('failedToLoadAudio'), 'error');
      }
    }
  }, [t, restorePrimaryAudioSource, showToast]);

  const handleVolumeChange = useCallback((v: number) => {
    setIsMuted(false);
    writeMlMuted(false);
    audioManagerRef.current?.setVolume(v);
    setVolume(v);
    writeMlVolume(v);
  }, []);

  const handleMuteToggle = useCallback(() => {
    setIsMuted(prev => {
      const nowMuted = !prev;
      audioManagerRef.current?.setVolume(nowMuted ? 0 : volume);
      writeMlMuted(nowMuted);
      return nowMuted;
    });
  }, [volume]);

  const handleLoopToggle = useCallback(() => {
    setLoop(l => {
      const next = !l;
      writeMlLoop(next);
      return next;
    });
  }, []);

  const handlePreviewWidthChange = useCallback((w: PreviewWidth) => {
    setPreviewWidth(w);
    writeMlPreviewWidth(w);
  }, []);

  const handleSensitivityChange = useCallback((v: number) => {
    audioManagerRef.current?.setSensitivity(v);
    setSensitivity(v);
  }, []);

  const handleSmoothingChange = useCallback((v: number) => {
    audioManagerRef.current?.setSmoothing(v);
    setSmoothing(v);
  }, []);

  const handleCrossingDetectorsChange = useCallback((newDetectors: CrossingConfig[]) => {
    audioManagerRef.current?.setCrossingDetectors(newDetectors);
    if (newDetectors.length === crossingDetectors.length - 1) {
      let removedIdx = crossingDetectors.length - 1;
      for (let i = 0; i < newDetectors.length; i++) {
        if (newDetectors[i] !== crossingDetectors[i]) { removedIdx = i; break; }
      }
      setLayers(prev => prev.map(layer => {
        const sources = layer.crossingSources;
        if (!sources || sources.length === 0) return layer;
        const next = sources.filter(s => s !== removedIdx).map(s => s > removedIdx ? s - 1 : s);
        const normalized = next.length === 1 && next[0] === 0 ? [] : next;
        return { ...layer, crossingSources: normalized };
      }));
    }
    setCrossingDetectors(newDetectors);
  }, [crossingDetectors, setLayers]);

  const handleTransformChange = useCallback((patch: Partial<EffectTransform>) => {
    setTransform(prev => ({ ...prev, ...patch }));
  }, []);

  const handleProcessingChange = useCallback((patch: Partial<ProcessorChainFields>) => {
    setProcessing(prev => ({ ...prev, ...patch }));
  }, []);

  const handleSeek = useCallback((time: number) => {
    audioManagerRef.current?.seek(time);
  }, []);

  const handleLayerAdd = useCallback((type: LayerKind = 'effect', variant?: EffectName | SpectrumStyle | ThreeDEffectName) => {
    setLayers(prev => [...prev, createLayerByType(type, variant)]);
  }, []);

  const handleSavedAiEffectLayerAdd = useCallback((effect: SavedAiEffect) => {
    setLayers(prev => [...prev, createSavedAiEffectLayer(effect)]);
  }, []);

  const handleGlobalAiEffectLayerAdd = useCallback((effect: GlobalAiEffect) => {
    setLayers(prev => [...prev, createGlobalAiEffectLayer(effect)]);
  }, []);

  const handleCustomCodeLayerAdd = useCallback(() => {
    setLayers(prev => [...prev, createCustomCodeEffectLayer()]);
  }, []);

  const lastRandomizedLayersRef = useRef<Layer[] | null>(null);
  const [randomizeConfirmOpen, setRandomizeConfirmOpen] = useState(false);

  const handleLayersRandomize = useCallback(() => {
    const randomLayers = createRandomLayerSet();
    lastRandomizedLayersRef.current = randomLayers;
    setLayers(randomLayers);
    setActiveLayerId(randomLayers[randomLayers.length - 1]?.id ?? null);
  }, []);

  // Only warn before replacing layers if there's something the user would actually miss:
  // an untouched default layer, or the very set this button generated last time, are safe to overwrite silently.
  const requestLayersRandomize = useCallback(() => {
    const safeToReplace = isUntouchedDefaultLayerSet(layers) || layers === lastRandomizedLayersRef.current;
    if (safeToReplace) {
      handleLayersRandomize();
    } else {
      setRandomizeConfirmOpen(true);
    }
  }, [layers, handleLayersRandomize]);

  const handleLayerTemplateApply = useCallback(async (entry: { id: string; kind: 'template' | 'composition' }) => {
    try {
      const rawLayers = entry.kind === 'composition'
        ? (await api.projects.get(entry.id)).settings.layers
        : (await api.layerTemplates.get(entry.id)).layers;
      const clonedLayers = rawLayers.map((layer) => {
        const next: Layer = {
          ...layer,
          id: crypto.randomUUID(),
          transform: layer.transform ?? { ...DEFAULT_TRANSFORM },
          visible: layer.visible ?? true,
          blendMode: layer.blendMode ?? 'source-over',
        };
        delete next.startTime;
        delete next.endTime;
        delete next.segments;
        return next;
      });
      if (clonedLayers.length === 0) return;
      setLayers(prev => [...prev, ...clonedLayers]);
      setActiveLayerId(clonedLayers[clonedLayers.length - 1]?.id ?? null);
      markDirty();
    } catch {
      showToast(t('layerTemplateLoadFailed'), 'error');
    }
  }, [markDirty, showToast, t]);

  const handleLayerRemove = useCallback((id: string) => {
    setLayers(prev => prev.filter(l => l.id !== id));
  }, []);

  const handleLayerCopy = useCallback((layer: Layer) => {
    const layerCopy: Layer = {
      ...layer,
      id: crypto.randomUUID(),
      customPalette: layer.customPalette ? [...layer.customPalette] : undefined,
      effectParams: layer.effectParams ? { ...layer.effectParams } : undefined,
      effectSpectrumCommon: layer.effectSpectrumCommon ? { ...layer.effectSpectrumCommon } : undefined,
    };
    setLayers(prev => [...prev, layerCopy]);
  }, []);

  const handleLayerReorder = useCallback((from: number, to: number) => {
    setLayers(prev => {
      const next = [...prev];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }, []);

  const handleLayerChange = useCallback((id: string, patch: Omit<Partial<Layer>, 'transform'> & { transform?: Partial<EffectTransform> }) => {
    setLayers(prev => prev.map((l): Layer => {
      if (l.id !== id) return l;
      const next = { ...l, ...patch } as Layer;
      if (patch.transform) {
        next.transform = { ...(l.transform ?? DEFAULT_TRANSFORM), ...patch.transform };
      }
      return next;
    }));
  }, []);

  const handleProjectLayerColorChangeByIndex = useCallback((index: number, newHex: string) => {
    setLayers(prev => {
      const ordered = collectOrderedUniqueLayerColors(prev);
      const oldC = ordered[index];
      const next = normalizeHexColor(newHex) ?? newHex;
      if (oldC === undefined) return prev;
      const oldN = normalizeHexColor(oldC);
      if (!oldN || oldN === next) return prev;
      return remapColorInAllLayers(prev, oldN, next);
    });
  }, []);

  const handleProjectLayerColorRemoveByIndex = useCallback((index: number) => {
    setLayers(prev => {
      const ordered = collectOrderedUniqueLayerColors(prev);
      const removed = ordered[index];
      if (removed === undefined) return prev;
      const others = ordered.filter((_, i) => i !== index);
      const fallbackRaw = others[0] ?? '#ffffff';
      const from = normalizeHexColor(removed);
      const fallback = normalizeHexColor(fallbackRaw) ?? '#ffffff';
      if (!from || from === fallback) return prev;
      return removeColorFromAllLayers(prev, from, fallback);
    });
  }, []);

  const handleProjectLayerColorAdd = useCallback(() => {
    setLayers(prev => {
      const hex = pickNewProjectAddColor(prev);
      return appendHexToAllPaletteLayers(prev, hex);
    });
  }, []);

  const handleProjectPalettePresetSelect = useCallback((colors: string[]) => {
    setLayers(prev => applyPresetToAllLayers(prev, colors));
  }, []);

  const activeLayer = useMemo(
    () => layers.find(l => l.id === activeLayerId) ?? null,
    [layers, activeLayerId],
  );

  const handleActiveLayerTransformChange = useCallback((patch: Partial<EffectTransform>) => {
    if (activeLayerId) handleLayerChange(activeLayerId, { transform: patch });
  }, [activeLayerId, handleLayerChange]);

  const handleActiveLayerChange = useCallback((patch: Partial<Layer>) => {
    if (activeLayerId) {
      handleLayerChange(activeLayerId, patch as Parameters<typeof handleLayerChange>[1]);
    }
  }, [activeLayerId, handleLayerChange]);

  // `offsetX`/`offsetY` are fractions of the reference 1920×lh frame (see LayerOverlay.tsx's
  // `ox`/`oy`), not screen pixels — converting a keyboard nudge into an actual ~1px move needs
  // that reference frame's height, which (like LayerOverlay) depends on aspect ratio.
  const handleActiveLayerNudge = useCallback((dxPx: number, dyPx: number) => {
    if (!activeLayerId) return;
    const [rW, rH] = cropToDefaultRatio ? [16, 9] : parseRatio(aspectRatio) ?? [16, 9];
    const REF_W = 1920;
    const refH = Math.round(REF_W * rH / rW);
    const dxPercent = dxPx * (200 / REF_W);
    const dyPercent = dyPx * (200 / refH);
    setLayers(prev => prev.map((l): Layer => {
      if (l.id !== activeLayerId) return l;
      const t = l.transform ?? DEFAULT_TRANSFORM;
      return {
        ...l,
        processors: ensureProcessorEnabled(l.processors, 'transform'),
        transform: {
          ...t,
          offsetX: Math.max(-100, Math.min(100, t.offsetX + dxPercent)),
          offsetY: Math.max(-100, Math.min(100, t.offsetY + dyPercent)),
        },
      };
    }));
  }, [activeLayerId, aspectRatio, cropToDefaultRatio]);

  const buildProjectSettings = useCallback((layersOverride?: Layer[]) => {
    const s = visualSettingsRef.current;
    return {
      layers: layersOverride ?? s.layers,
      transform: s.transform as Record<string, unknown>,
      ...s.processing,
      backgroundColor,
      sensitivity,
      smoothing,
      crossingDetectors,
      aspectRatio,
      cropToDefaultRatio,
      timelineMode,
    };
  }, [backgroundColor, sensitivity, smoothing, crossingDetectors, aspectRatio, cropToDefaultRatio, timelineMode]);

  const stripInlineImages = useCallback((layersInput: Layer[]) => {
    return layersInput.map((layer) => {
      if (resolveGeneratorType(layer) !== 'image') return layer;
      const url = typeof layer.imageParams?.imageDataUrl === 'string' ? layer.imageParams.imageDataUrl : '';
      if (url.startsWith('data:') || url.startsWith('blob:')) {
        return { ...layer, imageParams: { ...layer.imageParams, imageDataUrl: undefined } };
      }
      return layer;
    });
  }, []);

  const ensureProjectForSave = useCallback(async (name: string, settings: ReturnType<typeof buildProjectSettings>) => {
    if (currentProject?.id && !isDemoMode) return currentProject;
    const stripped = { ...settings, layers: stripInlineImages(settings.layers) };
    const created = await api.projects.create({ name, settings: stripped });
    setCurrentProject(created);
    setIsDemoMode(false);
    return created;
  }, [currentProject, isDemoMode, stripInlineImages]);

  const fileToDataUrl = useCallback((file: File): Promise<string> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('read_failed'));
      reader.onload = () => resolve(String(reader.result ?? ''));
      reader.readAsDataURL(file);
    });
  }, []);

  // Shared core of "get a real, persisted URL for this file" — used by both real image layers
  // (below) and AI-effect image params (guardedAiEffectImageUpload). Anonymous users have no
  // account to own a server-side upload for, so they get an inline data: URL instead, same
  // fallback both callers already relied on before this was split out.
  const uploadOrEncodeImage = useCallback(async (file: File): Promise<{ url: string; name: string }> => {
    if (!user) {
      const dataUrl = await fileToDataUrl(file);
      return { url: dataUrl, name: file.name };
    }
    const baseSettings = buildProjectSettings();
    const project = await ensureProjectForSave(currentProject?.name ?? t('untitledProject'), baseSettings);
    const uploaded = await api.projects.uploadImage(project.id, file);
    return { url: uploaded.imageUrl, name: uploaded.imageName ?? file.name };
  }, [user, fileToDataUrl, buildProjectSettings, ensureProjectForSave, currentProject, t]);

  const handleImageUpload = useCallback(async (layerId: string, file: File, originalName: string, isAnimatedGif: boolean) => {
    // Merge onto the layer's existing `imageParams` (e.g. a user-set `fit`) rather than replacing
    // it wholesale — `handleLayerChange` only shallow-merges top-level Layer fields. `isAnimatedGif`
    // is written in this SAME patch (not a separate follow-up `onLayerChange` call) so a stale
    // `imageParams` snapshot from before the upload can't clobber the freshly-set `imageDataUrl`.
    const existingParams = layers.find(l => l.id === layerId)?.imageParams;
    const { url, name } = await uploadOrEncodeImage(file);
    handleLayerChange(layerId, {
      imageParams: { ...existingParams, imageDataUrl: url, imageName: name || originalName, isAnimatedGif },
    });
  }, [uploadOrEncodeImage, handleLayerChange, layers]);

  // AI-effect `type: "image"` params (SchemaParamsPanel.tsx) don't have a fixed `imageParams` slot
  // to merge onto — the caller just wants a URL back to store under whatever param key the
  // generated effect declared. Same upload/anon-fallback path as real image layers underneath.
  const handleAiEffectImageUpload = useCallback(async (file: File): Promise<string> => {
    const { url } = await uploadOrEncodeImage(file);
    return url;
  }, [uploadOrEncodeImage]);

  const resolveAudioFile = useCallback(async (): Promise<File | null> => {
    if (loadedFileRef.current) return loadedFileRef.current;
    if (loadedUrlRef.current) {
      const resp = await fetch(loadedUrlRef.current, { credentials: 'include' });
      if (!resp.ok) return null;
      const blob = await resp.blob();
      const name = loadedUrlTrackNameRef.current || 'audio';
      const mimeType = blob.type || resp.headers.get('content-type') || 'audio/mpeg';
      const ext = audioExtensionFromMime(mimeType);
      return new File([blob], `${name}.${ext}`, { type: mimeType });
    }
    if (demoAudioUrl.current) {
      const resp = await fetch(demoAudioUrl.current);
      if (!resp.ok) return null;
      const blob = await resp.blob();
      return new File([blob], 'demo.mp3', { type: 'audio/mpeg' });
    }
    return null;
  }, []);

  const {
    isRecording,
    recDurationMs,
    handleLocalExport,
    handleRecordToggle,
  } = useRenderAndRecording({
    projectName,
    untitledProjectName: t('untitledProject'),
    showToast,
    setLocalRenderState,
    registerLocalCancel,
    registerLocalRetry,
    resolveAudioFile,
    layers,
    transform,
    processing,
    cropToDefaultRatio,
    backgroundColor,
    sensitivity,
    smoothing,
    crossingDetectors,
    timelineMode,
    aspectRatio,
    exportResolution,
    recordQuality,
    audioManagerRef,
  });
  const projectLockedForRecording = isRecording;

  const handleRecordHotkey = useCallback(() => {
    if (sourceType !== 'microphone' && sourceType !== 'display') return;
    handleRecordToggle(DEFAULT_LIVE_RECORD_FPS, false);
  }, [handleRecordToggle, sourceType]);

  const handleFullscreen = useCallback(() => {
    const canvasArea = canvasRef.current?.parentElement?.parentElement;
    if (!document.fullscreenElement) {
      canvasArea?.requestFullscreen().catch(err => console.error('Fullscreen failed:', err));
    } else {
      document.exitFullscreen();
    }
  }, []);

  const applyVisualSnapshot = useCallback((snapshot: VisualSnapshot) => {
    setLayers(snapshot.layers);
    setBackgroundColor(snapshot.backgroundColor);
    setSensitivity(snapshot.sensitivity);
    setSmoothing(snapshot.smoothing);
    setAspectRatio(snapshot.aspectRatio);
    setCropToDefaultRatio(snapshot.cropToDefaultRatio);
    setTransform(snapshot.transform);
    setProcessing(snapshot.processing);
    audioManagerRef.current?.setSensitivity(snapshot.sensitivity);
    audioManagerRef.current?.setSmoothing(snapshot.smoothing);
  }, []);

  // Apply all settings from a loaded project to the visualizer
  const handleProjectLoad = useCallback(async (project: Project) => {
    const s = project.settings;
    if (Array.isArray(s.layers)) {
      const normalized = (s.layers as Layer[]).map((layer) => ({
        ...layer,
        transform: layer.transform ?? { ...DEFAULT_TRANSFORM },
        visible: layer.visible ?? true,
      }));
      applyVisualSnapshot({
        layers: normalized,
        backgroundColor: typeof s.backgroundColor === 'string' ? s.backgroundColor : DEFAULT_BACKGROUND_COLOR,
        sensitivity: typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY,
        smoothing: typeof s.smoothing === 'number' && Number.isFinite(s.smoothing) ? s.smoothing : DEFAULT_AUDIO_SMOOTHING,
        aspectRatio: typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9',
        cropToDefaultRatio: typeof s.cropToDefaultRatio === 'boolean' ? s.cropToDefaultRatio : false,
        transform: { ...DEFAULT_TRANSFORM, ...(s.transform as Partial<EffectTransform>) },
        processing: extractProcessorChainFields(s),
      });
    } else {
      const loadedSensitivity = typeof s.sensitivity === 'number' && Number.isFinite(s.sensitivity) ? s.sensitivity : DEFAULT_AUDIO_SENSITIVITY;
      const loadedSmoothing = typeof s.smoothing === 'number' && Number.isFinite(s.smoothing) ? s.smoothing : DEFAULT_AUDIO_SMOOTHING;
      setBackgroundColor(typeof s.backgroundColor === 'string' ? s.backgroundColor : DEFAULT_BACKGROUND_COLOR);
      setSensitivity(loadedSensitivity);
      setSmoothing(loadedSmoothing);
      setAspectRatio(typeof s.aspectRatio === 'string' ? s.aspectRatio : '16:9');
      setCropToDefaultRatio(typeof s.cropToDefaultRatio === 'boolean' ? s.cropToDefaultRatio : false);
      setTransform(prev => ({ ...prev, ...(s.transform as Partial<EffectTransform>) }));
      setProcessing(extractProcessorChainFields(s));
      audioManagerRef.current?.setSensitivity(loadedSensitivity);
      audioManagerRef.current?.setSmoothing(loadedSmoothing);
    }
    const sAny = s as unknown as Record<string, unknown>;
    const loadedCrossingDetectors: CrossingConfig[] = Array.isArray(s.crossingDetectors) && s.crossingDetectors.length > 0
      ? (s.crossingDetectors as CrossingConfig[]).map(d => ({ ...DEFAULT_CROSSING_CONFIG, ...d }))
      : sAny.crossingConfig && typeof sAny.crossingConfig === 'object'
        ? [{ ...DEFAULT_CROSSING_CONFIG, ...(sAny.crossingConfig as Partial<CrossingConfig>) }]
        : [...DEFAULT_CROSSING_DETECTORS];
    setCrossingDetectors(loadedCrossingDetectors);
    audioManagerRef.current?.setCrossingDetectors(loadedCrossingDetectors);
    setTimelineMode(typeof s.timelineMode === 'boolean' ? s.timelineMode : false);
    setCurrentProject(project);
    resetForExternalState();
    // Restore audio from server if available
    pendingAudioUploadRef.current = null;
    setPendingAccountAudioAssetId(null);
    loadedFileRef.current = null;
    loadedUrlRef.current = null;
    loadedUrlTrackNameRef.current = '';
    setIsProjectAudioLoading(false);
    setLocalAudioPickNonce(0);
    if (project.audioFileName) {
      const am = audioManagerRef.current;
      const url = project.audioUrl;
      if (am && url) {
        const name = project.audioFileName.replace(/\.[^/.]+$/, '');
        loadedUrlRef.current = url;
        loadedUrlTrackNameRef.current = name;
        setTrackName('');
        const loadGen = ++projectAudioLoadGenerationRef.current;
        setIsProjectAudioLoading(true);
        void am.loadUrl(url)
          .then(() => {
            if (loadGen !== projectAudioLoadGenerationRef.current) return;
            setTrackName(name);
            setIsPlaying(false);
          })
          .catch((e) => {
            if (loadGen !== projectAudioLoadGenerationRef.current) return;
            if (isSupersededAudioLoad(e)) return;
            // Audio file unavailable - non-fatal
          })
          .finally(() => {
            if (loadGen !== projectAudioLoadGenerationRef.current) return;
            setIsProjectAudioLoading(false);
          });
      } else {
        demoAudioUrl.current = null;
        setTrackName('');
        setIsProjectAudioLoading(false);
      }
    } else {
      demoAudioUrl.current = null;
      setTrackName('');
      setIsProjectAudioLoading(false);
    }
  }, [applyVisualSnapshot, resetForExternalState]);

  const handleSelectAccountAudio = useCallback(async (item: UserAudioListItem) => {
    if (!user) {
      showToast(t('loginToSave'));
      return;
    }
    if (isDemoModeRef.current) return;
    const effectiveId = pendingAccountAudioAssetId ?? currentProject?.audioAssetId;
    if (item.id === effectiveId) return;

    const am = audioManagerRef.current;
    if (!am) return;

    const loadGen = ++projectAudioLoadGenerationRef.current;
    setIsProjectAudioLoading(true);
    try {
      setIsMicActive(false);
      const url = `/api/audio-assets/${item.id}/stream`;
      await am.loadUrl(url);
      if (loadGen !== projectAudioLoadGenerationRef.current) return;
      loadedFileRef.current = null;
      loadedUrlRef.current = url;
      loadedUrlTrackNameRef.current = item.fileName.replace(/\.[^/.]+$/, '') || item.fileName;
      pendingAudioUploadRef.current = null;
      setPendingAccountAudioAssetId(item.id);
      demoAudioUrl.current = null;
      setTrackName(loadedUrlTrackNameRef.current);
      setIsPlaying(false);
      setLocalAudioPickNonce(0);
      markDirty();
    } catch (e) {
      if (isSupersededAudioLoad(e)) return;
      showToast(t('attachAccountAudioFailed'), 'error');
    } finally {
      if (loadGen !== projectAudioLoadGenerationRef.current) return;
      setIsProjectAudioLoading(false);
    }
  }, [
    user,
    currentProject?.audioAssetId,
    pendingAccountAudioAssetId,
    showToast,
    t,
    markDirty,
  ]);

  const handleRemoveProjectAudio = useCallback(async () => {
    const am = audioManagerRef.current;
    projectAudioLoadGenerationRef.current += 1;
    if (am) {
      try {
        await am.stopAll();
      } catch {
        /* ignore */
      }
    }
    setIsMicActive(false);
    setIsPlaying(false);
    setIsProjectAudioLoading(false);

    const prevProj = currentProjectRef.current;
    const pid = prevProj?.id;
    const hadPersistedAudio = Boolean(prevProj?.audioFileName || prevProj?.audioAssetId);

    loadedFileRef.current = null;
    loadedUrlRef.current = null;
    loadedUrlTrackNameRef.current = '';
    pendingAudioUploadRef.current = null;
    setPendingAccountAudioAssetId(null);
    demoAudioUrl.current = null;
    setTrackName('');
    setLocalAudioPickNonce(0);

    setCurrentProject((prev) => {
      if (!prev) return prev;
      return { ...prev, audioFileName: undefined, audioAssetId: undefined, audioUrl: undefined };
    });

    if (user && pid && !isDemoModeRef.current && hadPersistedAudio) {
      try {
        const updated = await api.projects.update(pid, { audioAssetId: null });
        setCurrentProject((prev) => {
          if (!prev || prev.id !== pid) return prev;
          return {
            ...prev,
            audioFileName: updated.audioFileName,
            audioAssetId: updated.audioAssetId,
            audioUrl: updated.audioUrl,
            updatedAt: updated.updatedAt,
          };
        });
      } catch {
        showToast(t('removeProjectAudioFailed'), 'error');
        markDirty();
        try {
          const fresh = await api.projects.get(pid);
          setCurrentProject((prev) =>
            prev && prev.id === pid ? { ...fresh, settings: prev.settings } : fresh,
          );
          const url = fresh.audioUrl;
          const nameBase = fresh.audioFileName?.replace(/\.[^/.]+$/, '') ?? '';
          if (am && url && fresh.audioFileName) {
            loadedUrlRef.current = url;
            loadedUrlTrackNameRef.current = nameBase;
            const loadGen = ++projectAudioLoadGenerationRef.current;
            setIsProjectAudioLoading(true);
            void am
              .loadUrl(url)
              .then(() => {
                if (loadGen !== projectAudioLoadGenerationRef.current) return;
                setTrackName(nameBase);
              })
              .catch((e) => {
                if (loadGen !== projectAudioLoadGenerationRef.current) return;
                if (isSupersededAudioLoad(e)) return;
              })
              .finally(() => {
                if (loadGen !== projectAudioLoadGenerationRef.current) return;
                setIsProjectAudioLoading(false);
              });
          }
        } catch {
          /* ignore */
        }
        return;
      }
    } else {
      markDirty();
    }
  }, [user, showToast, t, markDirty]);

  const handleProjectNavigate = useCallback(async (id: string) => {
    navigate(`/projects/${id}`);
    setIsProjectLoading(true);
    try {
      const project = await api.projects.get(id);
      await handleProjectLoad(project);
    } catch {
      navigate('/projects/new', { replace: true });
    } finally {
      setIsProjectLoading(false);
    }
  }, [handleProjectLoad, navigate]);

  // Same "anything to lose" condition as the beforeunload guard below, but for in-app SPA
  // navigation (e.g. clicking the logo), which beforeunload never sees. REPLACE actions are
  // excluded because useProjectRouting uses them to sync the URL to the current project id
  // without actually leaving the editor.
  const shouldBlockNavigation = useCallback<BlockerFunction>(({ currentLocation, nextLocation, historyAction }) => {
    if (historyAction === 'REPLACE') return false;
    if (currentLocation.pathname === nextLocation.pathname) return false;
    return isDirtyRef.current || isProjectAudioUploadingRef.current;
  }, [isDirtyRef, isProjectAudioUploadingRef]);
  const navigationBlocker = useBlocker(shouldBlockNavigation);

  // Kept in sync via effect so async code can read the router's *current* blocker
  // state/object instead of one closed over earlier. blockerActiveRef also gates
  // useProjectRouting's id-assigned-on-save URL sync below: that REPLACE navigate must not
  // fire while a blocked navigation is mid-proceed(), or it races the in-flight navigate()
  // and wins, silently cancelling the user's "leave" before it ever commits. React-router
  // flips the blocker back to 'unblocked' at the exact moment the real navigation actually
  // commits, so tying suppression to blocker state - not to our own guessed timing - is the
  // only way to close that window correctly.
  const navigationBlockerRef = useRef(navigationBlocker);
  const blockerActiveRef = useRef(navigationBlocker.state !== 'unblocked');
  useEffect(() => {
    navigationBlockerRef.current = navigationBlocker;
    blockerActiveRef.current = navigationBlocker.state !== 'unblocked';
  }, [navigationBlocker]);

  useProjectRouting({
    projectId,
    demoProjectId,
    authLoading,
    canEditDemoProject,
    user,
    currentProject,
    onProjectLoad: handleProjectLoad,
    onProjectLoadingChange: setIsProjectLoading,
    onDemoModeChange: setIsDemoMode,
    onProjectNameChange: setProjectName,
    navigate,
    suppressUrlSyncRef: blockerActiveRef,
    quickMode,
  });

  const uploadInlineImages = useInlineImageUpload(api.projects.uploadImage);

  const uploadPendingProjectAudio = useCallback((projectId: string, file: File) => {
    const existingUpload = audioUploadInFlightRef.current;
    if (existingUpload && existingUpload.projectId === projectId && existingUpload.file === file) {
      return existingUpload.promise;
    }

    const promise = api.projects.uploadAudio(projectId, file);
    audioUploadInFlightRef.current = { projectId, file, promise };
    isProjectAudioUploadingRef.current = true;
    setIsProjectAudioUploading(true);
    showToast(t('audioUploadSaving'), 'info');

    const clearUpload = () => {
      if (audioUploadInFlightRef.current?.promise === promise) {
        audioUploadInFlightRef.current = null;
        isProjectAudioUploadingRef.current = false;
        setIsProjectAudioUploading(false);
      }
    };
    promise.then(
      () => {
        clearUpload();
        audioUploadBlockedRef.current = false;
        showToast(t('audioUploadSaved'), 'success');
      },
      () => {
        clearUpload();
        audioUploadBlockedRef.current = true;
        showToast(t('audioUploadFailed'), 'error');
      },
    );

    return promise;
  }, [showToast, t]);

  const handleProjectSave = useCallback(async (name: string, options?: { awaitThumbnail?: boolean; layersOverride?: Layer[] }): Promise<Project | null> => {
    if (!userRef.current) {
      showToast(t('loginToSave'));
      return null;
    }
    const untitledLabel = t('untitledProject');
    const trimmedIncoming = name.trim();
    const isUnsetName =
      !trimmedIncoming ||
      trimmedIncoming === untitledLabel ||
      trimmedIncoming === 'Untitled';

    const audioStem = ((): string | null => {
      const clip = (s: string) => stemFromAudioFileName(s).slice(0, MAX_PROJECT_NAME_LEN);
      const pendingOrLocal = pendingAudioUploadRef.current ?? loadedFileRef.current;
      if (pendingOrLocal?.name) {
        const s = clip(pendingOrLocal.name);
        if (s) return s;
      }
      if (currentProject?.audioFileName) {
        const s = clip(currentProject.audioFileName);
        if (s) return s;
      }
      if (pendingAccountAudioAssetId && loadedUrlTrackNameRef.current.trim()) {
        const s = clip(loadedUrlTrackNameRef.current);
        if (s) return s;
      }
      if (loadedUrlRef.current && loadedUrlTrackNameRef.current.trim()) {
        const s = clip(loadedUrlTrackNameRef.current);
        if (s) return s;
      }
      return null;
    })();

    const effectiveName =
      isUnsetName && audioStem
        ? audioStem
        : trimmedIncoming || untitledLabel;

    const baseSettings = buildProjectSettings(options?.layersOverride);
    const project = await ensureProjectForSave(effectiveName, baseSettings);
    let uploadAudioPatch: Partial<Project> = {};
    if (pendingAudioUploadRef.current) {
      const pendingFile = pendingAudioUploadRef.current;
      const up = await uploadPendingProjectAudio(project.id, pendingFile);
      if (pendingAudioUploadRef.current === pendingFile) {
        pendingAudioUploadRef.current = null;
        uploadAudioPatch = {
          audioFileName: up.audioFileName,
          ...(up.audioAssetId ? { audioAssetId: up.audioAssetId } : {}),
          ...(up.audioUrl ? { audioUrl: up.audioUrl } : {}),
        };
        loadedFileRef.current = null;
        if (up.audioUrl) {
          loadedUrlRef.current = up.audioUrl;
          loadedUrlTrackNameRef.current = (up.audioFileName ?? 'track').replace(/\.[^/.]+$/, '');
          setTrackName(loadedUrlTrackNameRef.current);
          // Do not call `loadUrl` here: the engine already holds the decoded buffer from `loadFile`.
          // Re-loading would clear output (stop playback) and re-decode the same audio from the network.
        }
      }
    }
    const { layers: uploadedLayers, changed } = await uploadInlineImages(project.id, baseSettings.layers);
    if (changed) setLayers(uploadedLayers);
    const settings = buildProjectSettings(uploadedLayers);
    const updated = await api.projects.update(project.id, {
      name: effectiveName,
      settings,
      ...(pendingAccountAudioAssetId ? { audioAssetId: pendingAccountAudioAssetId } : {}),
    });
    if (pendingAccountAudioAssetId) {
      setPendingAccountAudioAssetId(null);
    }
    setCurrentProject({ ...updated, ...uploadAudioPatch });
    if (pendingAudioUploadRef.current) {
      markDirty();
    } else {
      markPristine();
    }

    // Fire-and-forget thumbnail upload — non-blocking (JPEG aspect matches project canvas)
    const viz = visualizerRef.current;
    const thumbnailUpload = viz
      ? viz.snapshotAsync(aspectRatio).then(blob => api.projects.uploadThumbnail(project.id, blob)).catch(() => {})
      : undefined;
    if (options?.awaitThumbnail && thumbnailUpload) {
      await thumbnailUpload;
    }
    return updated;
  }, [user, buildProjectSettings, ensureProjectForSave, uploadPendingProjectAudio, uploadInlineImages, showToast, t, markDirty, markPristine, pendingAccountAudioAssetId, currentProject, aspectRatio]);

  const handleCreateLayerTemplate = useCallback(async () => {
    if (!user || user.role !== 'admin') return;
    try {
      const name = projectName || currentProject?.name || t('untitledProject');
      const saved = await handleProjectSave(name, { awaitThumbnail: true });
      const projectIdForTemplate = saved?.id ?? currentProject?.id;
      if (!projectIdForTemplate) return;
      await api.layerTemplates.createFromProject(projectIdForTemplate, saved?.name ?? name);
      showToast(t('layerTemplateSaved'), 'success');
    } catch {
      showToast(t('layerTemplateSaveFailed'), 'error');
    }
  }, [currentProject, handleProjectSave, projectName, showToast, t, user]);

  const handleSaveAsMyComposition = useCallback(async () => {
    if (!user || !currentProject?.id) return;
    try {
      const name = projectName || currentProject.name || t('untitledProject');
      const saved = await handleProjectSave(name, { awaitThumbnail: true });
      const projectIdForComposition = saved?.id ?? currentProject.id;
      const wasComposition = Boolean(saved?.isLayerComposition ?? currentProject.isLayerComposition);
      const updated = await api.projects.update(projectIdForComposition, {
        isLayerComposition: !wasComposition,
      });
      setCurrentProject(updated);
      showToast(t(wasComposition ? 'myCompositionRemoved' : 'myCompositionSaved'), 'success');
    } catch {
      showToast(t('myCompositionSaveFailed'), 'error');
    }
  }, [currentProject, handleProjectSave, projectName, showToast, t, user]);

  const handleToggleDemoProject = useCallback(async () => {
    if (!user || user.role !== 'admin' || !currentProject?.id) return;
    const updated = await api.projects.update(currentProject.id, {
      isDemoProject: !Boolean(currentProject.isDemoProject),
    });
    setCurrentProject(updated);
  }, [user, currentProject]);

  const handleGeneratePreviewClip = useCallback(async () => {
    if (!user || user.role !== 'admin' || !currentProject?.id) return;
    showToast(t('demoPreviewClipGenerating'), 'info');
    try {
      const settings = buildProjectSettings();
      const blob = await generatePreviewClip({
        layers: settings.layers,
        transform: { ...DEFAULT_TRANSFORM, ...(settings.transform as Partial<EffectTransform>) },
        cropToDefaultRatio: settings.cropToDefaultRatio,
        backgroundColor: settings.backgroundColor,
        sensitivity: settings.sensitivity,
        smoothing: settings.smoothing,
        crossingDetectors: settings.crossingDetectors,
        aspectRatio: settings.aspectRatio,
      });
      await api.projects.uploadPreviewClip(currentProject.id, blob);
      showToast(t('demoPreviewClipGenerated'), 'success');
    } catch {
      showToast(t('demoPreviewClipFailed'), 'error');
    }
  }, [user, currentProject, buildProjectSettings, showToast, t]);

  const handleAutoSave = useCallback(async () => {
    if (!isDirtyRef.current || !currentProject || !user || isDemoModeRef.current) return;
    if (debounceTimerRef.current) return; // user is still actively changing
    // A pending audio upload already failed (e.g. storage limit exceeded) — retrying the same
    // file every 3s would just repeat the same failure. Wait for a manual Save or a new file.
    if (pendingAudioUploadRef.current && audioUploadBlockedRef.current) return;
    try {
      await handleProjectSave(projectName || currentProject.name);
    } catch {
      // Already surfaced via uploadPendingProjectAudio's toast (or will be on next manual save).
    }
  }, [currentProject, user, projectName, handleProjectSave]);

  const handleUndo = useCallback(() => {
    undo(applyVisualSnapshot);
  }, [undo, applyVisualSnapshot]);

  const handleRedo = useCallback(() => {
    redo(applyVisualSnapshot);
  }, [redo, applyVisualSnapshot]);

  const handleGlobalSave = useCallback(async () => {
    if (!user) return;
    try {
      await handleProjectSave(projectName || t('untitledProject'));
    } catch (err: any) {
      showToast(t(err?.message ?? 'saveError'), 'error');
    }
  }, [user, projectName, handleProjectSave, t, showToast]);

  const [savingBeforeLeave, setSavingBeforeLeave] = useState(false);

  const handleSaveAndLeave = useCallback(async () => {
    if (navigationBlocker.state !== 'blocked') return;
    const blockedLocation = navigationBlocker.location;
    setSavingBeforeLeave(true);
    try {
      await handleProjectSave(projectName || currentProject?.name || t('untitledProject'));
      const liveBlocker = navigationBlockerRef.current;
      if (liveBlocker.state === 'blocked') {
        liveBlocker.proceed();
      } else {
        // Shouldn't happen - blockerActiveRef (passed to useProjectRouting as
        // suppressUrlSyncRef) keeps its competing URL-sync REPLACE suppressed for as long as
        // this blocker is 'blocked'/'proceeding' - but fall back to an explicit navigate
        // rather than calling a proceed() bound to a stale state.
        navigate(blockedLocation);
      }
    } catch (err: any) {
      showToast(t(err?.message ?? 'saveError'), 'error');
    } finally {
      setSavingBeforeLeave(false);
    }
  }, [navigationBlocker, handleProjectSave, projectName, currentProject, t, showToast, navigate]);

  const handleInvalidDrop = useCallback(() => {
    showToast(t('pleaseDropAudio'));
  }, [showToast, t]);

  const guardedFileLoad = useCallback((file: File) => {
    if (projectLockedForRecording) return;
    void handleFileLoad(file);
  }, [handleFileLoad, projectLockedForRecording]);

  const guardedMicToggle = useCallback(() => {
    if (projectLockedForRecording) return;
    void handleMicToggle();
  }, [handleMicToggle, projectLockedForRecording]);

  const guardedDisplayToggle = useCallback(() => {
    if (projectLockedForRecording) return;
    void handleDisplayToggle();
  }, [handleDisplayToggle, projectLockedForRecording]);

  const guardedSensitivityChange = useCallback((value: number) => {
    if (projectLockedForRecording) return;
    handleSensitivityChange(value);
  }, [handleSensitivityChange, projectLockedForRecording]);

  const guardedSmoothingChange = useCallback((value: number) => {
    if (projectLockedForRecording) return;
    handleSmoothingChange(value);
  }, [handleSmoothingChange, projectLockedForRecording]);

  const guardedCrossingDetectorsChange = useCallback((detectors: CrossingConfig[]) => {
    if (projectLockedForRecording) return;
    handleCrossingDetectorsChange(detectors);
  }, [handleCrossingDetectorsChange, projectLockedForRecording]);

  const guardedTransformChange = useCallback((patch: Partial<EffectTransform>) => {
    if (projectLockedForRecording) return;
    handleTransformChange(patch);
  }, [handleTransformChange, projectLockedForRecording]);

  const guardedProcessingChange = useCallback((patch: Partial<ProcessorChainFields>) => {
    if (projectLockedForRecording) return;
    handleProcessingChange(patch);
  }, [handleProcessingChange, projectLockedForRecording]);

  const guardedActiveLayerNudge = useCallback((dxPercent: number, dyPercent: number) => {
    if (projectLockedForRecording) return;
    handleActiveLayerNudge(dxPercent, dyPercent);
  }, [handleActiveLayerNudge, projectLockedForRecording]);

  const guardedTimelineModeChange = useCallback((value: boolean) => {
    if (projectLockedForRecording) return;
    setTimelineMode(value);
  }, [projectLockedForRecording]);

  const guardedLayerAdd = useCallback((type: LayerKind = 'effect', variant?: EffectName | SpectrumStyle | ThreeDEffectName) => {
    if (projectLockedForRecording) return;
    handleLayerAdd(type, variant);
  }, [handleLayerAdd, projectLockedForRecording]);

  const guardedSavedAiEffectLayerAdd = useCallback((effect: SavedAiEffect) => {
    if (projectLockedForRecording) return;
    handleSavedAiEffectLayerAdd(effect);
  }, [handleSavedAiEffectLayerAdd, projectLockedForRecording]);

  const guardedGlobalAiEffectLayerAdd = useCallback((effect: GlobalAiEffect) => {
    if (projectLockedForRecording) return;
    handleGlobalAiEffectLayerAdd(effect);
  }, [handleGlobalAiEffectLayerAdd, projectLockedForRecording]);

  const guardedCustomCodeLayerAdd = useCallback(() => {
    if (projectLockedForRecording) return;
    handleCustomCodeLayerAdd();
  }, [handleCustomCodeLayerAdd, projectLockedForRecording]);

  const guardedLayersRandomize = useCallback(() => {
    if (projectLockedForRecording) return;
    requestLayersRandomize();
  }, [requestLayersRandomize, projectLockedForRecording]);

  const guardedLayerTemplateAdd = useCallback(() => {
    if (projectLockedForRecording) return;
    setLayerTemplatePickerOpen(true);
  }, [projectLockedForRecording]);

  const guardedLayerRemove = useCallback((id: string) => {
    if (projectLockedForRecording) return;
    handleLayerRemove(id);
  }, [handleLayerRemove, projectLockedForRecording]);

  const guardedLayerCopy = useCallback((layer: Layer) => {
    if (projectLockedForRecording) return;
    handleLayerCopy(layer);
  }, [handleLayerCopy, projectLockedForRecording]);

  const guardedLayerChange = useCallback((id: string, patch: Parameters<typeof handleLayerChange>[1]) => {
    if (projectLockedForRecording) return;
    handleLayerChange(id, patch);
  }, [handleLayerChange, projectLockedForRecording]);

  const guardedLayerReorder = useCallback((from: number, to: number) => {
    if (projectLockedForRecording) return;
    handleLayerReorder(from, to);
  }, [handleLayerReorder, projectLockedForRecording]);

  const guardedImageUpload = useCallback(async (layerId: string, file: File, originalName: string, isAnimatedGif: boolean) => {
    if (projectLockedForRecording) return;
    await handleImageUpload(layerId, file, originalName, isAnimatedGif);
  }, [handleImageUpload, projectLockedForRecording]);

  const guardedAiEffectImageUpload = useCallback(async (file: File): Promise<string> => {
    if (projectLockedForRecording) throw new Error('locked');
    return handleAiEffectImageUpload(file);
  }, [handleAiEffectImageUpload, projectLockedForRecording]);

  const guardedProjectLayerColorChange = useCallback((index: number, newHex: string) => {
    if (projectLockedForRecording) return;
    handleProjectLayerColorChangeByIndex(index, newHex);
  }, [handleProjectLayerColorChangeByIndex, projectLockedForRecording]);

  const guardedProjectLayerColorRemove = useCallback((index: number) => {
    if (projectLockedForRecording) return;
    handleProjectLayerColorRemoveByIndex(index);
  }, [handleProjectLayerColorRemoveByIndex, projectLockedForRecording]);

  const guardedProjectLayerColorAdd = useCallback(() => {
    if (projectLockedForRecording) return;
    handleProjectLayerColorAdd();
  }, [handleProjectLayerColorAdd, projectLockedForRecording]);

  const guardedProjectPalettePresetSelect = useCallback((colors: string[]) => {
    if (projectLockedForRecording) return;
    handleProjectPalettePresetSelect(colors);
  }, [handleProjectPalettePresetSelect, projectLockedForRecording]);

  const guardedSelectAccountAudio = useCallback((item: UserAudioListItem) => {
    if (projectLockedForRecording) return;
    void handleSelectAccountAudio(item);
  }, [handleSelectAccountAudio, projectLockedForRecording]);

  const guardedRemoveProjectAudio = useCallback(() => {
    if (projectLockedForRecording) return;
    void handleRemoveProjectAudio();
  }, [handleRemoveProjectAudio, projectLockedForRecording]);

  const guardedLayerTemplateApply = useCallback((entry: { id: string; kind: 'template' | 'composition' }) => {
    if (projectLockedForRecording) return;
    void handleLayerTemplateApply(entry);
  }, [handleLayerTemplateApply, projectLockedForRecording]);

  const guardedBackgroundColorChange = useCallback((value: string) => {
    if (projectLockedForRecording) return;
    setBackgroundColor(value);
  }, [projectLockedForRecording]);

  const guardedAspectRatioChange = useCallback((value: AspectRatio) => {
    if (projectLockedForRecording) return;
    setAspectRatio(value);
  }, [projectLockedForRecording]);

  const guardedCropToDefaultRatioChange = useCallback((value: boolean) => {
    if (projectLockedForRecording) return;
    setCropToDefaultRatio(value);
  }, [projectLockedForRecording]);

  const guardedUndo = useCallback(() => {
    if (projectLockedForRecording) return;
    handleUndo();
  }, [handleUndo, projectLockedForRecording]);

  const guardedRedo = useCallback(() => {
    if (projectLockedForRecording) return;
    handleRedo();
  }, [handleRedo, projectLockedForRecording]);

  const guardedGlobalSave = useCallback(async () => {
    if (projectLockedForRecording) return;
    await handleGlobalSave();
  }, [handleGlobalSave, projectLockedForRecording]);

  const guardedAutoSave = useCallback(async () => {
    if (projectLockedForRecording) return;
    await handleAutoSave();
  }, [handleAutoSave, projectLockedForRecording]);

  const { isDragOver } = useAudioFileDrop({
    onAudioFileDrop: guardedFileLoad,
    onInvalidFileDrop: handleInvalidDrop,
  });

  useEditorHotkeys({
    handlers: {
      handlePlayPause,
      handleFullscreen,
      handleRecordToggle: handleRecordHotkey,
      handleUndo: guardedUndo,
      handleRedo: guardedRedo,
      handleGlobalSave: guardedGlobalSave,
      handleAutoSave: guardedAutoSave,
      // Quick Create (quickMode) locks the project to its one `aiQuickCreate` layer — there's no
      // "add layer" UI to recover from an accidental delete/duplicate there (LayersSidebar isn't
      // rendered), so both hotkeys are no-ops in that mode instead of silently breaking the
      // single-layer invariant QuickEffectSections.tsx relies on.
      handleLayerCopy: quickMode ? () => {} : guardedLayerCopy,
      handleLayerRemove: quickMode ? () => {} : guardedLayerRemove,
      handleLayerNudge: guardedActiveLayerNudge,
    },
    layers,
    activeLayerId,
    isDirtyRef,
    isUnloadBlockedRef: isProjectAudioUploadingRef,
  });

  const resetProjectContext = useCallback((options?: { navigateToNew?: boolean; replace?: boolean }) => {
    const stopAllPromise = audioManagerRef.current?.stopAll();
    if (stopAllPromise) {
      void stopAllPromise.catch(() => {});
    }
    loadedFileRef.current = null;
    loadedUrlRef.current = null;
    loadedUrlTrackNameRef.current = '';
    pendingAudioUploadRef.current = null;
    audioUploadInFlightRef.current = null;
    isProjectAudioUploadingRef.current = false;
    setIsProjectAudioUploading(false);
    setPendingAccountAudioAssetId(null);
    demoAudioUrl.current = null;
    setTrackName('');
    setLocalAudioPickNonce(0);
    setIsPlaying(false);
    setIsMicActive(false);
    currentTimeRef.current = 0;
    setCurrentProject(null);
    setProjectName('');
    setIsDemoMode(false);
    setLayers([createDefaultSpectrumLayer()]);
    setBackgroundColor(DEFAULT_BACKGROUND_COLOR);
    setSensitivity(DEFAULT_AUDIO_SENSITIVITY);
    setSmoothing(DEFAULT_AUDIO_SMOOTHING);
    setAspectRatio('16:9');
    setTimelineMode(false);
    setTransform({ ...DEFAULT_TRANSFORM });
    setIsProjectAudioLoading(false);
    audioManagerRef.current?.setSensitivity(DEFAULT_AUDIO_SENSITIVITY);
    audioManagerRef.current?.setSmoothing(DEFAULT_AUDIO_SMOOTHING);
    setCrossingDetectors([...DEFAULT_CROSSING_DETECTORS]);
    audioManagerRef.current?.setCrossingDetectors([...DEFAULT_CROSSING_DETECTORS]);
    resetForExternalState();
    if (options?.navigateToNew) {
      navigate('/projects/new', { replace: options.replace ?? false });
    }
  }, [navigate, resetForExternalState]);

  const handleProjectClear = useCallback(() => {
    resetProjectContext({ navigateToNew: true });
  }, [resetProjectContext]);

  const handleAdminCompareVideoPick = useCallback((file: File | null) => {
    setAdminCompareVideoUrl((prev) => {
      if (prev) URL.revokeObjectURL(prev);
      if (!file) return null;
      return URL.createObjectURL(file);
    });
  }, []);

  useEffect(() => {
    return () => {
      if (adminCompareVideoUrl) URL.revokeObjectURL(adminCompareVideoUrl);
    };
  }, [adminCompareVideoUrl]);

  useEffect(() => {
    if (authLoading || user || demoProjectId) return;
    if (projectId) {
      resetProjectContext({ navigateToNew: true, replace: true });
      return;
    }
    if (currentProject) {
      resetProjectContext();
    }
  }, [authLoading, user, projectId, demoProjectId, currentProject, resetProjectContext]);

  const [openAdminCompare, setOpenAdminCompare] = useState(false);
  const [adminCompareUnlocked, setAdminCompareUnlocked] = useState(false);

  // Secret reveal for the admin "Compare video" button — see docs/ADMIN_ROLES_AND_BANS.md.
  useEffect(() => {
    if (user?.role !== 'admin') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.ctrlKey && e.altKey && e.shiftKey && e.code === 'Digit9') {
        e.preventDefault();
        setAdminCompareUnlocked((prev) => {
          if (prev) setOpenAdminCompare(false);
          return !prev;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [user?.role]);

  return (
    <div id="app">
      <TopBarSlot>
        <ProjectTopBarActions
          currentProject={currentProject}
          projectName={projectName}
          onProjectNameChange={setProjectName}
          onProjectNavigate={handleProjectNavigate}
          onProjectSave={handleProjectSave}
          onProjectClear={handleProjectClear}
          isDemo={isDemoMode}
          isRecording={isRecording}
          recDurationMs={recDurationMs}
          canToggleDemoProject={Boolean(user && user.role === 'admin' && currentProject?.id)}
          isPublishedDemo={Boolean(currentProject?.isDemoProject)}
          onToggleDemoProject={handleToggleDemoProject}
          canGeneratePreviewClip={Boolean(user && user.role === 'admin' && currentProject?.id)}
          onGeneratePreviewClip={handleGeneratePreviewClip}
          canCreateLayerTemplate={Boolean(user && user.role === 'admin')}
          onCreateLayerTemplate={handleCreateLayerTemplate}
          canSaveAsMyComposition={Boolean(user && currentProject?.id && !isDemoMode && !quickMode)}
          isMyComposition={Boolean(currentProject?.isLayerComposition)}
          onSaveAsMyComposition={handleSaveAsMyComposition}
          isAudioUploading={isProjectAudioUploading}
        />
      </TopBarSlot>
      <div id="main">
        <div className={`sidebar-wrapper sidebar-wrapper--left${leftSidebarOpen ? '' : ' closed'}`}>
          <Sidebar
            sourceType={sourceType}
            isMicActive={isMicActive}
            isRecording={isRecording}
            projectLocked={projectLockedForRecording}
            sensitivity={sensitivity}
            smoothing={smoothing}
            crossingDetectors={crossingDetectors}
            onCrossingDetectorsChange={guardedCrossingDetectorsChange}
            audioManager={audioManager}
            aspectRatio={aspectRatio}
            onFileLoad={guardedFileLoad}
            onMicToggle={guardedMicToggle}
            onDisplayToggle={guardedDisplayToggle}
            onSensitivityChange={guardedSensitivityChange}
            onSmoothingChange={guardedSmoothingChange}
            backgroundColor={backgroundColor}
            onBackgroundColorChange={guardedBackgroundColorChange}
            onAspectRatioChange={guardedAspectRatioChange}
            cropToDefaultRatio={cropToDefaultRatio}
            onCropToDefaultRatioChange={guardedCropToDefaultRatioChange}
            transform={transform}
            onTransformChange={guardedTransformChange}
            processing={processing}
            onProcessingChange={guardedProcessingChange}
            exportResolution={exportResolution}
            onExportResolutionChange={setExportResolution}
            recordQuality={recordQuality}
            onRecordQualityChange={setRecordQuality}
            onRecordToggle={handleRecordToggle}
            duration={duration}
            onLocalExport={handleLocalExport}
            timelineMode={timelineMode}
            onTimelineModeChange={guardedTimelineModeChange}
            accountAudioItems={accountAudioItems}
            accountAudioListLoading={accountAudioListLoading}
            onRequestAccountAudioList={requestAccountAudioList}
            selectedAccountAudioKey={
              pendingAccountAudioAssetId
                ? `asset:${pendingAccountAudioAssetId}`
                : projectAudioSelectionKey(currentProject)
            }
            onSelectAccountAudio={guardedSelectAccountAudio}
            accountAudioPickerEnabled={Boolean(user && !isDemoMode)}
            accountAudioDecodeLoading={isProjectAudioLoading}
            layers={layers}
            onProjectLayerColorChange={guardedProjectLayerColorChange}
            onProjectLayerColorRemove={guardedProjectLayerColorRemove}
            onProjectLayerColorAdd={guardedProjectLayerColorAdd}
            onProjectPalettePresetSelect={guardedProjectPalettePresetSelect}
            onUploadAiEffectImage={guardedAiEffectImageUpload}
            onRemoveProjectAudio={guardedRemoveProjectAudio}
            showRemoveProjectAudio={
              Boolean(currentProject?.audioFileName || currentProject?.audioAssetId) ||
              Boolean(pendingAccountAudioAssetId) ||
              localAudioPickNonce > 0
            }
            userRole={user?.role ?? 'user'}
            extraSections={quickMode ? (
              <QuickEffectSections
                layer={layers[0]}
                projectId={currentProject?.id}
                userRole={user?.role ?? 'user'}
                getAiEffectRuntimeIssue={(layerId, effectName) => visualizerRef.current?.getEffectRuntimeIssue(layerId, effectName) ?? null}
                onLayerChange={guardedLayerChange}
                onUploadAiEffectImage={guardedAiEffectImageUpload}
              />
            ) : undefined}
            hideTimelineMode={quickMode}
            collapseAudioSectionsByDefault={quickMode}
          />
        </div>
        <SidebarToggle
          side="left"
          isOpen={leftSidebarOpen}
          onToggle={toggleLeftSidebar}
          titleWhenOpen={t('hideLeftPanel')}
          titleWhenClosed={t('showLeftPanel')}
        />
        <div id="canvas-column">
          <CanvasArea
            canvasRef={canvasRef}
            isDragOver={projectLockedForRecording ? false : isDragOver}
            aspectRatio={aspectRatio}
            cropToDefaultRatio={cropToDefaultRatio}
            globalTransform={transform}
            activeLayer={projectLockedForRecording ? null : activeLayer}
            layers={layers}
            getPlaybackTimeSec={() => currentTimeRef.current}
            onActiveLayerTransformChange={projectLockedForRecording ? undefined : handleActiveLayerTransformChange}
            onActiveLayerChange={projectLockedForRecording ? undefined : handleActiveLayerChange}
          />
          <PlaybackPanels
            audioManager={audioManager}
            timelineMode={timelineMode}
            sourceType={sourceType}
            layers={layers}
            activeLayerId={activeLayerId}
            onLayerSelect={setActiveLayerId}
            onLayerChange={guardedLayerChange}
            isPlaying={isPlaying}
            isAudioLoading={isProjectAudioLoading}
            duration={duration}
            volume={volume}
            isMuted={isMuted}
            loop={loop}
            trackName={trackName}
            previewWidth={previewWidth}
            onPlayPause={handlePlayPause}
            onSeek={handleSeek}
            onVolumeChange={handleVolumeChange}
            onMuteToggle={handleMuteToggle}
            onLoopToggle={handleLoopToggle}
            onFullscreen={handleFullscreen}
            onPreviewWidthChange={handlePreviewWidthChange}
          />
          {user?.role === 'admin' && adminCompareUnlocked && (
            <button
              className="btn btn--admin-compare-toggle"
              onClick={() => setOpenAdminCompare(!openAdminCompare)}
            >
              Compare video
            </button>
          )}
          {user?.role === 'admin' && adminCompareUnlocked && openAdminCompare && (
            <div className="admin-compare-mini">
              <div className="admin-compare-mini-head">
                <input
                  type="file"
                  accept="video/*"
                  onChange={(event) => handleAdminCompareVideoPick(event.target.files?.[0] ?? null)}
                />
                <button
                  className="btn"
                  disabled={!adminCompareVideoUrl}
                  onClick={() => {
                    if (!isPlaying) {
                      void handlePlayPause();
                    }
                  }}
                >
                  Sync start
                </button>
              </div>
              {adminCompareVideoUrl && (
                <video
                  ref={adminCompareVideoRef}
                  src={adminCompareVideoUrl}
                  className="admin-compare-mini-video"
                  muted
                  playsInline
                  controls
                />
              )}
            </div>
          )}
        </div>
        {!quickMode && (
          <>
            <SidebarToggle
              side="right"
              isOpen={rightSidebarOpen}
              onToggle={toggleRightSidebar}
              titleWhenOpen={t('hideRightPanel')}
              titleWhenClosed={t('showRightPanel')}
            />
            <div className={`sidebar-wrapper sidebar-wrapper--right${rightSidebarOpen ? '' : ' closed'}`}>
              <LayersSidebar
                projectLocked={projectLockedForRecording}
                layers={layers}
                globalSensitivity={sensitivity}
                globalSmoothing={smoothing}
                crossingDetectors={crossingDetectors}
                userRole={user?.role ?? 'user'}
                aiEffectsEnabled={user?.aiEffectsEnabled ?? false}
                isGuest={!user}
                getAiEffectRuntimeIssue={(layerId, effectName) => visualizerRef.current?.getEffectRuntimeIssue(layerId, effectName) ?? null}
                activeLayerId={activeLayerId}
                onLayerSelect={setActiveLayerId}
                timelineMode={timelineMode}
                duration={duration}
                onLayerAdd={guardedLayerAdd}
                onSavedAiEffectLayerAdd={guardedSavedAiEffectLayerAdd}
                onGlobalAiEffectLayerAdd={guardedGlobalAiEffectLayerAdd}
                onCustomCodeLayerAdd={guardedCustomCodeLayerAdd}
                onLayersRandomize={guardedLayersRandomize}
                onLayerTemplateAdd={guardedLayerTemplateAdd}
                onLayerRemove={guardedLayerRemove}
                onLayerCopy={guardedLayerCopy}
                onLayerChange={guardedLayerChange}
                onLayerReorder={guardedLayerReorder}
                onImageUpload={guardedImageUpload}
                onUploadAiEffectImage={guardedAiEffectImageUpload}
              />
            </div>
          </>
        )}
        {isProjectLoading && (
          <Loader variant="overlay" label={t('loading')} />
        )}
        {layerTemplatePickerOpen && (
          <LayerTemplatePickerModal
            onClose={() => setLayerTemplatePickerOpen(false)}
            onSelect={guardedLayerTemplateApply}
          />
        )}
        {randomizeConfirmOpen && (
          <Modal title={t('randomizeConfirmTitle')} onClose={() => setRandomizeConfirmOpen(false)}>
            <DangerConfirmContent
              warning={t('randomizeConfirmWarning')}
              confirmLabel={t('randomizeConfirmButton')}
              cancelLabel={t('cancel')}
              onCancel={() => setRandomizeConfirmOpen(false)}
              onConfirm={() => { setRandomizeConfirmOpen(false); handleLayersRandomize(); }}
            />
          </Modal>
        )}
        {navigationBlocker.state === 'blocked' && (
          <Modal title={t('unsavedChangesTitle')} onClose={() => { if (!savingBeforeLeave) navigationBlocker.reset(); }}>
            <div className="auth-form auth-form--danger">
              <p className="auth-notice auth-notice--danger">{t('unsavedChangesWarning')}</p>
              <div className="modal-actions">
                {user && (
                  <button
                    type="button"
                    className="btn-full"
                    disabled={savingBeforeLeave}
                    onClick={handleSaveAndLeave}
                  >
                    {t('unsavedChangesSaveAndLeave')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn-full btn-danger"
                  disabled={savingBeforeLeave}
                  onClick={() => navigationBlocker.proceed()}
                >
                  {t('unsavedChangesLeave')}
                </button>
              </div>
            </div>
          </Modal>
        )}
      </div>
    </div>
  );
}
