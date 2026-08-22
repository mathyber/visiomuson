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


Возможности:

- просмотр всех пользователей
- выдать бан на N минут
- выдать бан навсегда
- снять бан
- удалить пользователя
- редактировать storage policy (`maxStorageBytesPerUser`, `warnAtPercent`) с историей и rollback
- при вводе `maxStorageBytesPerUser` (в байтах) UI показывает преобразование в GB и MB
- публиковать/снимать проекты в публичном demo-каталоге `/demo-projects` через кнопку `D+ / D-` в TopBar редактора

Ограничения безопасности:

- нельзя забанить `admin`-пользователя
- нельзя удалить `admin`-пользователя
- нельзя удалить самого себя из админ-панели

## 3.1. Скрытая кнопка "Compare video"

В редакторе (`frontend/src/App.tsx`) под превью есть кнопка `Compare video` —
позволяет админу загрузить произвольное видео (например, референс/скриншот с
другого сервиса) и проигрывать его синхронно с превью для визуального
сравнения. Кнопка не находится в обычном UI-flow и по умолчанию скрыта: она
не рендерится, пока не активирован секретный toggle.

Активация: **Ctrl + Alt + Shift + 9** (глобальный `keydown`, слушатель висит
только пока `user.role === 'admin'`). Повторное нажатие той же комбинации
снова скрывает кнопку и закрывает открытую панель сравнения.

Реализация: `adminCompareUnlocked` state + keydown-эффект в `App.tsx`, рядом
с `openAdminCompare`/`handleAdminCompareVideoPick`. Специально не описано в
`docs/ONBOARDING.md` / `GuidePage` — это админский инструмент для внутреннего
использования, не часть обычного UX.

## 3.2. Секретный просмотр сайта "как не-админ"

Для админа есть возможность на пару минут визуально посмотреть весь сайт так,
как его видит обычный `user` (скрыть вкладку admin в TopBar, кнопку "Admin"
в `/app`, admin-only контролы в редакторе и т.д.) — без выхода из аккаунта и
без переключения ролей на сервере.

Активация: **Ctrl + Alt + Shift + 0** — глобальный `keydown`-toggle,
живёт в `AuthProvider` (`frontend/src/auth/AuthContext.tsx`). Повторное
нажатие возвращает обратно.

Важно:
- Это **чисто фронтенд/визуальная** подмена: `AuthContext` отдаёт остальному
  приложению `{ ...realUser, role: 'user' }` вместо реального `user`, только
  пока флаг включён.
- Флаг `viewAsNonAdmin` живёт исключительно в React state конкретного таба.
  **Ничего не пишется** ни в `localStorage` (`ml_user` в нём всегда содержит
  реальный `role`), ни на backend/в БД — обновление страницы мгновенно
  сбрасывает эффект.
- JWT/сессия остаются admin-сессией: прямые вызовы admin API (если их
  дернуть в обход UI) по-прежнему сработают — это только маскировка UI, а
  не понижение прав.
- Пока включено, в TopBar показывается малозаметная подпись "non-admin
  view" (`.topbar-nonadmin-badge` в `styles.css`), чтобы не забыть, что
  режим активен.

## 4. Admin API

Префикс: `/api/admin/*` (требует `authenticate + requireAdmin`).

- `GET /api/admin/users` — список пользователей
- `PATCH /api/admin/users/:userId/ban` — управление баном
  - `{ durationMinutes: number }` — временный бан
  - `{ permanent: true }` — вечный бан
  - `{ clear: true }` — снять бан
- `DELETE /api/admin/users/:userId` — удалить пользователя
- `GET /api/admin/storage-policy` — получить текущую storage policy + env caps + историю
- `PUT /api/admin/storage-policy` — сохранить изменённую storage policy (явно по кнопке Save)
- `POST /api/admin/storage-policy/rollback` — откат к одной из последних конфигураций (`historyId`)
- `POST /api/admin/users/:userId/storage/recalculate` — принудительно пересчитать storage usage пользователя
- `POST /api/admin/backup/request` — отправить одноразовый код подтверждения на email админа
- `GET /api/admin/backup/:backupId/download` — скачать backup как `tar.gz` архив (требует admin-авторизацию)

## 5. Storage Policy и ограничения

Актуальная модель:

- `admin` **не** обходит ограничения рендера.
- ENV-переменные задают верхний потолок (caps).
- Админ через панель может задать рабочие значения ниже ENV caps.
- Сохраняется история последних 5 версий policy, доступен быстрый rollback.
- Для storage policy действует аналогичная схема caps + effective:
  - `maxStorageBytesPerUser` ограничен `MAX_STORAGE_BYTES_PER_USER` из ENV.
  - `warnAtPercent` задаёт порог предупреждений в UI (TopBar + Profile).
  - При превышении квоты backend блокирует новые uploads/рендеры с `errorCode: STORAGE_QUOTA_EXCEEDED`.

## 6. Где в коде

- БД: `backend/src/db/schema.ts`
- Миграция: `backend/migrations/0004_user_roles_and_bans.sql`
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
- Storage policy сервис: `backend/src/storage/policy.ts`
- Storage usage/quota сервис: `backend/src/storage/stats.ts`
- User storage API: `backend/src/storage/routes.ts`
