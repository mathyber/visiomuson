# Deploy/Rollback Minimum (solo-friendly)

Обновлено: 2026-04-13

Цель: зафиксировать один рабочий сценарий деплоя и отката, который реально
прогоняется и считается закрытым пунктом для production minimum.

## 1) Предусловия

1. Есть свежий backup `db + uploads` (через админ-кнопку).
2. На сервере настроены сервисы:
   - `visiomuson-web`
   - `visiomuson-worker`
3. В `backend/.env` корректны пути (`DB_PATH`, `UPLOADS_DIR`, `OUTPUTS_DIR`).

## 2) Deploy (фиксированный порядок)

Порядок обязателен:
`build -> migrate -> restart web -> restart worker -> smoke`

Команды:

```bash
# 1) build
npm run build:all

# 2) migrate
npm --prefix backend run migrate

# 3) restart web
sudo systemctl restart visiomuson-web

# 4) restart worker
sudo systemctl restart visiomuson-worker

# 5) smoke
curl -f http://127.0.0.1:43119/api/health
curl -f http://127.0.0.1:43119/api/readiness
```

Если любой шаг упал: deploy считается `FAIL`, переход к rollback.

## 3) Rollback (фиксированный порядок)

Порядок обязателен:
`stop -> restore db/uploads -> start -> smoke`

Команды:

```bash
# 1) stop
sudo systemctl stop visiomuson-worker
sudo systemctl stop visiomuson-web

# 2) restore db/uploads
cp /opt/visiomuson/data/backups/<backup-id>/db.sqlite /opt/visiomuson/data/db.sqlite
rsync -a --delete /opt/visiomuson/data/backups/<backup-id>/uploads/ /opt/visiomuson/data/uploads/

# 3) start
sudo systemctl start visiomuson-web
sudo systemctl start visiomuson-worker

# 4) smoke
curl -f http://127.0.0.1:43119/api/health
curl -f http://127.0.0.1:43119/api/readiness
```

Если smoke после rollback не проходит: инцидент `P1`, сервис в degraded state.

## 4) Rehearsal (обязательная практика)

Нужно один раз реально прогнать оба сценария:

1. Deploy rehearsal: `PASS/FAIL`
2. Rollback rehearsal: `PASS/FAIL`
3. Зафиксировать дату и исполнителя

## 5) Definition of Done

Пункт `Один рабочий deploy/rollback сценарий` закрыт, если:

1. Есть этот документ с буквальными командами.
2. Есть запись о реальном прогоне deploy и rollback.
3. Последний rehearsal не старше 31 дня.

## 6) Шаблон отчета

```md
# Deploy/Rollback Rehearsal Report

- Дата: YYYY-MM-DD
- Исполнитель: <имя>
- Хост: <server>
- Backup id: <backup-id>

## Deploy
- Результат: PASS/FAIL
- Примечания: <кратко>

## Rollback
- Результат: PASS/FAIL
- Примечания: <кратко>

## Итог
- Статус: PASS/FAIL
- Следующий контроль до: YYYY-MM-DD
```
