
Last updated: 2026-05-03

(segmented render, backpressure, preflight hardening).

---

## 1. High-level Architecture


  API-only: accepts jobs, validates settings, evaluates preflight, stores in DB.
  Execution-only: polls DB, claims jobs, runs render in a child process.


---

## 2. Job lifecycle

Statuses: `queued` в†’ `processing` в†’ `done | error | cancelled`

   stores job as `queued`, returns `jobId`.
2. Worker service polls DB, claims next `queued` job (compare-and-swap), marks `processing`.
3. Job runs in a dedicated child process (`childProcess.ts в†’ childRunner.ts в†’ worker.ts`).
4. Progress/status patches flow back: child в†’ parent в†’ DB.
5. On success: `done`, `progress=100`, `outputPath`, `completedAt`.
6. On failure: `error` (or `queued` for a retry if the error is transient).
7. On cancel: `cancelled`, `completedAt`.

---

## 3. API endpoints

All endpoints require auth. Job reads/downloads/cancel are scoped to `request.userId`.

| Method | Path | Description |
|---|---|---|

---

## 3.1 Optional Export Range


- `renderStartSec?: number | null`
- `renderEndSec?: number | null`

Semantics:

- `null` / omitted `renderStartSec` => render from track start
- `null` / omitted `renderEndSec` => render until track end
- incoming UI values may be typed as `m:ss`, `h:mm:ss`, or plain seconds, but the API receives numeric seconds only
- `routes.ts` normalizes the requested range to the current FPS frame grid before the job is queued

Important distinction:

- output timestamps start at `0`
- `timelineMode` still evaluates layer visibility against the absolute source-track time

This keeps partial render compatible with per-layer `startTime` / `endTime`.

---

## 4. Queue and concurrency

Queue is durable in DB, not in memory.

On a weak VPS (8 GB / 4 CPU) running two 720p jobs in parallel exhausts RAM.
Set to `2` only on servers with в‰Ґ16 GB RAM.

**Retry policy:** only transient errors are retried. OOM, SIGKILL, and
`image not found` are terminal вЂ” retrying is deterministic failure:

```typescript
const NON_RETRIABLE_CODES = new Set([
  'RENDER_OOM',
  'RENDER_KILLED',
  'RENDER_IMAGE_NOT_FOUND',
]);
```


**Startup recovery:** `processing в†’ queued` for stuck jobs on worker restart.

---

## 5. Preflight (shared evaluation; server enqueue is not gated on `blocked`)


Capabilities are tier-based (`baseline` / `standard` / `high`, auto-detected by RAM/CPU)
and overridden at runtime via env vars. In **development** (`NODE_ENV !== 'production'`),
all restrictions are lifted вЂ” use any resolution, quality, or duration.



**Fail-closed audio probe:** if `probeAudioDurationSeconds()` returns `null`,
the request is rejected with `RENDER_AUDIO_DURATION_UNKNOWN` (HTTP 422).
Previously it defaulted to `durationSec = 0`, silently disabling duration checks.


---

## 6. Render execution: segmented pipeline


### Overview

```
decode audio в†’ analyze audio в†’ normalize render range в†’ build segments for selected window в†’ init worker pool
в†’ pre-simulate stateful effects (once, entire track)
в†’ for each segment:
    clearCanvas on workers (s > 0)
    renderSegmentToFile в†’ temp MP4 (no audio)
в†’ ffmpeg -f concat -c:v copy + trimmed audio mux в†’ final output.mp4
в†’ cleanup temp dir
```

### Segmentation

The selected export window is split into `RENDER_SEGMENT_DURATION_SEC`-second segments (default 30 s).
Each segment is rendered independently into a temp MP4 in `os.tmpdir()/render_<jobId>/`.
The final `ffmpeg -f concat -c:v copy` reassembles them with a single audio mux вЂ” no
video re-encoding.

**Why:** a 2-min 720p track at 30 fps produces 3 600 frames Г— 3.5 MB = 12.6 GB of raw
RGBA data total. Without segmentation, workers 1 and 2 would finish their chunks and
accumulate up to ~8.4 GB in the reorder buffer while waiting for worker 0 to drain.
With segments, only one 30-second window (в‰¤ ~210 MB with backpressure) is live at a time.

**Temp file cleanup** happens in the `finally` block вЂ” on success, cancel, and error.

### Backpressure semaphore

A token pool (`MAX_INFLIGHT_FRAMES`, default 60) limits how many raw frames can be
buffered in the reorder buffer at once.

```
frameWorker: before rendering each frame в†’ postMessage({ type: 'requestToken' })
worker.ts:   acquireToken() в†’ postMessage({ type: 'tokenGranted' })
worker.ts:   after writing frame to ffmpeg stdin в†’ releaseToken()
```

