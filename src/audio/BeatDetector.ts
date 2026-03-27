const BEAT_HISTORY_SIZE = 43;
// Lower than the server's 1.3 because AnalyserNode smoothingTimeConstant=0.8
// attenuates kick peaks by ~10–20%, so a threshold of 1.3 misses most real beats.
const BEAT_THRESHOLD_MULTIPLIER = 1.15;
const MIN_BEAT_INTERVAL_MS = 250;
const BPM_HISTORY_SIZE = 8;

export interface BeatInfo {
  isBeat: boolean;
  bpm: number;
  /** 0-1 normalised excess energy of the last detected beat. Held until next beat. */
  beatStrength: number;
  /** Milliseconds since the last detected beat (use for exponential decay). */
  timeSinceLastBeat: number;
  /** 0-1 position inside the current beat cycle based on BPM (resets to 0 on each beat). */
  beatPhase: number;
}

export class BeatDetector {
  private energyHistory: Float32Array;
  private historyIndex = 0;
  private lastBeatTime = 0;
  private bpmHistory: number[] = [];
  private currentBpm = 0;
  private lastBeatStrength = 0;

  constructor() {
    this.energyHistory = new Float32Array(BEAT_HISTORY_SIZE);
  }

  detect(bassEnergy: number): BeatInfo {
    const now = performance.now();

    this.energyHistory[this.historyIndex % BEAT_HISTORY_SIZE] = bassEnergy;
    this.historyIndex++;

    const averageEnergy = this.computeAverage();
    // Mirror the server's warmup guard: don't fire beats until the history
    // is fully populated, so the threshold is calibrated from real signal levels.
    const isBeat =
      this.historyIndex >= BEAT_HISTORY_SIZE &&
      bassEnergy > averageEnergy * BEAT_THRESHOLD_MULTIPLIER &&
      now - this.lastBeatTime > MIN_BEAT_INTERVAL_MS;

    if (isBeat) {
      // Normalised excess: (ratio - 1) * 2 so that 1.5× avg → 1.0, 1.25× avg → 0.5
      this.lastBeatStrength = Math.min(
        1,
        ((bassEnergy / Math.max(0.0001, averageEnergy)) - 1) * (1 / (BEAT_THRESHOLD_MULTIPLIER - 1)),
      );

      if (this.lastBeatTime > 0) {
        const interval = now - this.lastBeatTime;
        const bpm = 60000 / interval;
        if (bpm > 40 && bpm < 240) {
          this.bpmHistory.push(bpm);
          if (this.bpmHistory.length > BPM_HISTORY_SIZE) {
            this.bpmHistory.shift();
          }
          this.currentBpm = this.computeBpmAverage();
        }
      }
      this.lastBeatTime = now;
    }

    const timeSinceLastBeat = this.lastBeatTime > 0 ? now - this.lastBeatTime : 999999;
    const beatIntervalMs = this.currentBpm > 0 ? 60000 / this.currentBpm : 0;
    const beatPhase =
      beatIntervalMs > 0 && this.lastBeatTime > 0
        ? (timeSinceLastBeat % beatIntervalMs) / beatIntervalMs
        : 0;

    return {
      isBeat,
      bpm: this.currentBpm,
      beatStrength: this.lastBeatStrength,
      timeSinceLastBeat,
      beatPhase,
    };
  }

  reset(): void {
    this.energyHistory.fill(0);
    this.historyIndex = 0;
    this.lastBeatTime = 0;
    this.bpmHistory = [];
    this.currentBpm = 0;
    this.lastBeatStrength = 0;
  }

  private computeAverage(): number {
    const count = Math.min(this.historyIndex, BEAT_HISTORY_SIZE);
    if (count === 0) return 0;
    let sum = 0;
    for (let i = 0; i < count; i++) {
      sum += this.energyHistory[i];
    }
    return sum / count;
  }

  private computeBpmAverage(): number {
    const sum = this.bpmHistory.reduce((a, b) => a + b, 0);
    return Math.round(sum / this.bpmHistory.length);
  }
}
