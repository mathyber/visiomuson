import { AudioAnalyser } from './AudioAnalyser.js';
import type { PlaybackState } from './types.js';
import { DEFAULT_AUDIO_SENSITIVITY, DEFAULT_AUDIO_SMOOTHING, DEFAULT_BEAT_MIN_LEVEL } from '@shared/audioDefaults.js';

export type PlaybackEventType = 'statechange' | 'ended' | 'timeupdate';
export type PlaybackListener = (state: PlaybackState) => void;

export class AudioSourceManager {
  private context: AudioContext | null = null;
  private analyser: AudioAnalyser | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private microphoneSource: MediaStreamAudioSourceNode | null = null;
  private microphoneStream: MediaStream | null = null;
  private displaySource: MediaStreamAudioSourceNode | null = null;
  private displayStream: MediaStream | null = null;
  private audioBuffer: AudioBuffer | null = null;
  private startTime = 0;
  private pauseOffset = 0;
  private animationFrameId: number | null = null;
  private listeners = new Map<PlaybackEventType, Set<PlaybackListener>>();
  private sensitivity = DEFAULT_AUDIO_SENSITIVITY;
  private smoothing = DEFAULT_AUDIO_SMOOTHING;
  private beatMinLevel = DEFAULT_BEAT_MIN_LEVEL;
  /** Bumped on every new file/URL intent and on `stopAll()` so stale async loads cannot commit after a superseding load. */
  private loadSeq = 0;
  /** Cancels in-flight `fetch` from the previous `loadUrl` when a new URL load or `stopAll` starts. */
  private urlFetchAbort: AbortController | null = null;

  private state: PlaybackState = {
    isPlaying: false,
    currentTime: 0,
    duration: 0,
    volume: 1,
    sourceType: 'none',
  };

  getAnalyser(): AudioAnalyser | null {
    return this.analyser;
  }

  getContext(): AudioContext | null {
    return this.context;
  }

  getState(): PlaybackState {
    return { ...this.state };
  }

  /**
   * Deep copy of decoded PCM for local export — avoids re-fetching stream/project URLs
   * or re-reading `File` when the engine already holds `AudioBuffer`.
   */
  getAudioBufferSnapshot(): AudioBuffer | null {
    if (this.state.sourceType !== 'file' || !this.audioBuffer) return null;
    const src = this.audioBuffer;
    const copy = new AudioBuffer({
      length: src.length,
      numberOfChannels: src.numberOfChannels,
      sampleRate: src.sampleRate,
    });
    for (let ch = 0; ch < src.numberOfChannels; ch++) {
      copy.copyToChannel(new Float32Array(src.getChannelData(ch)), ch);
    }
    return copy;
  }

  on(event: PlaybackEventType, listener: PlaybackListener): void {
    if (!this.listeners.has(event)) {
      this.listeners.set(event, new Set());
    }
    this.listeners.get(event)!.add(listener);
  }

  off(event: PlaybackEventType, listener: PlaybackListener): void {
    this.listeners.get(event)?.delete(listener);
  }

  private emit(event: PlaybackEventType): void {
    this.listeners.get(event)?.forEach(fn => fn(this.getState()));
  }

  private ensureContext(): AudioContext {
    if (!this.context) {
      this.context = new AudioContext();
      this.analyser = new AudioAnalyser(this.context);
      this.analyser.setVolume(this.state.volume);
      this.analyser.setSensitivity(this.sensitivity);
      this.analyser.setSmoothing(this.smoothing);
      this.analyser.setBeatMinLevel(this.beatMinLevel);
    }
    return this.context;
  }

  /**
   * iOS Safari requires explicit user-gesture unlock for Web Audio.
   * Caller should invoke this from click/touch handlers.
   */
  async unlockAudio(): Promise<void> {
    const ctx = this.ensureContext();
    if (ctx.state !== 'running') {
      await ctx.resume();
    }
  }

  /** Reject so callers do not commit refs/UI after a superseding `loadUrl` / `loadFile` / `stopAll`. */
  private rejectIfStale(seq: number): void {
    if (seq !== this.loadSeq) {
      throw new DOMException('Audio load superseded', 'AbortError');
    }
  }

