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

## 5. Особое поведение рендера для admin

Для `admin` сняты серверные ограничения рендера:

- bypass лимитов очереди/активных рендеров на пользователя
- bypass блокирующего server preflight на backend
- bypass UI-блокировки preflight на frontend
- bypass limit-check по `maxRenderWidth/maxRenderHeight/maxRenderFps/maxRenderVideoBitrate` при разборе настроек server export

Практически это режим «как в dev» для server export.

## 6. Где в коде

- БД: `backend/src/db/schema.ts`
- Миграция: `backend/migrations/0004_user_roles_and_bans.sql`
- Проверка доступа/банов: `backend/src/auth/middleware.ts`, `backend/src/auth/userAccess.ts`
- Auth-роуты (login/refresh/me): `backend/src/auth/routes.ts`
- Admin API: `backend/src/admin/routes.ts`
- Админ-таб в UI: `frontend/src/pages/app/AdminUsersTab.tsx`
- Рендер-bypass: `backend/src/render/routes.ts`, `frontend/src/components/ExportPanel.tsx`, `frontend/src/App.tsx`

