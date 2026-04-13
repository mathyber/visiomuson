# Visiomuson: что еще нужно сделать для стабилизации и readiness к production

Дата аудита: 2026-04-13

## Короткий вывод

Проект уже можно собрать в production (`npm run build:all` проходит), и у него сильное функциональное ядро: редактор, auth, проекты, render worker, серверный экспорт, локальный экспорт, документация по фичам и ручной тест-план.

Но до реально устойчивого production-состояния не хватает не столько новых фич, сколько инженерных гарантий: автоматических проверок, наблюдаемости, эксплуатационных процедур, прод-конфигурации и защиты от деградации данных/очередей/файлов.

## Risk Acceptance (Owner Decision)

На дату **2026-04-13** владелец проекта **осознанно отказывается** от внедрения обязательного CI quality gate в составе:
- `lint`
- `typecheck`
- стабильный `e2e`

Это зафиксированное управленческое решение, принятое с пониманием рисков:
- повышенная вероятность регрессий;
- отсутствие автоматической блокировки merge по качественным проверкам.

Решение подлежит пересмотру при первом критическом инциденте или перед масштабированием публичного релиза.
Границы и принятые риски зафиксированы отдельно: `docs/OWNER_SCOPE.md`.

## Что блокирует production прямо сейчас

### 1. Реальная email-доставка — закрыто

- На production уже подключён и настроен провайдер **Resend**.
- Поток подтверждения email и сброса пароля считается запущенным в боевом режиме.
- Дальше поддерживаем как операционную задачу:
  - мониторинг deliverability и bounce/complaint метрик;
  - контроль ротации SMTP/API-секретов;
  - проверка SMTP-конфига после релизов/миграций.

### 2. Ввести CI с обязательными проверками на каждый merge

- В репозитории уже есть `.github/workflows/ci.yml` (build + smoke), но quality gate пока неполный.
- Что сделать:
  - расширить CI обязательными проверками (`lint`, `typecheck`, стабильный e2e/regression)
  - запретить merge в `main` без зелёного CI через branch protection

### 3. Добавить нормальный тестовый контур, а не только ручные сценарии

- Есть подробный ручной тест-план в [docs/TEST_PLAN.md](d:\my-projects\claude-code\musiclights\docs\TEST_PLAN.md) и несколько Playwright-скриптов в [tests/auth/auth.spec.mjs](d:\my-projects\claude-code\musiclights\tests\auth\auth.spec.mjs), но:
  - test scripts уже есть в `package.json` (`test`, `test:e2e`, `test:smoke`)
  - нет unit/integration тестов backend
  - нет обязательного smoke/regression прогона перед релизом
- Что сделать:
  - добавить `test`, `test:e2e`, `test:smoke`
  - покрыть auth, projects, render routes, queue recovery, TTL cleanup
  - вынести auth e2e из ad-hoc скрипта в воспроизводимый CI-friendly сценарий

### 4. Закрепить процесс миграций БД как обязательный deploy-шаг

- Inline-миграции уже убраны, есть отдельный раннер и команда `npm --prefix backend run migrate`.
- Для production остаются риски:
  - rollback strategy не закреплена как операционная процедура
  - миграции не проверяются автоматически в staging-процессе каждого релиза
- Что сделать:
  - формализовать deploy/rollback runbook с обязательным шагом `migrate`
  - вести минимальный сценарий по документу: `docs/DEPLOY_ROLLBACK_MINIMUM.ru.md`
  - добавить проверку миграций в release pipeline

### 5. Настроить backups и recovery для SQLite и файлового хранилища

- База и файлы лежат локально (`DB_PATH`, `UPLOADS_DIR`, `OUTPUTS_DIR`), но нет зафиксированной процедуры:
  - резервного копирования
  - проверки восстановления
  - retention policy
- Что сделать:
  - зафиксировать manual backup policy для solo-режима (без `outputs`)
  - фиксированный retention (например: 5 последних архивов)
  - добавить защищённую ручную admin-операцию backup (OTP на email + одноразовый код + audit trail)
  - документированный restore runbook + минимум один реальный restore drill report
  - вести по документу: `docs/BACKUP_RETENTION_AND_RESTORE_DRILL.ru.md`

