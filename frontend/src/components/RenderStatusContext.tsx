import { createContext, useContext, useRef, useState, useEffect, useCallback, type ReactNode } from 'react';
import { api } from '../api/client.js';
import { triggerDownload } from '../utils/download.js';

export type RenderJobState =
  | { phase: 'idle' }
  | { phase: 'queued'; jobId: string; queuePosition: number }
  | { phase: 'rendering'; jobId: string; progress: number }
  | { phase: 'done'; jobId: string }
  | { phase: 'error'; jobId: string; message: string };

export type LocalRenderPhase =
  | 'preparing'
  | 'preroll'
  | 'rendering'
  | 'audio'
  | 'finalizing';

/** Description of how the finished file became available to the user. */
export type LocalRenderResult =
  | { kind: 'saved'; fileName: string }
  | { kind: 'downloaded'; fileName: string };

export type LocalRenderState =
  | { phase: 'idle' }
  | {
      phase: 'rendering';
      framesEncoded: number;
      totalFrames: number;
      stage: LocalRenderPhase;
      etaSec?: number;
    }
  | { phase: 'done'; result: LocalRenderResult }
  | { phase: 'cancelled' }
  | { phase: 'error'; message: string };

interface RenderStatusCtx {
  renderState: RenderJobState;
  localRenderState: LocalRenderState;
  renderProjectName: string;
  notifyRenderStarted: (jobId: string, projectName: string) => void;
  notifyRenderFailed: (message: string) => void;
  setLocalRenderState: (state: LocalRenderState) => void;
  resetLocalRender: () => void;
  resetRender: () => void;
  cancelRender: () => void;
  registerLocalCancel: (cancel: (() => void) | null) => void;
  cancelLocalRender: () => void;
}

type StatusResponse = { status: string; progress: number; error?: string; queuePosition?: number };

const RenderStatusContext = createContext<RenderStatusCtx>({
  renderState: { phase: 'idle' },
  localRenderState: { phase: 'idle' },
  renderProjectName: '',
  notifyRenderStarted: () => {},
  notifyRenderFailed: () => {},
  setLocalRenderState: () => {},
  resetLocalRender: () => {},
  resetRender: () => {},
  cancelRender: () => {},
  registerLocalCancel: () => {},
  cancelLocalRender: () => {},
});

const JOB_NAME_KEY = 'ml_render_job_name';