  async loadUrl(url: string): Promise<void> {
    const seq = ++this.loadSeq;
    this.urlFetchAbort?.abort();
    const fetchCtl = new AbortController();
    this.urlFetchAbort = fetchCtl;
    const urlSignal = fetchCtl.signal;

    try {
      await this.privateClearOutput();
      this.rejectIfStale(seq);
      const ctx = this.ensureContext();
      this.rejectIfStale(seq);
      let response: Response;
      try {
        response = await fetch(url, { credentials: 'same-origin', signal: urlSignal });
      } catch (e) {
        this.rejectIfStale(seq);
        if (e instanceof DOMException && e.name === 'AbortError') throw e;
        if (urlSignal.aborted) throw new DOMException('Aborted', 'AbortError');
        throw e;
      }
      this.rejectIfStale(seq);
      if (!response.ok) {
        this.rejectIfStale(seq);
        throw new Error(`Audio fetch failed: ${response.status}`);
      }
      const arrayBuffer = await response.arrayBuffer();
      this.rejectIfStale(seq);
      let decoded: AudioBuffer;
      try {
        decoded = await ctx.decodeAudioData(arrayBuffer);
      } catch (e) {
        this.rejectIfStale(seq);
        throw e;
      }
      this.rejectIfStale(seq);
      this.audioBuffer = decoded;
      this.pauseOffset = 0;
      this.state = {
        ...this.state,
        isPlaying: false,
        currentTime: 0,
        duration: this.audioBuffer.duration,
        sourceType: 'file',
      };
      this.emit('statechange');
    } finally {
      if (this.urlFetchAbort === fetchCtl) {
        this.urlFetchAbort = null;
      }
    }
  }

  async loadFile(file: File): Promise<void> {
    const seq = ++this.loadSeq;
    this.urlFetchAbort?.abort();
    this.urlFetchAbort = null;
    await this.privateClearOutput();
    this.rejectIfStale(seq);
    const ctx = this.ensureContext();
    this.rejectIfStale(seq);

    let arrayBuffer: ArrayBuffer;
    try {
      arrayBuffer = await file.arrayBuffer();
    } catch (e) {
      this.rejectIfStale(seq);
      throw e;
    }
    this.rejectIfStale(seq);
    let decoded: AudioBuffer;
    try {
      decoded = await ctx.decodeAudioData(arrayBuffer);
    } catch (e) {
      this.rejectIfStale(seq);
      throw e;
    }
    this.rejectIfStale(seq);
    this.audioBuffer = decoded;

    this.pauseOffset = 0;
    this.state = {
      ...this.state,
      isPlaying: false,
      currentTime: 0,
      duration: this.audioBuffer.duration,
      sourceType: 'file',
    };
    this.emit('statechange');
  }

