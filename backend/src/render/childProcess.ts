import { fork } from 'child_process';
import { fileURLToPath } from 'url';
import type { RenderSettings, RenderWorkerPatch } from './worker.js';

type ChildUpdateMessage = { type: 'update'; patch: RenderWorkerPatch };
type ChildDoneMessage = { type: 'done' };
type ChildCancelledMessage = { type: 'cancelled' };
type ChildErrorMessage = { type: 'error'; error?: string };
type ChildMessage = ChildUpdateMessage | ChildDoneMessage | ChildCancelledMessage | ChildErrorMessage;

type StartPayload = {
  type: 'start';
  jobId: string;
  audioFilePath: string;
  settings: RenderSettings;
  outputPath: string;
};

type CancelPayload = { type: 'cancel' };

interface RunOutOfProcessOptions {
  onUpdate?: (patch: RenderWorkerPatch) => void;
}

export function runRenderJobOutOfProcess(
  jobId: string,
  audioFilePath: string,
  settings: RenderSettings,
  outputPath: string,
  signal?: AbortSignal,
  options?: RunOutOfProcessOptions,
): Promise<void> {
  const isTsx = import.meta.url.endsWith('.ts');
  const childModule = new URL(isTsx ? './childRunner.ts' : './childRunner.js', import.meta.url);
  const child = fork(fileURLToPath(childModule), [], {
    stdio: ['ignore', 'inherit', 'inherit', 'ipc'],
    execArgv: isTsx ? ['--import', 'tsx'] : [],
  });

  let settled = false;

  return new Promise<void>((resolve, reject) => {
    const settle = (fn: () => void) => {
      if (settled) return;
      settled = true;
      signal?.removeEventListener('abort', onAbort);
      child.removeAllListeners();
      fn();
    };

    const onAbort = () => {
      const cancelMsg: CancelPayload = { type: 'cancel' };
      child.send(cancelMsg);
      setTimeout(() => {
        if (!settled) child.kill('SIGKILL');
      }, 3000).unref();
    };

    const onMessage = (msg: ChildMessage) => {
      if (!msg || typeof msg !== 'object') return;
      if (msg.type === 'update') {
        options?.onUpdate?.(msg.patch);
        return;
      }
      if (msg.type === 'done') {
        settle(resolve);
        return;
      }
      if (msg.type === 'cancelled') {
        settle(() => reject(new Error('cancelled')));
        return;
      }
      if (msg.type === 'error') {
        settle(() => reject(new Error(msg.error ?? 'Render child failed')));
      }
    };

    child.on('message', onMessage);
    child.on('error', (err) => settle(() => reject(err)));
    child.on('exit', (code, sig) => {
      if (settled) return;
      const reason = sig ? `signal ${sig}` : `code ${code ?? 'unknown'}`;
      settle(() => reject(new Error(`Render child exited with ${reason}`)));
    });

    if (signal) {
      if (signal.aborted) {
        onAbort();
      } else {
        signal.addEventListener('abort', onAbort);
      }
    }

    const payload: StartPayload = { type: 'start', jobId, audioFilePath, settings, outputPath };
    child.send(payload);
  });
}