## Что нужно сделать в ближайший спринт для стабилизации

### 6. Ввести health/readiness checks уровня сервиса, а не только `ok: true`

- Сейчас есть и `health`, и `readiness` endpoint в [backend/src/index.ts](d:\my-projects\claude-code\musiclights\backend\src\index.ts).
- Следующий шаг:
  - интегрировать `readiness` в внешний мониторинг/алерты
  - формализовать реакцию на деградацию readiness
- Что сделать:
  - `/api/health` оставить как liveness
  - использовать readiness как обязательный post-deploy smoke

### 7. Добавить наблюдаемость: structured logs, metrics, alerts

- Логирование есть только на уровне Fastify logger и отдельных `console.error`.
- Нет метрик и оповещений по:
  - падениям render jobs
  - stuck jobs
  - росту очереди
  - ошибкам auth/email
- Что сделать:
  - унифицировать structured logging
  - считать job success/error/cancel ratios
  - считать queue latency и worker throughput
  - подключить алерты на частые ошибки и рост очереди
  - минимум уже закрыт встроенным email-alert runner: см. `docs/MINIMAL_ALERTING_RUNBOOK.ru.md`

### 8. Ограничить и валидировать не только аудио, но и image uploads

- Для аудио и изображений уже есть server-side validation (MIME/extension/size).
- Открытый вопрос: дальнейшее усиление политики безопасности/обработки (например, отдельная стратегия для SVG при изменении требований).
- Что сделать:
  - периодически ревизовать whitelist и лимиты под фактическую нагрузку
  - документировать изменения upload policy в release notes

### 9. Ввести quotas и lifecycle management для пользовательских файлов

- Для render outputs есть TTL cleanup в [backend/src/render/routes.ts](d:\my-projects\claude-code\musiclights\backend\src\render\routes.ts), но этого недостаточно.
- Нет общих ограничений на:
  - объем файлов на пользователя
  - количество проектов/jobs
  - общий рост `uploads` и `outputs`
- Что сделать:
  - per-user quota
  - cleanup abandoned uploads
  - лимиты на параллельные job creation

### 10. Защитить прод от залипания и перегруза render worker

- Worker умеет recover stuck jobs при старте, это хорошо.
- Но для production не хватает:
  - явной retry policy
  - dead-letter / quarantine для repeatedly failing jobs
  - ограничений на тяжелые рендеры
- Что сделать:
  - лимитировать resolution/fps/bitrate по тарифу или профилю сервера
  - ввести max render duration / max input length
  - добавить причину фейла и операционные коды ошибок

### 11. Зафиксировать production deployment contract

- Есть [backend/.env.example](d:\my-projects\claude-code\musiclights\backend\.env.example), но этого мало для стабильной эксплуатации.
- Нужны:
  - полный список env
  - пример prod-конфига
  - инструкции по запуску web + worker
  - процесс ротации секретов
- Что сделать:
  - добавить production runbook
  - описать supervisor/process manager
  - описать deploy sequence: build -> migrate -> restart web -> restart worker -> smoke

## Что нужно сделать для качества кода и предсказуемости релизов

### 12. Добавить lint/format/typecheck как отдельные обязательные команды

- В проекте нет оформленного eslint/prettier контура, хотя в коде уже есть `eslint-disable` комментарии.
- Что сделать:
  - добавить `lint`, `lint:fix`, `typecheck`
  - сделать их обязательными в CI

### 13. Нормализовать release checklist

- Сейчас знания размазаны по [docs/RELEASE_READINESS.md](d:\my-projects\claude-code\musiclights\docs\RELEASE_READINESS.md), [docs/ACTION_PLAN.md](d:\my-projects\claude-code\musiclights\docs\ACTION_PLAN.md) и [docs/TEST_PLAN.md](d:\my-projects\claude-code\musiclights\docs\TEST_PLAN.md).
- Что сделать:
  - собрать единый release checklist
  - разделить: pre-deploy, deploy, post-deploy verification, rollback

### 14. Упростить воспроизводимость локального и staging запуска

