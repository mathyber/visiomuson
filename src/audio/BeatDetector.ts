const BEAT_HISTORY_SIZE = 43;
const BEAT_THRESHOLD_MULTIPLIER = 1.3;
const MIN_BEAT_INTERVAL_MS = 250;
const BPM_HISTORY_SIZE = 8;

export class BeatDetector {
  private energyHistory: Float32Array;
  private historyIndex = 0;
  private lastBeatTime = 0;
  private bpmHistory: number[] = [];
  private currentBpm = 0;

  constructor() {
    this.energyHistory = new Float32Array(BEAT_HISTORY_SIZE);
  }

  detect(bassEnergy: number): { isBeat: boolean; bpm: number } {
    const now = performance.now();

    this.energyHistory[this.historyIndex % BEAT_HISTORY_SIZE] = bassEnergy;
    this.historyIndex++;

    const averageEnergy = this.computeAverage();
    const isBeat =
      bassEnergy > averageEnergy * BEAT_THRESHOLD_MULTIPLIER &&
      now - this.lastBeatTime > MIN_BEAT_INTERVAL_MS;

    if (isBeat) {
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

    return { isBeat, bpm: this.currentBpm };
  }

  reset(): void {
    this.energyHistory.fill(0);
    this.historyIndex = 0;
    this.lastBeatTime = 0;
    this.bpmHistory = [];
    this.currentBpm = 0;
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
