import { runRenderJob, type RenderSettings, type RenderWorkerPatch } from './worker.js';

type StartMessage = {
  type: 'start';
  jobId: string;
  audioFilePath: string;
  settings: RenderSettings;
  outputPath: string;
};

type CancelMessage = { type: 'cancel' };
type InMessage = StartMessage | CancelMessage;

let started = false;
const controller = new AbortController();

function sendMessage(message: unknown): void {
  if (typeof process.send === 'function') process.send(message);
}

async function handleStart(message: StartMessage): Promise<void> {
  if (started) return;
  started = true;
  try {
    await runRenderJob(
      message.jobId,
      message.audioFilePath,
      message.settings,
      message.outputPath,
      controller.signal,
      {
        onUpdate: (patch: RenderWorkerPatch) => sendMessage({ type: 'update', patch }),
      },
    );
    sendMessage({ type: 'done' });
  } catch (err) {
    if (controller.signal.aborted) {
      sendMessage({ type: 'cancelled' });
    } else {
      sendMessage({ type: 'error', error: String(err) });
    }
  } finally {
    process.exit(0);
  }
}

process.on('message', (raw: InMessage) => {
  if (!raw || typeof raw !== 'object') return;
  if (raw.type === 'cancel') {
    controller.abort();
    return;
  }
  if (raw.type === 'start') {
    void handleStart(raw);
  }
});