export function RenderStatusProvider({ children }: { children: ReactNode }) {
  const [renderState, setRenderState] = useState<RenderJobState>({ phase: 'idle' });
  const [localRenderState, setLocalRenderState] = useState<LocalRenderState>({ phase: 'idle' });
  const [renderProjectName, setRenderProjectName] = useState('');
  const renderPollRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const downloadedDoneJobsRef = useRef<Set<string>>(new Set());
  const localCancelRef = useRef<(() => void) | null>(null);

  const registerLocalCancel = useCallback((cancel: (() => void) | null) => {
    localCancelRef.current = cancel;
  }, []);

  const cancelLocalRender = useCallback(() => {
    const cancel = localCancelRef.current;
    if (!cancel) return;
    cancel();
  }, []);

  const clearPoll = useCallback(() => {
    if (renderPollRef.current !== null) {
      clearTimeout(renderPollRef.current);
      renderPollRef.current = null;
    }
  }, []);

  const applyStatus = useCallback((jobId: string, result: StatusResponse): void => {
    if (result.status === 'done') {
      activeJobIdRef.current = null;
      clearPoll();
      if (!downloadedDoneJobsRef.current.has(jobId)) {
        downloadedDoneJobsRef.current.add(jobId);
        triggerDownload(api.render.downloadUrl(jobId));
      }
      setRenderState({ phase: 'done', jobId });
      setTimeout(() => {
        setRenderState(prev => prev.phase === 'done' && prev.jobId === jobId ? { phase: 'idle' } : prev);
      }, 10_000);
      return;
    }

    if (result.status === 'error' || result.status === 'cancelled') {
      activeJobIdRef.current = null;
      clearPoll();
      setRenderState({ phase: 'error', jobId, message: result.error ?? 'Export failed' });
      return;
    }

    if (result.status === 'queued') {
      setRenderState({ phase: 'queued', jobId, queuePosition: result.queuePosition ?? 1 });
      return;
    }

    setRenderState({ phase: 'rendering', jobId, progress: result.progress ?? 0 });
  }, [clearPoll]);

  const hydrateFromServer = useCallback(async () => {
    try {
      const jobs = await api.render.list();
      const active = jobs.find(j => j.status === 'queued' || j.status === 'processing');
      if (active) {
        activeJobIdRef.current = active.id;
        if (active.status === 'queued') {
          setRenderState({ phase: 'queued', jobId: active.id, queuePosition: 1 });
        } else {
          setRenderState({ phase: 'rendering', jobId: active.id, progress: active.progress ?? 0 });
        }
        return;
      }

      setRenderState({ phase: 'idle' });
      activeJobIdRef.current = null;
      clearPoll();
    } catch {
      // Ignore temporary list failures.
    }
  }, [clearPoll]);

  const startPolling = useCallback((jobId: string) => {
    clearPoll();
    activeJobIdRef.current = jobId;
    let consecutiveErrors = 0;

    const poll = async () => {
      if (activeJobIdRef.current !== jobId) return;
      try {
        const result = await api.render.status(jobId, { signal: AbortSignal.timeout(8000) });
        if (activeJobIdRef.current !== jobId) return;
        consecutiveErrors = 0;
        applyStatus(jobId, result);
        if (activeJobIdRef.current === jobId) {
          const delay = result.status === 'queued' ? 2000 : 1000;
          renderPollRef.current = setTimeout(poll, delay);
        }
      } catch (err) {
        if (activeJobIdRef.current !== jobId) return;
        if (err instanceof Error && err.message === 'Job not found') {
          await hydrateFromServer();
          if (activeJobIdRef.current) startPolling(activeJobIdRef.current);
          return;
        }
        consecutiveErrors++;
        if (consecutiveErrors >= 3) {
          setRenderState({ phase: 'error', jobId, message: 'Connection lost' });
          activeJobIdRef.current = null;
          clearPoll();
          return;
        }
        renderPollRef.current = setTimeout(poll, 3000);
      }
    };

    renderPollRef.current = setTimeout(poll, 1000);
  }, [applyStatus, clearPoll, hydrateFromServer]);

  const notifyRenderStarted = useCallback((jobId: string, projectName: string) => {
    localStorage.setItem(JOB_NAME_KEY, projectName);
    setRenderProjectName(projectName);
    setRenderState({ phase: 'rendering', jobId, progress: 0 });
    startPolling(jobId);
  }, [startPolling]);

  const resetRender = useCallback(() => {
    clearPoll();
    activeJobIdRef.current = null;
    setRenderState({ phase: 'idle' });
  }, [clearPoll]);

  const notifyRenderFailed = useCallback((message: string) => {
    setRenderState({ phase: 'error', jobId: '', message });
  }, []);

  const resetLocalRender = useCallback(() => {
    setLocalRenderState({ phase: 'idle' });
  }, []);

  const cancelRender = useCallback(() => {
    const current = renderState;
    if (current.phase !== 'queued' && current.phase !== 'rendering') return;
    const jobId = current.jobId;
    clearPoll();
    activeJobIdRef.current = null;
    setRenderState({ phase: 'idle' });
    api.render.cancel(jobId).catch(() => {});
  }, [clearPoll, renderState]);

  useEffect(() => {
    setRenderProjectName(localStorage.getItem(JOB_NAME_KEY) ?? '');
    void hydrateFromServer().then(() => {
      if (activeJobIdRef.current) {
        startPolling(activeJobIdRef.current);
      }
    });

    return () => {
      clearPoll();
      activeJobIdRef.current = null;
    };
  }, [clearPoll, hydrateFromServer, startPolling]);

  return (
    <RenderStatusContext.Provider value={{
      renderState,
      localRenderState,
      renderProjectName,
      notifyRenderStarted,
      notifyRenderFailed,
      setLocalRenderState,
      resetLocalRender,
      resetRender,
      cancelRender,
      registerLocalCancel,
      cancelLocalRender,
    }}>
      {children}
    </RenderStatusContext.Provider>
  );
}

export const useRenderStatus = () => useContext(RenderStatusContext);
