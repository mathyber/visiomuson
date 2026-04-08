# Render Pipeline (Server Export)

Last updated: 2026-04-07

This document describes how server render works after the queue/worker refactor.

## 1. High-level Architecture

Server render is split into two backend roles:

- `backend web` (`backend/src/index.ts` + `backend/src/render/routes.ts`)
- `backend render worker` (`backend/src/render/workerService.ts`)

The `web` process is API-only for render jobs.
The `worker` process is execution-only for render jobs.

The source of truth for job state is `render_jobs` in SQLite.

## 2. Why this design

Goals:

- do not lose render jobs on page reload/reopen
- keep progress/status recoverable from server state
- isolate heavy render CPU load from user-facing API latency
- make queue behavior predictable and debuggable

## 3. Job lifecycle

Statuses:

- `queued`
- `processing`
- `done`
- `error`
- `cancelled`

Flow:

1. User calls `POST /api/render` with audio + settings.
2. Web API validates/sanitizes settings (`parseSettings()`), stores job in DB as `queued`.
3. Worker service polls DB, claims next `queued` job, marks `processing`.
4. Worker runs render in child process (Skia + FFmpeg path).
5. Progress/status patches are written back to DB.
6. On success: `done`, `progress=100`, `outputPath`, `completedAt`.
7. On failure: `error`, `error`, `completedAt`.
8. On cancel: `cancelled`, `completedAt`.

## 4. API behavior

Render API endpoints:

- `POST /api/render` -> create job
- `GET /api/render` -> latest jobs for current user
- `GET /api/render/:jobId` -> status/progress
- `GET /api/render/:jobId/download` -> download MP4 if `done`
- `GET /api/render/:jobId/thumbnail` -> download generated jpeg thumbnail
- `DELETE /api/render/:jobId/output` -> delete output file while keeping job history
- `DELETE /api/render/:jobId` -> cancel queued/processing job

Security/ownership:

- all render endpoints require auth
- job reads/download/cancel are scoped to `request.userId`

## 5. Queue behavior

Queue is durable in DB (`render_jobs.status`), not in web-memory.

Worker behavior:

- claims only `queued` jobs
- enforces local concurrency (`RENDER_WORKER_CONCURRENCY`, default `2`)
- periodically checks DB for `cancelled` and aborts active jobs
- recovers stuck jobs on startup: `processing -> queued`

This allows restart recovery without client-side hacks.

## 6. Process model

Render execution model:

- worker service is long-lived
- each job is rendered in a dedicated child process (`childProcess.ts` + `childRunner.ts`)
- child emits progress/status updates to parent
- parent persists updates to DB

Benefits:

- isolates per-job crashes
- keeps worker control loop stable
- avoids blocking web API process with heavy render execution

## 7. Frontend integration

Frontend render status context:

- restores current active job from `GET /api/render` (server truth)
- polls `GET /api/render/:jobId` for active job
- no longer relies on one local `jobId` as primary state

Result:

- reload/reopen does not lose active server-render job tracking
- completed files remain downloadable until backend TTL cleanup removes output
- dedicated history UI is available at `/app?tab=renders`

## 8. Cleanup and retention

Current cleanup:

- `startCleanupJob()` in `routes.ts`
- TTL cleanup removes old outputs and thumbnails, clears `outputPath`/`thumbnailPath`
- default retention: 24h after `completedAt`

Once output is removed, download endpoint returns not found for that file.

## 9. Run commands

Development:

- `npm run dev:all`
  - frontend dev server
  - backend web
  - backend render worker
- default local URLs:
  - frontend: `http://localhost:43117`
  - backend API: `http://localhost:43119`
- in local dev, `render.start` is sent directly to backend (`http://localhost:43119/api/render`) to avoid flaky Vite proxy resets on multipart upload

Production:

- `npm run build:all`
- `npm run start`
  - backend web
  - backend render worker

## 10. Future improvements

Recommended next steps:

- DB lease/heartbeat fields for robust multi-worker coordination
- explicit retry policy for transient failures
- stage-level progress (`decode/analyze/render/mux`)
- render history pagination and filtering (current UI is basic list)
- metrics and alerts for job failure rates and queue latency