  async startDisplayAudio(): Promise<void> {
    await this.stopAll();
    const ctx = this.ensureContext();

    const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });

    // Stop video track — we only need audio
    stream.getVideoTracks().forEach(t => t.stop());

    const audioTracks = stream.getAudioTracks();
    if (audioTracks.length === 0) {
      stream.getTracks().forEach(t => t.stop());
      throw new Error('no_audio');
    }

    this.displayStream = stream;
    this.displaySource = ctx.createMediaStreamSource(stream);
    this.displaySource.connect(this.analyser!.inputNode);
    this.startTime = ctx.currentTime;

    // When user stops sharing from browser UI
    audioTracks[0].onended = () => {
      this.stopDisplayAudio();
      this.state = { ...this.state, isPlaying: false, sourceType: 'none' };
      this.emit('statechange');
      this.stopTimeUpdate();
    };

    this.state = { ...this.state, isPlaying: true, currentTime: 0, duration: 0, sourceType: 'display' };
    this.emit('statechange');
    this.startTimeUpdate();
  }

  async startMicrophone(): Promise<void> {
    await this.stopAll();
    const ctx = this.ensureContext();

    this.microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
    this.microphoneSource = ctx.createMediaStreamSource(this.microphoneStream);
    this.microphoneSource.connect(this.analyser!.inputNode);
    this.startTime = ctx.currentTime;

    this.state = {
      ...this.state,
      isPlaying: true,
      currentTime: 0,
      duration: 0,
      sourceType: 'microphone',
    };
    this.emit('statechange');
    this.startTimeUpdate();
  }

  async play(): Promise<boolean> {
    if (this.state.sourceType !== 'file' || !this.audioBuffer || !this.context || !this.analyser) return false;
    if (this.state.isPlaying) return true;

    if (this.context.state !== 'running') {
      await this.context.resume();
    }

    this.sourceNode = this.context.createBufferSource();
    this.sourceNode.buffer = this.audioBuffer;
    this.sourceNode.connect(this.analyser.inputNode);
    this.sourceNode.onended = () => {
      // Only treat as natural end if we're still playing (not a seek/stop action)
      if (this.state.isPlaying) {
        this.state = { ...this.state, isPlaying: false, currentTime: this.state.duration };
        this.stopTimeUpdate();
        this.emit('statechange');
        this.emit('ended');
      }
    };

    this.startTime = this.context.currentTime - this.pauseOffset;
    this.sourceNode.start(0, this.pauseOffset);

    this.state = { ...this.state, isPlaying: true };
    this.emit('statechange');
    this.startTimeUpdate();
    return true;
  }

  pause(): void {
    if (!this.state.isPlaying || this.state.sourceType !== 'file') return;
    this.pauseOffset = this.getCurrentTime();
    this.stopSourceNode();
    this.state = { ...this.state, isPlaying: false, currentTime: this.pauseOffset };
    this.emit('statechange');
    this.stopTimeUpdate();
  }

  seek(time: number): void {
    if (this.state.sourceType !== 'file' || !this.audioBuffer) return;
    const clampedTime = Math.max(0, Math.min(time, this.audioBuffer.duration));
    const wasPlaying = this.state.isPlaying;

    this.stopSourceNode();
    this.pauseOffset = clampedTime;
    this.state = { ...this.state, isPlaying: false, currentTime: clampedTime };

    if (wasPlaying) {
      void this.play();
    } else {
      this.emit('statechange');
    }
  }

  setVolume(value: number): void {
    const clamped = Math.max(0, Math.min(1.5, value));
    this.state = { ...this.state, volume: clamped };
    this.analyser?.setVolume(clamped);
    this.emit('statechange');
  }

  setSensitivity(value: number): void {
    this.sensitivity = value;
    this.analyser?.setSensitivity(value);
  }

  setSmoothing(value: number): void {
    this.smoothing = value;
    this.analyser?.setSmoothing(value);
  }

  setBeatMinLevel(value: number): void {
    this.beatMinLevel = value;
    this.analyser?.setBeatMinLevel(value);
  }

  async stopAll(): Promise<void> {
    this.loadSeq++;
    this.urlFetchAbort?.abort();
    this.urlFetchAbort = null;
    await this.privateClearOutput();
  }

  private async privateClearOutput(): Promise<void> {
    this.stopSourceNode();
    this.stopMicrophone();
    this.stopDisplayAudio();
    this.stopTimeUpdate();

    this.audioBuffer = null;
    this.state = {
      ...this.state,
      isPlaying: false,
      currentTime: 0,
      duration: 0,
      sourceType: 'none',
    };
    this.pauseOffset = 0;
    this.emit('statechange');
  }

  private stopSourceNode(): void {
    if (this.sourceNode) {
      this.sourceNode.onended = null;
      try {
        this.sourceNode.stop();
      } catch {
        // Already stopped
      }
      this.sourceNode.disconnect();
      this.sourceNode = null;
    }
  }

  private stopDisplayAudio(): void {
    if (this.displaySource) {
      this.displaySource.disconnect();
      this.displaySource = null;
    }
    if (this.displayStream) {
      // Null out onended before stopping tracks so the stale handler
      // doesn't fire asynchronously and overwrite state after we've
      // already restored the previous audio source.
      this.displayStream.getAudioTracks().forEach(t => {
        t.onended = null;
        t.stop();
      });
      this.displayStream = null;
    }
  }

  private stopMicrophone(): void {
    if (this.microphoneSource) {
      this.microphoneSource.disconnect();
      this.microphoneSource = null;
    }
    if (this.microphoneStream) {
      this.microphoneStream.getTracks().forEach(t => t.stop());
      this.microphoneStream = null;
    }
  }

  private getCurrentTime(): number {
    if (!this.context) return this.pauseOffset;
    if (!this.state.isPlaying) {
      return this.state.sourceType === 'file' ? this.pauseOffset : this.state.currentTime;
    }
    return this.context.currentTime - this.startTime;
  }

  private startTimeUpdate(): void {
    this.stopTimeUpdate();
    const tick = () => {
      if (this.state.isPlaying) {
        const rawTime = this.getCurrentTime();
        const currentTime = this.state.sourceType === 'file'
          ? Math.min(rawTime, this.state.duration)
          : Math.max(0, rawTime);
        this.state = { ...this.state, currentTime };
        this.emit('timeupdate');
      }
      this.animationFrameId = requestAnimationFrame(tick);
    };
    this.animationFrameId = requestAnimationFrame(tick);
  }

  private stopTimeUpdate(): void {
    if (this.animationFrameId !== null) {
      cancelAnimationFrame(this.animationFrameId);
      this.animationFrameId = null;
    }
  }

  destroy(): void {
    void this.stopAll();
    this.analyser?.disconnect();
    this.context?.close();
    this.context = null;
    this.analyser = null;
    this.listeners.clear();
  }
}