RAM cap: `60 Г— 3.5 MB (720p) = 210 MB` regardless of track length.

### Stateful effects (smoke, fire, etc.)

Before rendering, `runPreSimulation()` ticks all stateful effects through the entire
track without canvas вЂ” capturing effect states at the warmup-start frame and
real-start frame of every segment. Workers restore these states before warmup and
after warmup respectively. This guarantees seamless visual continuity at segment
boundaries without canvas re-rendering. Same pattern as the original `chunkBoundaryStates`
mechanism in the non-segmented code.

For partial render this is also what makes the first output frame context-preserving:
the clip starts with the same effect state it would have had inside a full-track render.

### Worker canvas management

Workers are created **once** per job and reused across all segments.
Between segments, `clearCanvas` is sent to each worker вЂ” it recreates the canvas objects
(flushing trail state) without reloading fonts or images.

### Frame workers

`RENDER_FRAME_WORKERS` env var (default `1`) limits parallel `worker_threads` within
a single job. On a 4-core VPS with 8 GB RAM, `1` is the correct default вЂ” a single
worker renders 900 frames/segment sequentially, backpressure keeps the reorder buffer
at в‰¤ 60 frames.

Set to `3` only when the server has enough RAM and you want to exploit multi-core
(increases throughput but raises peak RAM within a segment).

---

## 7. Process model

```
  в””в”Ђ childProcess.ts (fork per job)
       в””в”Ђ childRunner.ts
            в””в”Ђ worker.ts (runRenderJob)
                 в”њв”Ђ frameWorker (thread 0)
                 в”њв”Ђ frameWorker (thread 1)  в†ђ only if RENDER_FRAME_WORKERS > 1
                 в””в”Ђ ...
```

Benefits of child-process isolation:
- per-job crashes don't kill the worker service
- OOM in a job is caught, worker loop stays alive
- no shared state leaking between jobs

---

## 8. Progress reporting

Progress runs from 0 to 100:

| Range | What |
|---|---|
| 0 | Job accepted, decoding audio |
| 3 | Audio analyzed |
| 4 | Segments built |
| 5 | Workers ready, pre-sim done |
| 5в†’90 | Per-frame updates: `5 + 85 Г— framesWritten / totalFrames` |
| 90в†’100 | ffmpeg concat + audio mux (no per-frame updates here) |
| 100 | Done |

For partial render, `totalFrames` is the number of frames in the selected export range.


---

## 9. Environment variables

```dotenv
# --- Concurrency ---
RENDER_FRAME_WORKERS=1          # worker_threads per job (default 1)

# --- Resolution / quality limits (prod defaults; dev has no limits) ---

# --- Backpressure ---
MAX_INFLIGHT_FRAMES=60          # reorder buffer cap (60 Г— 3.5 MB = 210 MB at 720p)

# --- Segmented render ---
RENDER_SEGMENT_DURATION_SEC=30  # seconds per segment (default 30)

# --- Quality gate ---
ALLOW_ULTRA_QUALITY=false       # ultra requires a separate high-memory render node
```

---

## 10. Frontend integration


The same panel also exposes optional `From` / `To` fields for partial render.
The user may type `m:ss`, `h:mm:ss`, or plain seconds; the frontend converts that
to numeric seconds before calling the API.

Preflight result levels (UI):
- `ok` вЂ” no preflight hint
- `warning` / `blocked` вЂ” hint text is shown (`export-hint--warning` vs `export-hint--danger`); the Export button is **not** disabled solely on preflight level (other flags such as range parse errors or an in-flight export still disable it)

---

## 11. Cleanup and retention

`startCleanupJob()` in `routes.ts` вЂ” TTL cleanup removes old outputs and thumbnails,
clears `outputPath`/`thumbnailPath`. Default retention: 24 h after `completedAt`.

Temp segment files (`os.tmpdir()/render_<jobId>/`) are deleted in the `finally` block
of `runRenderJob` вЂ” on success, cancel, and error.

---

## 12. Known limitations / future work

- **`AudioData[]` fully in memory** вЂ” for a 5-min track at 30 fps, `analyzeAudio()`
  produces ~9 000 `AudioData` objects (FFT + waveform arrays), potentially hundreds of MB.
  The fix is lazy per-segment audio analysis (task 3.2 from the improvement spec).
  Not yet implemented.
- **Single-segment concat for short tracks** вЂ” tracks shorter than one segment (< 30 s)
  still go through the segment+concat path, which adds one extra ffmpeg spawn. Negligible cost.
- **No partial retry** вЂ” if segment 5 of 8 fails, the whole job restarts from frame 0.
  Segment-level retry would require checkpointing segment output paths in the DB.