- Нет Docker/compose-контура и нет staging-профиля.
- Что сделать:
  - либо добавить Docker для стандартного запуска
  - либо четко зафиксировать поддерживаемый self-hosted путь
  - завести staging окружение, максимально похожее на prod

## Что полезно сделать после выхода в первый production

### 15. Защитные HTTP headers и security hardening — частично закрыто

- Уже реализовано в backend:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy`
  - `Content-Security-Policy` (в production)
- Уже покрыто smoke-тестом (`tests/smoke/api-smoke.mjs`) как обязательная проверка CI.
- Что остаётся:
  - периодический аудит CSP/Permissions-Policy при добавлении новых frontend-фич;
  - при необходимости добавить HSTS на уровне reverse proxy.

### 16. Улучшить UX ошибок и операционные сообщения

- Для production нужно, чтобы пользователь видел:
  - понятные причины падения render job
  - оставшееся время/состояние очереди
  - различие между временной ошибкой и постоянной

### 17. Снизить размер frontend bundle

- Production build проходит, но Vite предупреждает о крупном чанке: `assets/index-*.js` около 626 kB.
- Это не стоп-фактор, но это:
  - замедляет cold start
  - ухудшает UX на слабых устройствах
- Что сделать:
  - code splitting
  - lazy loading тяжелых частей editor/export

## Приоритетный порядок работ

### P0 — перед реальным production

- Поднять CI
- Ввести автотесты и smoke-пайплайн
- Перевести БД на управляемые migrations
- Настроить backup/restore

### P1 — в ближайший спринт после этого

- Readiness/health checks
- Logs/metrics/alerts
- Валидация image uploads
- Quotas и cleanup policies
- Deployment runbook
- Lint/typecheck/formal release checklist

### P2 — после первого стабильного запуска

- Улучшение UX ошибок
- Оптимизация bundle size
- Staging/Docker, если нужен повторяемый self-hosted/deploy path

## Итоговая оценка

Сейчас проект выглядит как сильный pre-production продукт с хорошим feature coverage, но еще не как полноценно стабилизированный production service.

Если делать прагматично, то основной фокус должен быть не на новых фичах, а на четырех вещах:

- эксплуатация
- автоматические проверки
- надежность данных
- наблюдаемость

Именно это отделяет "проект можно запустить" от "проект можно безопасно держать в проде".

## Практический план до появления production-сервера

### Статус реализации (обновлено: 2026-04-08)

- Неделя 1 (частично выполнено):
  - Добавлен CI workflow: `.github/workflows/ci.yml`
  - В CI добавлены шаги: install root/frontend/backend, `frontend build`, `backend build`, API smoke
  - Добавлены test scripts в корневой `package.json`: `test`, `test:e2e`, `test:smoke`
  - Добавлен базовый smoke-тест API: `tests/smoke/api-smoke.mjs` (проверки `/api/health`, `/api/config`, `401` для `/api/auth/me`)
- Что еще не закрыто внутри Недели 1:
  - PR protection rule на уровне GitHub-репозитория (запрет merge в `main` без зеленого CI)
  - CI-friendly e2e для auth (текущий `tests/auth/auth.spec.mjs` остается ad-hoc и требует отдельной стабилизации)
- Неделя 2 (выполнено):
  - Inline-миграции убраны из `backend/src/db/client.ts`
  - Добавлен SQL-migrations раннер и отдельная команда `npm --prefix backend run migrate`
  - Добавлен readiness endpoint: `GET /api/readiness` (DB, writable dirs, ffmpeg, worker heartbeat)
  - Добавлена валидация image uploads (MIME/extension/size, ограничение 10MB, политика SVG)
  - Добавлен heartbeat render worker для readiness-проверки
- Неделя 3 (частично выполнено):
  - Добавлены per-user quotas:
    - лимит проектов на пользователя (`MAX_PROJECTS_PER_USER`)
    - лимиты queued/processing render jobs (`MAX_QUEUED_RENDER_JOBS_PER_USER`, `MAX_PROCESSING_RENDER_JOBS_PER_USER`)
  - Добавлены ограничения на тяжелые рендеры:
    - `MAX_RENDER_WIDTH`, `MAX_RENDER_HEIGHT`, `MAX_RENDER_FPS`, `MAX_RENDER_VIDEO_BITRATE`
  - Добавлена retry policy для render jobs:
    - автоматический retry до `MAX_RENDER_RETRIES`
    - quarantine при исчерпании попыток (`errorCode: QUARANTINED_MAX_RETRIES`)
  - В API статусов рендера добавлены `errorCode` и `retryCount`
  - Обновлен `backend/.env.example` новыми лимитами и параметрами retry
- Важная заметка по совместимости SQLite:
  - В миграторе добавлен fallback для `ALTER TABLE ... ADD COLUMN IF NOT EXISTS`, т.к. в некоторых сборках SQLite этот синтаксис не поддерживается.
  - Из-за этого backend больше не падает на `0002_auth_and_thumbnail_columns.sql` в таких окружениях.

### Фаза A — делаем сейчас (без прод-сервера)

1. CI + quality gate
   - Добавить `.github/workflows`: `frontend build`, `backend build`, smoke auth/api.
   - Запретить merge в `main` без зеленого CI.

2. Тестовый контур
   - Добавить команды `test`, `test:e2e`, `test:smoke`.
   - Покрыть минимум: auth, projects, render API, queue recovery, TTL cleanup.

3. Миграции БД
   - Убрать inline SQL-миграции из рантайма.
   - Перейти на управляемые migrations и добавить команду `migrate`.
   - Описать rollback-процедуру.

4. Readiness и защитные ограничения
   - Добавить readiness endpoint: DB, writable directories, ffmpeg, worker loop.
   - Добавить валидацию image upload (MIME/extension/size + политика SVG).
   - Ввести базовые квоты и лимиты на тяжелые рендеры.

5. Надежность рендер-очереди
   - Ввести retry policy.
   - Добавить dead-letter/quarantine для регулярно падающих jobs.
   - Вернуть клиенту операционные коды ошибок и явные причины фейла.

6. Инженерная гигиена релизов
   - Добавить `lint`, `typecheck` (и при необходимости `format`) как обязательные проверки CI.
   - Собрать единый release checklist: pre-deploy, deploy, post-deploy, rollback.

7. Документация эксплуатации
   - Добавить production runbook.
   - Зафиксировать deploy sequence: `build -> migrate -> restart web -> restart worker -> smoke`.
   - Добавить Docker/compose или четко описать поддерживаемый self-hosted путь.

### Фаза B — в день появления production-сервера

1. Реальная email-доставка
   - Статус: реализовано на production через Resend.
   - Поддержка: мониторинг доставляемости, ротация секретов, периодическая e2e-проверка auth email flows.

2. Backup/restore в реальной среде
   - Статус: частично реализовано (есть admin manual backup endpoint с email OTP и snapshot `db + uploads`, без `outputs`).
   - Зафиксировать manual backup policy (solo-friendly) + фиксированный retention.
   - Провести и задокументировать реальный restore drill.
   - Критерии закрытия: см. `docs/BACKUP_RETENTION_AND_RESTORE_DRILL.ru.md`.

3. Наблюдаемость и алерты
   - Подключить метрики (jobs, queue, auth/email errors) и дашборды.
   - Включить алерты на деградацию и частые ошибки.
   - Проверить срабатывание алертов на тестовых инцидентах.

4. Проверка deployment contract на проде
   - Прогнать полный сценарий: `build -> migrate -> restart web -> restart worker -> smoke`.
   - Проверить rollback в условиях реального окружения.
   - Критерии закрытия: см. `docs/DEPLOY_ROLLBACK_MINIMUM.ru.md`.

5. Staging, близкий к production
   - Поднять staging-окружение максимально похожее на прод.
   - Прогонять релизы через staging перед продом.

### Рекомендуемая последовательность

1. Неделя 1: CI, тестовые команды, базовые smoke.
2. Неделя 2: migrations, readiness, image validation.
3. Неделя 3: quotas, render reliability, runbook/checklists.
4. После появления сервера: email, backup/restore, observability, staging, боевой deploy/rollback rehearsal.
