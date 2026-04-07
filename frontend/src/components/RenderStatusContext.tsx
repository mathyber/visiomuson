import { createContext, useContext, useRef, useState, useEffect, useCallback, type ReactNode } from 'react';
import { api } from '../api/client.js';
import { triggerDownload } from '../utils/download.js';

export type RenderJobState =
  | { phase: 'idle' }
  | { phase: 'queued'; jobId: string; queuePosition: number }
  | { phase: 'rendering'; jobId: string; progress: number }
  | { phase: 'done'; jobId: string }
  | { phase: 'error'; jobId: string; message: string };

interface RenderStatusCtx {
  renderState: RenderJobState;
  renderProjectName: string;
  notifyRenderStarted: (jobId: string, projectName: string) => void;
  notifyRenderFailed: (message: string) => void;
  resetRender: () => void;
  cancelRender: () => void;
}

const RenderStatusContext = createContext<RenderStatusCtx>({
  renderState: { phase: 'idle' },
  renderProjectName: '',
  notifyRenderStarted: () => {},
  notifyRenderFailed: () => {},
  resetRender: () => {},
  cancelRender: () => {},
});

export function RenderStatusProvider({ children }: { children: ReactNode }) {
  const [renderState, setRenderState] = useState<RenderJobState>({ phase: 'idle' });
  const [renderProjectName, setRenderProjectName] = useState('');
  const renderPollRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const startPolling = useCallback((jobId: string) => {
    let consecutiveErrors = 0;
    const poll = async () => {
      if (renderPollRef.current === null) return;
      try {
        const result = await api.render.status(jobId, { signal: AbortSignal.timeout(8000) });
        if (renderPollRef.current === null) return;
        consecutiveErrors = 0;
        if (result.status === 'done') {
          renderPollRef.current = null;
          localStorage.setItem('ml_render_job', `done:${jobId}`);
          triggerDownload(api.render.downloadUrl(jobId), `visiomuson-export-${Date.now()}.mp4`);
          setRenderState({ phase: 'done', jobId });
          setTimeout(() => {
            localStorage.removeItem('ml_render_job');
            localStorage.removeItem('ml_render_job_name');
            setRenderState(prev => prev.phase === 'done' ? { phase: 'idle' } : prev);
          }, 10_000);
        } else if (result.status === 'error') {
          renderPollRef.current = null;
          localStorage.removeItem('ml_render_job');
          localStorage.removeItem('ml_render_job_name');
          setRenderState({ phase: 'error', jobId, message: result.error ?? 'Export failed' });
        } else if (result.status === 'queued') {
          setRenderState({ phase: 'queued', jobId, queuePosition: result.queuePosition ?? 1 });
          renderPollRef.current = setTimeout(poll, 2000);
        } else {
          setRenderState({ phase: 'rendering', jobId, progress: result.progress ?? 0 });
          renderPollRef.current = setTimeout(poll, 1000);
        }
      } catch (err) {
        if (renderPollRef.current === null) return;
        if (err instanceof Error && err.message === 'Job not found') {
          renderPollRef.current = null;
          localStorage.removeItem('ml_render_job');
          localStorage.removeItem('ml_render_job_name');
          setRenderState({ phase: 'error', jobId, message: 'Export failed' });
        } else {
          consecutiveErrors++;
          if (consecutiveErrors >= 3) {
            renderPollRef.current = null;
            localStorage.removeItem('ml_render_job');
            localStorage.removeItem('ml_render_job_name');
            setRenderState({ phase: 'error', jobId, message: 'Connection lost' });
          } else {
            renderPollRef.current = setTimeout(poll, 3000);
          }
        }
      }
    };
    renderPollRef.current = setTimeout(poll, 1000);
  }, []);

  const notifyRenderStarted = useCallback((jobId: string, projectName: string) => {
    if (renderPollRef.current !== null) clearTimeout(renderPollRef.current);
    localStorage.setItem('ml_render_job', jobId);
    localStorage.setItem('ml_render_job_name', projectName);
    setRenderProjectName(projectName);
    setRenderState({ phase: 'rendering', jobId, progress: 0 });
    startPolling(jobId);
  }, [startPolling]);

  const resetRender = useCallback(() => {
    if (renderPollRef.current !== null) { clearTimeout(renderPollRef.current); renderPollRef.current = null; }
    localStorage.removeItem('ml_render_job');
    localStorage.removeItem('ml_render_job_name');
    setRenderState({ phase: 'idle' });
  }, []);

  const notifyRenderFailed = useCallback((message: string) => {
    setRenderState({ phase: 'error', jobId: '', message });
  }, []);

  const cancelRender = useCallback(() => {
    setRenderState(prev => {
      if (prev.phase !== 'queued' && prev.phase !== 'rendering') return prev;
      if (renderPollRef.current !== null) { clearTimeout(renderPollRef.current); renderPollRef.current = null; }
      localStorage.removeItem('ml_render_job');
      localStorage.removeItem('ml_render_job_name');
      api.render.cancel(prev.jobId).catch(() => {});
      return { phase: 'idle' };
    });
  }, []);

  // Restore in-progress render job after page refresh
  useEffect(() => {
    const saved = localStorage.getItem('ml_render_job');
    if (!saved) return;

    const savedName = localStorage.getItem('ml_render_job_name') ?? '';
    setRenderProjectName(savedName);

    if (saved.startsWith('done:')) {
      const jobId = saved.slice(5);
      setRenderState({ phase: 'done', jobId });
      setTimeout(() => {
        localStorage.removeItem('ml_render_job');
        localStorage.removeItem('ml_render_job_name');
        setRenderState(prev => prev.phase === 'done' ? { phase: 'idle' } : prev);
      }, 10_000);
      return;
    }

    let cancelled = false;
    const savedJobId = saved;
    api.render.status(savedJobId).then(result => {
      if (cancelled) return;
      if (result.status === 'done') {
        localStorage.setItem('ml_render_job', `done:${savedJobId}`);
        triggerDownload(api.render.downloadUrl(savedJobId), `visiomuson-export-${Date.now()}.mp4`);
        setRenderState({ phase: 'done', jobId: savedJobId });
        setTimeout(() => {
          localStorage.removeItem('ml_render_job');
          localStorage.removeItem('ml_render_job_name');
          setRenderState(prev => prev.phase === 'done' ? { phase: 'idle' } : prev);
        }, 10_000);
      } else if (result.status === 'error') {
        localStorage.removeItem('ml_render_job');
        localStorage.removeItem('ml_render_job_name');
      } else if (result.status === 'queued') {
        setRenderState({ phase: 'queued', jobId: savedJobId, queuePosition: result.queuePosition ?? 1 });
        startPolling(savedJobId);
      } else {
        setRenderState({ phase: 'rendering', jobId: savedJobId, progress: result.progress ?? 0 });
        startPolling(savedJobId);
      }
    }).catch(err => {
      if (cancelled) return;
      if (err instanceof Error && err.message === 'Job not found') {
        localStorage.removeItem('ml_render_job');
        localStorage.removeItem('ml_render_job_name');
      }
    });
    return () => { cancelled = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <RenderStatusContext.Provider value={{ renderState, renderProjectName, notifyRenderStarted, notifyRenderFailed, resetRender, cancelRender }}>
      {children}
    </RenderStatusContext.Provider>
  );
}

export const useRenderStatus = () => useContext(RenderStatusContext);
