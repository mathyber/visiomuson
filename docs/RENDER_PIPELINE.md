# Render Pipeline (Server Export)

Last updated: 2026-05-03

This document describes how server render works after the OOM-stability refactor
(segmented render, backpressure, preflight hardening).

---

## 1. High-level Architecture

Server render is split into two backend roles:

- **`backend web`** (`backend/src/index.ts` + `backend/src/render/routes.ts`)  
  API-only: accepts jobs, validates settings, evaluates preflight, stores in DB.
- **`backend render worker`** (`backend/src/render/workerService.ts`)  
  Execution-only: polls DB, claims jobs, runs render in a child process.

Source of truth for job state: `render_jobs` in SQLite.

---

## 2. Job lifecycle

Statuses: `queued` → `processing` → `done | error | cancelled`

1. `POST /api/render` — web API validates settings (`parseSettings()`), runs preflight,
   stores job as `queued`, returns `jobId`.
2. Worker service polls DB, claims next `queued` job (compare-and-swap), marks `processing`.
3. Job runs in a dedicated child process (`childProcess.ts → childRunner.ts → worker.ts`).
4. Progress/status patches flow back: child → parent → DB.
5. On success: `done`, `progress=100`, `outputPath`, `completedAt`.
6. On failure: `error` (or `queued` for a retry if the error is transient).
7. On cancel: `cancelled`, `completedAt`.

---

## 3. API endpoints

All endpoints require auth. Job reads/downloads/cancel are scoped to `request.userId`.

| Method | Path | Description |
|---|---|---|
| `POST` | `/api/render` | Create render job |
| `GET` | `/api/render` | Latest jobs for current user |
| `GET` | `/api/render/:jobId` | Status + progress |
| `GET` | `/api/render/:jobId/download` | Download MP4 (if `done`) |
| `GET` | `/api/render/:jobId/thumbnail` | Download JPEG thumbnail |
| `DELETE` | `/api/render/:jobId/output` | Delete output file, keep job history |
| `DELETE` | `/api/render/:jobId` | Cancel queued/processing job |

---

## 3.1 Optional Export Range

Server export supports an optional user-selected time range:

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

**Concurrency:** `RENDER_WORKER_CONCURRENCY` env var, **default `1`** (single job at a time).
On a weak VPS (8 GB / 4 CPU) running two 720p jobs in parallel exhausts RAM.
Set to `2` only on servers with ≥16 GB RAM.

**Retry policy:** only transient errors are retried. OOM, SIGKILL, and
`image not found` are terminal — retrying is deterministic failure:

```typescript
const NON_RETRIABLE_CODES = new Set([
  'RENDER_OOM',
  'RENDER_KILLED',
  'RENDER_IMAGE_NOT_FOUND',
]);
```

`MAX_RENDER_RETRIES` (default `2`) applies only to retriable error codes.

**Startup recovery:** `processing → queued` for stuck jobs on worker restart.

---

## 5. Preflight (shared evaluation; server enqueue is not gated on `blocked`)

`routes.ts` calls `evaluateServerRenderPreflight()` before inserting a job, but **the result is currently advisory only** on the server (see comment `// Preflight is advisory only in current policy mode.` next to the call). A `blocked` preflight level does **not** by itself return HTTP 422 or prevent the job from being queued; hard limits are enforced elsewhere (`parseSettings()` against active render policy, storage quota, invalid range, etc.).

Capabilities are tier-based (`baseline` / `standard` / `high`, auto-detected by RAM/CPU)
and overridden at runtime via env vars. In **development** (`NODE_ENV !== 'production'`),
all restrictions are lifted — use any resolution, quality, or duration.

The same `evaluateServerRenderPreflight()` logic runs on the client for UX warnings. Check order and levels (`ok` / `warning` / `blocked`) are implemented in `shared/renderPreflight.ts` (e.g. ultra quality, resolution caps, duration vs `maxDurationSec` / `warnDurationSec`, 120 fps rules, complexity score).

For partial render jobs, `durationSec` means the normalized export-range duration, not the full audio-file length.

**Fail-closed audio probe:** if `probeAudioDurationSeconds()` returns `null`,
the request is rejected with `RENDER_AUDIO_DURATION_UNKNOWN` (HTTP 422).
Previously it defaulted to `durationSec = 0`, silently disabling duration checks.

Relevant files: `shared/renderPreflight.ts`, `backend/src/render/preflightCapabilities.ts`,
`backend/src/render/routes.ts` (POST `/api/render` handler: preflight call + comment).

---

## 6. Render execution: segmented pipeline

`backend/src/render/worker.ts → runRenderJob()`

### Overview

```
decode audio → analyze audio → normalize render range → build segments for selected window → init worker pool
→ pre-simulate stateful effects (once, entire track)
→ for each segment:
    clearCanvas on workers (s > 0)
    renderSegmentToFile → temp MP4 (no audio)
→ ffmpeg -f concat -c:v copy + trimmed audio mux → final output.mp4
→ cleanup temp dir
```

### Segmentation

The selected export window is split into `RENDER_SEGMENT_DURATION_SEC`-second segments (default 30 s).
Each segment is rendered independently into a temp MP4 in `os.tmpdir()/render_<jobId>/`.
The final `ffmpeg -f concat -c:v copy` reassembles them with a single audio mux — no
video re-encoding.

**Why:** a 2-min 720p track at 30 fps produces 3 600 frames × 3.5 MB = 12.6 GB of raw
RGBA data total. Without segmentation, workers 1 and 2 would finish their chunks and
accumulate up to ~8.4 GB in the reorder buffer while waiting for worker 0 to drain.
With segments, only one 30-second window (≤ ~210 MB with backpressure) is live at a time.

