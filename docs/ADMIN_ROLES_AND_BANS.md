# Роли, Баны и Админ-панель

> Актуально на 2026-04-09.

## 1. Базовая модель ролей

- `user` — обычный пользователь.
- `admin` — администратор.

Поля в таблице `users`:

- `role` (`user` | `admin`)
- `ban_permanent` (`0`/`1`)
- `banned_until` (`unix ms` или `null`)

Миграция: `backend/migrations/0004_user_roles_and_bans.sql`.

## 2. Логика блокировок (банов)

Бан проверяется:

- при `POST /api/auth/login`
- при `POST /api/auth/refresh`
- на защищенных роутингах через `authenticate`

Поведение:

- если `ban_permanent = 1`, вход и доступ блокируются
- если `banned_until > now`, вход и доступ блокируются до этой даты
- если `banned_until <= now`, бан автоматически снимается при проверке

Текст ошибки для клиента:

- `пользователь заблокирован до <дата UTC>`
- `пользователь заблокирован навсегда`

Код ошибки: `USER_BANNED`.

## 3. Админ-панель в UI

Для роли `admin` в `/app` появляется вкладка:

- `admin` (страница управления пользователями)

Возможности:

- просмотр всех пользователей
- выдать бан на N минут
- выдать бан навсегда
- снять бан
- удалить пользователя

Ограничения безопасности:

- нельзя забанить `admin`-пользователя
- нельзя удалить `admin`-пользователя
- нельзя удалить самого себя из админ-панели

## 4. Admin API

Префикс: `/api/admin/*` (требует `authenticate + requireAdmin`).

- `GET /api/admin/users` — список пользователей
- `PATCH /api/admin/users/:userId/ban` — управление баном
  - `{ durationMinutes: number }` — временный бан
  - `{ permanent: true }` — вечный бан
  - `{ clear: true }` — снять бан
- `DELETE /api/admin/users/:userId` — удалить пользователя
- `GET /api/admin/render-policy` — получить текущую render policy + env caps + историю
- `PUT /api/admin/render-policy` — сохранить изменённую render policy (явно по кнопке Save)
- `POST /api/admin/render-policy/rollback` — откат к одной из последних конфигураций (`historyId`)

## 5. Render Policy и ограничения

Актуальная модель:

- `admin` **не** обходит ограничения рендера.
- ENV-переменные задают верхний потолок (caps).
- Админ через панель может задать рабочие значения ниже ENV caps.
- Изменения применяются только к **новым** jobs (проверка идёт в `POST /api/render`).
- Сохраняется история последних 5 версий policy, доступен быстрый rollback.
- Preflight для server export работает как подсказка (warning), а не как блокировка старта по `RENDER_PREFLIGHT_BLOCKED`.

## 6. Где в коде

- БД: `backend/src/db/schema.ts`
- Миграция: `backend/migrations/0004_user_roles_and_bans.sql`
- Миграция render policy: `backend/migrations/0005_render_policy.sql`
- Проверка доступа/банов: `backend/src/auth/middleware.ts`, `backend/src/auth/userAccess.ts`
- Auth-роуты (login/refresh/me): `backend/src/auth/routes.ts`
- Admin API: `backend/src/admin/routes.ts`
- Админ-таб в UI: `frontend/src/pages/app/AdminUsersTab.tsx`
- Render policy сервис: `backend/src/render/policy.ts`
- Применение policy при старте job: `backend/src/render/routes.ts`
- Advisory preflight capabilities: `backend/src/render/preflightCapabilities.ts`
