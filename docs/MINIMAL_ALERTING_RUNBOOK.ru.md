# Минимальные алерты "сайт/рендер лег"

Обновлено: 2026-04-13

## Что реализовано

В backend включён встроенный alert-runner (email админу), который проверяет:

1. `readiness` деградацию:
   - DB недоступна
   - `uploads`/`outputs` недоступны на запись
   - `ffmpeg` недоступен
   - heartbeat render worker stale/missing
2. `render queue stuck`:
   - слишком старый `queued` job
   - слишком старый `processing` job

При восстановлении отправляется отдельное письмо `... recovered`.

## Куда отправляются письма

На email всех пользователей с:
- `role = admin`
- `emailVerified = true`

## Переменные окружения

Добавить в `backend/.env`:

```env
ALERTS_ENABLED=true
ALERTS_POLL_MS=60000
ALERTS_COOLDOWN_MS=900000
ALERTS_QUEUE_STUCK_MS=600000
ALERTS_PROCESSING_STUCK_MS=1800000
```

Важно: для отправки нужен рабочий SMTP/Resend конфиг (`SMTP_*`).

## Минимальная проверка после деплоя

1. Убедиться, что web поднят:
```bash
systemctl status visiomuson-web --no-pager -l
```
2. Убедиться, что worker поднят:
```bash
systemctl status visiomuson-worker --no-pager -l
```
3. Проверить readiness:
```bash
curl -sS http://127.0.0.1:43119/api/readiness
```
4. Проверить, что alert-runner стартовал:
```bash
journalctl -u visiomuson-web -n 100 --no-pager | grep "\[alerts\]"
```

## Ограничение

Если сам `web` процесс полностью упал, встроенный алерт не отправит письмо (процесс мёртв).
Для этого нужен внешний uptime-checker (cron/netdata/uptime-robot).
