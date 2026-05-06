?# CI Guide

Актуально на: 2026-05-03

## Что уже настроено

- Workflow: `.github/workflows/ci.yml`
- Триггеры:
  - `push` в `main`
  - `pull_request`
- Шаги pipeline:
  1. install зависимостей (`root`, `frontend`, `backend`)
  2. `npm --prefix frontend run build`
  3. `npm --prefix backend run build`
  4. запуск backend + `npm run test:smoke`

## Локальный запуск перед PR

```bash
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

Smoke (в отдельном терминале сначала поднять backend):

```bash
npm --prefix backend exec tsx src/index.ts
npm run test:smoke
```

## Что проверяет smoke

Скрипт: `tests/smoke/api-smoke.mjs`

- `GET /api/health` -> `200`, `{ ok: true }`
- Проверка security headers на `/api/health`:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy` (проверка ключевых capability)
- `GET /api/config` -> `200`, проверка структуры `palettes` и `effects`
- `GET /api/auth/me` без токена -> `401`, `{ error: "Unauthorized" }`

## Troubleshooting

### Smoke упал в CI

Проверь:

1. Поднялся ли backend в шаге `Run smoke tests`.
2. Доступен ли `http://127.0.0.1:43119/api/health`.
3. Не изменился ли контракт `/api/config` или `/api/auth/me`.

В CI backend стартует с редиректом stdout/stderr в `backend-smoke.log` (в рамках job step).

### Локально `test:smoke` падает сразу

Частая причина: backend не запущен.  
`test:smoke` не поднимает backend сам, он только проверяет API.

### Локально `frontend build` падает с `spawn EPERM`

Это типичное ограничение sandbox/локального окружения процесса.  
Проверяй сборку в нормальной shell-сессии или через GitHub Actions runner.

## Branch Protection (обязательный quality gate)

Чтобы действительно запретить merge без зеленого CI:

1. GitHub -> `Settings` -> `Branches` -> `Add branch protection rule`
2. Branch name pattern: `main`
3. Включить:
   - `Require a pull request before merging`
   - `Require status checks to pass before merging`
4. В required checks выбрать job `build-and-smoke` (из workflow `CI`)

После этого merge в `main` без успешного CI будет заблокирован.
