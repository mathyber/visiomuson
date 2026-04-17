# Роли, Баны и Админ-панель

> Актуально на 2026-04-13.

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

- `admin` (вкладки: Users, Render Policy, Storage Policy, Backup)

Возможности:

- просмотр всех пользователей
- выдать бан на N минут
- выдать бан навсегда
- снять бан
- удалить пользователя
- редактировать render policy с историей и rollback
- редактировать storage policy (`maxStorageBytesPerUser`, `warnAtPercent`) с историей и rollback
- при вводе `maxStorageBytesPerUser` (в байтах) UI показывает преобразование в GB и MB
- публиковать/снимать проекты в публичном demo-каталоге `/demo-projects` через кнопку `D+ / D-` в TopBar редактора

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
- `GET /api/admin/renders` — список render jobs по всем пользователям (пагинация)
- `DELETE /api/admin/renders/:jobId` — отменить queued/processing render job
- `GET /api/admin/render-policy` — получить текущую render policy + env caps + историю
- `PUT /api/admin/render-policy` — сохранить изменённую render policy (явно по кнопке Save)
- `POST /api/admin/render-policy/rollback` — откат к одной из последних конфигураций (`historyId`)
- `GET /api/admin/storage-policy` — получить текущую storage policy + env caps + историю
- `PUT /api/admin/storage-policy` — сохранить изменённую storage policy (явно по кнопке Save)
- `POST /api/admin/storage-policy/rollback` — откат к одной из последних конфигураций (`historyId`)
- `POST /api/admin/users/:userId/storage/recalculate` — принудительно пересчитать storage usage пользователя
- `POST /api/admin/backup/request` — отправить одноразовый код подтверждения на email админа
- `POST /api/admin/backup/create` — создать snapshot backup (`db.sqlite + uploads`, без `outputs`) по 6-значному коду
- `GET /api/admin/backup/:backupId/download` — скачать backup как `tar.gz` архив (требует admin-авторизацию)

## 5. Render/Storage Policy и ограничения

Актуальная модель:

- `admin` **не** обходит ограничения рендера.
- ENV-переменные задают верхний потолок (caps).
- Админ через панель может задать рабочие значения ниже ENV caps.
- Изменения применяются только к **новым** jobs (проверка идёт в `POST /api/render`).
- Сохраняется история последних 5 версий policy, доступен быстрый rollback.
- Preflight для server export работает как подсказка (warning), а не как блокировка старта по `RENDER_PREFLIGHT_BLOCKED`.
- Для storage policy действует аналогичная схема caps + effective:
  - `maxStorageBytesPerUser` ограничен `MAX_STORAGE_BYTES_PER_USER` из ENV.
  - `warnAtPercent` задаёт порог предупреждений в UI (TopBar + Profile).
  - При превышении квоты backend блокирует новые uploads/рендеры с `errorCode: STORAGE_QUOTA_EXCEEDED`.

## 6. Где в коде

- БД: `backend/src/db/schema.ts`
- Миграция: `backend/migrations/0004_user_roles_and_bans.sql`
- Миграция render policy: `backend/migrations/0005_render_policy.sql`
- Миграция storage quota/policy: `backend/migrations/0008_storage_quota.sql`
- Миграция admin backup OTP: `backend/migrations/0009_admin_backup_otp.sql`
- Миграция demo-проектов: `backend/migrations/0010_demo_projects.sql`
- Проверка доступа/банов: `backend/src/auth/middleware.ts`, `backend/src/auth/userAccess.ts`
- Auth-роуты (login/refresh/me): `backend/src/auth/routes.ts`
- Admin API: `backend/src/admin/routes.ts`
- Admin backup service: `backend/src/admin/backup.ts`
- Админ-таб в UI: `frontend/src/pages/app/AdminUsersTab.tsx`
- Storage policy таб в UI: `frontend/src/pages/app/AdminStoragePolicyTab.tsx`
- Backup таб в UI: `frontend/src/pages/app/AdminBackupTab.tsx`
- Публичный demo API: `backend/src/demoProjects/routes.ts`
- Render policy сервис: `backend/src/render/policy.ts`
- Storage policy сервис: `backend/src/storage/policy.ts`
- Storage usage/quota сервис: `backend/src/storage/stats.ts`
- User storage API: `backend/src/storage/routes.ts`
- Применение policy при старте job: `backend/src/render/routes.ts`
- Advisory preflight capabilities: `backend/src/render/preflightCapabilities.ts`