**Temp file cleanup** happens in the `finally` block — on success, cancel, and error.

### Backpressure semaphore

A token pool (`MAX_INFLIGHT_FRAMES`, default 60) limits how many raw frames can be
buffered in the reorder buffer at once.

```
frameWorker: before rendering each frame → postMessage({ type: 'requestToken' })
worker.ts:   acquireToken() → postMessage({ type: 'tokenGranted' })
worker.ts:   after writing frame to ffmpeg stdin → releaseToken()
```

RAM cap: `60 × 3.5 MB (720p) = 210 MB` regardless of track length.

### Stateful effects (smoke, fire, etc.)

Before rendering, `runPreSimulation()` ticks all stateful effects through the entire
track without canvas — capturing effect states at the warmup-start frame and
real-start frame of every segment. Workers restore these states before warmup and
after warmup respectively. This guarantees seamless visual continuity at segment
boundaries without canvas re-rendering. Same pattern as the original `chunkBoundaryStates`
mechanism in the non-segmented code.

For partial render this is also what makes the first output frame context-preserving:
the clip starts with the same effect state it would have had inside a full-track render.

### Worker canvas management

Workers are created **once** per job and reused across all segments.
Between segments, `clearCanvas` is sent to each worker — it recreates the canvas objects
(flushing trail state) without reloading fonts or images.

### Frame workers

`RENDER_FRAME_WORKERS` env var (default `1`) limits parallel `worker_threads` within
a single job. On a 4-core VPS with 8 GB RAM, `1` is the correct default — a single
worker renders 900 frames/segment sequentially, backpressure keeps the reorder buffer
at ≤ 60 frames.

Set to `3` only when the server has enough RAM and you want to exploit multi-core
(increases throughput but raises peak RAM within a segment).

---

## 7. Process model

```
workerService.ts (long-lived, polls DB)
  └─ childProcess.ts (fork per job)
       └─ childRunner.ts
            └─ worker.ts (runRenderJob)
                 ├─ frameWorker (thread 0)
                 ├─ frameWorker (thread 1)  ← only if RENDER_FRAME_WORKERS > 1
                 └─ ...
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
| 5→90 | Per-frame updates: `5 + 85 × framesWritten / totalFrames` |
| 90→100 | ffmpeg concat + audio mux (no per-frame updates here) |
| 100 | Done |

For partial render, `totalFrames` is the number of frames in the selected export range.

`workerService.ts` throttles DB writes to once per second (`PROGRESS_PERSIST_MS = 1000`).

---

## 9. Environment variables

```dotenv
# --- Concurrency ---
RENDER_WORKER_CONCURRENCY=1     # simultaneous jobs (default 1; set 2+ on ≥16 GB servers)
RENDER_FRAME_WORKERS=1          # worker_threads per job (default 1)
MAX_RENDER_RETRIES=2            # max retries for transient errors

# --- Resolution / quality limits (prod defaults; dev has no limits) ---
MAX_RENDER_WIDTH=1280
MAX_RENDER_HEIGHT=720
MAX_RENDER_FPS=30
MAX_RENDER_VIDEO_BITRATE=6000000

# --- Backpressure ---
MAX_INFLIGHT_FRAMES=60          # reorder buffer cap (60 × 3.5 MB = 210 MB at 720p)

# --- Segmented render ---
RENDER_SEGMENT_DURATION_SEC=30  # seconds per segment (default 30)

# --- Quality gate ---
ALLOW_ULTRA_QUALITY=false       # ultra requires a separate high-memory render node
RENDER_PREFLIGHT_TIER=          # override auto-detect: baseline | standard | high
```

---

## 10. Frontend integration

`ExportPanel.tsx` runs `evaluateServerRenderPreflight()` client-side using capabilities from **`GET /api/config`** (field `renderPreflight`, typed `RenderPreflightCapabilities`) or the static fallback `RENDER_PREFLIGHT_CAPABILITIES` when config is not yet loaded.

The same panel also exposes optional `From` / `To` fields for partial render.
The user may type `m:ss`, `h:mm:ss`, or plain seconds; the frontend converts that
to numeric seconds before calling the API.

Preflight result levels (UI):
- `ok` — no preflight hint
- `warning` / `blocked` — hint text is shown (`export-hint--warning` vs `export-hint--danger`); the Export button is **not** disabled solely on preflight level (other flags such as range parse errors or an in-flight export still disable it)

---

## 11. Cleanup and retention

`startCleanupJob()` in `routes.ts` — TTL cleanup removes old outputs and thumbnails,
clears `outputPath`/`thumbnailPath`. Default retention: 24 h after `completedAt`.

Temp segment files (`os.tmpdir()/render_<jobId>/`) are deleted in the `finally` block
of `runRenderJob` — on success, cancel, and error.

---

## 12. Known limitations / future work

- **`AudioData[]` fully in memory** — for a 5-min track at 30 fps, `analyzeAudio()`
  produces ~9 000 `AudioData` objects (FFT + waveform arrays), potentially hundreds of MB.
  The fix is lazy per-segment audio analysis (task 3.2 from the improvement spec).
  Not yet implemented.
- **Single-segment concat for short tracks** — tracks shorter than one segment (< 30 s)
  still go through the segment+concat path, which adds one extra ffmpeg spawn. Negligible cost.
- **No partial retry** — if segment 5 of 8 fails, the whole job restarts from frame 0.
  Segment-level retry would require checkpointing segment output paths in the DB.
