const AUDIO_CODEC_PRIORITY = [
  'audio/webm;codecs=opus',
  'audio/webm',
  'audio/mp4',
  'audio/ogg;codecs=opus',
];

const TIMESLICE_MS = 1000;
const OPFS_FILE_PREFIX = '__live_audio_capture_';

export type LiveAudioRecorderState = 'idle' | 'recording' | 'stopping';

export interface LiveAudioRecordingResult {
  file: File;
  durationMs: number;
  mimeType: string;
  cleanup: () => Promise<void>;
}

async function tryCreateOpfsFile(
  extension: string,
): Promise<{ handle: FileSystemFileHandle; root: FileSystemDirectoryHandle; fileName: string } | null> {
  try {
    const storage = navigator.storage as StorageManager & {
      getDirectory?: () => Promise<FileSystemDirectoryHandle>;
    };
    if (typeof storage.getDirectory !== 'function') return null;
    const root = await storage.getDirectory();
    await cleanupStaleOpfsCaptures(root);
    const fileName = `${OPFS_FILE_PREFIX}${Date.now()}.${extension}`;
    const handle = await root.getFileHandle(fileName, { create: true });
    return { handle, root, fileName };
  } catch {
    return null;
  }
}

async function cleanupStaleOpfsCaptures(root: FileSystemDirectoryHandle): Promise<void> {
  try {
    const entries = (root as unknown as {
      entries?: () => AsyncIterable<[string, FileSystemHandle]>;
    }).entries;
    if (typeof entries !== 'function') return;
    for await (const [name, handle] of entries.call(root)) {
      if (!name.startsWith(OPFS_FILE_PREFIX) || handle.kind !== 'file') continue;
      try {
        await root.removeEntry(name);
      } catch {
        /* best effort */
      }
    }
  } catch {
    /* best effort */
  }
}

function extensionFromMime(mimeType: string): string {
  const mime = mimeType.toLowerCase();
  if (mime.includes('mp4')) return 'm4a';
  if (mime.includes('ogg')) return 'ogg';
  return 'webm';
}

export class LiveAudioRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private writable: FileSystemWritableFileStream | null = null;
  private opfsFile: { handle: FileSystemFileHandle; root: FileSystemDirectoryHandle; fileName: string } | null = null;
  private writeChain: Promise<void> = Promise.resolve();
  private state: LiveAudioRecorderState = 'idle';
  private startTimestamp = 0;
  private resolveStop: ((result: LiveAudioRecordingResult) => void) | null = null;
  private rejectStop: ((err: Error) => void) | null = null;
  private readonly mimeType: string;

  constructor() {
    if (typeof MediaRecorder === 'undefined') {
      throw new Error('MediaRecorder is not available in this browser');
    }
    this.mimeType =
      AUDIO_CODEC_PRIORITY.find((m) => MediaRecorder.isTypeSupported(m)) ?? 'audio/webm';
  }

  getState(): LiveAudioRecorderState {
    return this.state;
  }

  getDurationMs(): number {
    if (this.state !== 'recording') return 0;
    return performance.now() - this.startTimestamp;
  }

  async start(audioDestination: MediaStreamAudioDestinationNode): Promise<void> {
    if (this.state !== 'idle') return;
    const audioTrack = audioDestination.stream.getAudioTracks()[0];
    if (!audioTrack) throw new Error('No audio track available for recording');

    this.chunks = [];
    this.writeChain = Promise.resolve();
    this.opfsFile = await tryCreateOpfsFile(extensionFromMime(this.mimeType));
    this.writable = this.opfsFile ? await this.opfsFile.handle.createWritable() : null;

    this.mediaRecorder = new MediaRecorder(new MediaStream([audioTrack]), {
      mimeType: this.mimeType,
      audioBitsPerSecond: 192_000,
    });

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size <= 0) return;
      if (this.writable) {
        const chunk = e.data;
        this.writeChain = this.writeChain.then(() => this.writable!.write(chunk));
      } else {
        this.chunks.push(e.data);
      }
    };

    this.mediaRecorder.onstop = () => {
      void this.finishStop();
    };

    this.mediaRecorder.onerror = (e) => {
      const err = new Error(`Audio MediaRecorder error: ${String(e)}`);
      void this.failStop(err);
    };

    this.mediaRecorder.start(TIMESLICE_MS);
    this.startTimestamp = performance.now();
    this.state = 'recording';
  }

  stop(): Promise<LiveAudioRecordingResult> {
    return new Promise((resolve, reject) => {
      if (this.state !== 'recording' || !this.mediaRecorder) {
        reject(new Error('Not recording'));
        return;
      }
      this.resolveStop = resolve;
      this.rejectStop = reject;
      this.state = 'stopping';
      this.mediaRecorder.stop();
    });
  }

  private async finishStop(): Promise<void> {
    const durationMs = performance.now() - this.startTimestamp;
    try {
      await this.writeChain;
      if (this.writable) {
        await this.writable.close();
        this.writable = null;
      }

      let file: File;
      if (this.opfsFile) {
        const stored = await this.opfsFile.handle.getFile();
        file = new File([stored], `live-audio.${extensionFromMime(this.mimeType)}`, {
          type: stored.type || this.mimeType,
        });
      } else {
        file = new File(this.chunks, `live-audio.${extensionFromMime(this.mimeType)}`, {
          type: this.mimeType,
        });
      }

      const opfsFile = this.opfsFile;
      const cleanup = async () => {
        if (!opfsFile) return;
        try {
          await opfsFile.root.removeEntry(opfsFile.fileName);
        } catch {
          /* best effort */
        }
      };

      this.state = 'idle';
      this.mediaRecorder = null;
      this.chunks = [];
      this.opfsFile = null;
      this.resolveStop?.({ file, durationMs, mimeType: this.mimeType, cleanup });
      this.resolveStop = null;
      this.rejectStop = null;
    } catch (err) {
      await this.failStop(err instanceof Error ? err : new Error(String(err)));
    }
  }

  private async failStop(err: Error): Promise<void> {
    try {
      if (this.writable) {
        const abort = (this.writable as unknown as { abort?: () => Promise<void> }).abort;
        if (typeof abort === 'function') {
          await abort.call(this.writable);
        } else {
          await this.writable.close();
        }
      }
    } catch {
      /* ignore */
    }
    if (this.opfsFile) {
      try {
        await this.opfsFile.root.removeEntry(this.opfsFile.fileName);
      } catch {
        /* ignore */
      }
    }
    this.state = 'idle';
    this.mediaRecorder = null;
    this.writable = null;
    this.opfsFile = null;
    this.chunks = [];
    this.rejectStop?.(err);
    this.resolveStop = null;
    this.rejectStop = null;
  }

  createAudioDestination(audioContext: AudioContext): MediaStreamAudioDestinationNode {
    return audioContext.createMediaStreamDestination();
  }
}
