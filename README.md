# visiomuson

## Email Verification Requirement

- For regular users, verified email is required before access to projects, renders, and editor routes.
- While `emailVerified = false`, a regular user is limited to profile and account actions (including resend verification email).
- Admin users (`role = admin`) are not blocked by unverified email status.
- Enforcement is done on backend via `requireVerifiedEmail` and mirrored on frontend via route/tab guards.

## Storage Quota Policy

- Per-user media quota includes:
  - project media (`audio`, uploaded images, project thumbnails)
  - rendered files (`output.mp4` and render thumbnails)
  - reserved bytes for queued/processing renders (`estimatedOutputBytes`)
- Quota is configured by admin in `Admin -> Storage Policy` (API: `GET/PUT/POST rollback /api/admin/storage-policy`).
- ENV cap for maximum value: `MAX_STORAGE_BYTES_PER_USER`.
- User-facing visibility:
  - profile storage block (`/app?tab=profile`) with usage breakdown
  - top warning banner when usage is near/exceeds configured threshold
- On quota overflow backend returns `429` with `errorCode: STORAGE_QUOTA_EXCEEDED` for uploads and new server renders.

## Demo Projects (Admin-curated)

- Legacy public demo route `/projects/demo` is removed.
- Public demo catalog is available at `/demo-projects`.
- Admin can publish/unpublish any project to this catalog from editor top bar (`D+` / `D-`).
- Any user (including guest) can open demo project via `/demo-projects/:demoProjectId` and edit it.
- Save behavior:
  - non-admin: save creates personal copy (same UX as former demo flow),
  - admin: save updates the source demo project directly.


## Запуск

### В режиме разработки (HMR)
1. Установить зависимости:
   - в корне: `npm install`
   - во фронте: `npm --prefix frontend install`
   - в бэкенде: `npm --prefix backend install`
2. Запустить фронт:
   - `npm run dev`
3. В отдельном терминале запустить API (web):
   - `npm run dev:backend`
4. В третьем терминале запустить render worker:
   - `npm run dev:backend:worker`

Фронт будет на `http://localhost:43117`, API на `http://localhost:43119`.

Для server export в dev `POST /api/render` отправляется напрямую в backend (`http://localhost:43119/api/render`), чтобы избежать нестабильных `ECONNRESET` на multipart через Vite proxy.

Можно одной командой (frontend + backend web + backend worker):
- `npm run dev:all`

### В одном домене (прод/проверка авторизации)
1. Собрать фронт и бэкенд:
   - `npm run build:all`
2. Запустить сервисы:
   - `npm run start`

Открыть `http://localhost:43119`. Фронт и API будут на одном origin, refresh-cookie работает корректно.

`npm run start` запускает два backend-процесса:
- web API/server
- render worker (обрабатывает очередь рендера из БД)

## Server Render Preflight

Для server export теперь есть двухступенчатый preflight:
- frontend получает через `GET /api/config` публичные coarse-лимиты server render и заранее предупреждает о рискованной конфигурации
- backend перед постановкой job в очередь сам проверяет длительность аудио и настройки рендера; если в export заданы `От` / `До`, сначала нормализует выбранный диапазон и считает preflight уже по нему; жёсткие ограничения применяются через active render policy и валидацию `POST /api/render` (без отдельного `RENDER_PREFLIGHT_BLOCKED`)

Опциональный partial render:
- поля `От` / `До` находятся в блоке export и принимают пустое значение, секунды (`75`), `m:ss` и `h:mm:ss`
- пустое `От` означает "с начала", пустое `До` — "до конца"
- для `timelineMode` это не отдельная временная шкала: фильтрация слоёв остаётся в абсолютном времени исходного трека

Важно: клиенту не отдаются реальные характеристики сервера вроде RAM/CPU. Наружу публикуются только безопасные product-level лимиты render policy.

## Frontend декомпозиция (актуально)

Крупная логика экспорта/записи вынесена из `App.tsx` в отдельные модули:
- `frontend/src/hooks/useRenderAndRecording.ts` — server export, local export, recording toggle, `renderSettings`, optional export range
- `frontend/src/render/exportOptions.ts` — типы и таблицы resolution/bitrate/fps
- `shared/renderRange.ts` — общая нормализация диапазона `От` / `До` для frontend и backend
- `frontend/src/layers/layerFactories.ts` — фабрики слоёв (`effect`/`image`/`text`/`shape`)

Локальный WebCodecs export делает context-preserving preroll до `От`, поэтому stateful-эффекты и трейлы на первом экспортируемом кадре не обнуляются.

Это упрощает дальнейшую декомпозицию `App` без изменения поведения UI.
