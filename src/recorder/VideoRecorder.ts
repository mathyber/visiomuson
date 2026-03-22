const PREFERRED_MIME = 'video/webm;codecs=vp9,opus';
const FALLBACK_MIME = 'video/webm';
const TIMESLICE_MS = 100;

export type RecorderState = 'idle' | 'recording' | 'stopping';

export interface RecordingResult {
  blob: Blob;
  durationMs: number;
  mimeType: string;
}

export class VideoRecorder {
  private mediaRecorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private state: RecorderState = 'idle';
  private startTimestamp = 0;
  private resolveStop: ((result: RecordingResult) => void) | null = null;
  private rejectStop: ((err: Error) => void) | null = null;
  private mimeType: string;

  constructor(private readonly canvas: HTMLCanvasElement) {
    this.mimeType = MediaRecorder.isTypeSupported(PREFERRED_MIME)
      ? PREFERRED_MIME
      : FALLBACK_MIME;
  }

  getState(): RecorderState {
    return this.state;
  }

  getDurationMs(): number {
    if (this.state !== 'recording') return 0;
    return performance.now() - this.startTimestamp;
  }

  start(audioDestination: MediaStreamAudioDestinationNode | null): void {
    if (this.state !== 'idle') return;

    const videoStream = this.canvas.captureStream(60);
    let stream: MediaStream;

    if (audioDestination) {
      const audioTrack = audioDestination.stream.getAudioTracks()[0];
      if (audioTrack) {
        stream = new MediaStream([
          ...videoStream.getVideoTracks(),
          audioTrack,
        ]);
      } else {
        stream = videoStream;
      }
    } else {
      stream = videoStream;
    }

    this.chunks = [];
    this.mediaRecorder = new MediaRecorder(stream, { mimeType: this.mimeType });

    this.mediaRecorder.ondataavailable = (e) => {
      if (e.data.size > 0) {
        this.chunks.push(e.data);
      }
    };

    this.mediaRecorder.onstop = () => {
      const blob = new Blob(this.chunks, { type: this.mimeType });
      const result: RecordingResult = {
        blob,
        durationMs: performance.now() - this.startTimestamp,
        mimeType: this.mimeType,
      };
      this.state = 'idle';
      this.resolveStop?.(result);
      this.resolveStop = null;
      this.rejectStop = null;
    };

    this.mediaRecorder.onerror = (e) => {
      this.state = 'idle';
      this.rejectStop?.(new Error(`MediaRecorder error: ${String(e)}`));
      this.resolveStop = null;
      this.rejectStop = null;
    };

    this.mediaRecorder.start(TIMESLICE_MS);
    this.startTimestamp = performance.now();
    this.state = 'recording';
  }

  stop(): Promise<RecordingResult> {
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

  createAudioDestination(audioContext: AudioContext): MediaStreamAudioDestinationNode {
    return audioContext.createMediaStreamDestination();
  }
}
