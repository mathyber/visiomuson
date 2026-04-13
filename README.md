# visiomuson

## Email Verification Requirement

- For regular users, verified email is required before access to projects, renders, and editor routes.
- While `emailVerified = false`, a regular user is limited to profile and account actions (including resend verification email).
- Admin users (`role = admin`) are not blocked by unverified email status.
- Enforcement is done on backend via `requireVerifiedEmail` and mirrored on frontend via route/tab guards.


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
- backend перед постановкой job в очередь сам проверяет длительность аудио и настройки рендера; слишком тяжёлые job отклоняются с `422` и `RENDER_PREFLIGHT_BLOCKED`

Важно: клиенту не отдаются реальные характеристики сервера вроде RAM/CPU. Наружу публикуются только безопасные product-level лимиты render policy.

## Frontend декомпозиция (актуально)

Крупная логика экспорта/записи вынесена из `App.tsx` в отдельные модули:
- `frontend/src/hooks/useRenderAndRecording.ts` — server export, local export, recording toggle, `renderSettings`
- `frontend/src/render/exportOptions.ts` — типы и таблицы resolution/bitrate/fps
- `frontend/src/layers/layerFactories.ts` — фабрики слоёв (`effect`/`image`/`text`)

Это упрощает дальнейшую декомпозицию `App` без изменения поведения UI.
