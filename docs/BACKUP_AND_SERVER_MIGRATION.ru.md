# Visiomuson: БД, бэкапы и переезд на новый сервер

Обновлено: 2026-04-08

Этот документ описывает:

1. Что именно нужно бэкапить в текущей архитектуре.
2. Как настроить регулярные бэкапы.
3. Как восстановиться после сбоя.
4. Как переехать на новый сервер с минимальным простоем.

Связанная обязательная политика:
- `docs/BACKUP_RETENTION_AND_RESTORE_DRILL.ru.md` (фиксированный retention + monthly restore drill).

## 1. Где лежат данные проекта

Состояние приложения хранится в трех местах:

1. `DB_PATH` (SQLite БД), обычно:
   - `/opt/visiomuson/data/db.sqlite`
2. `UPLOADS_DIR` (исходные пользовательские файлы):
   - `/opt/visiomuson/data/uploads`
3. `OUTPUTS_DIR` (готовые рендеры и превью):
   - `/opt/visiomuson/data/outputs`

Важно:

1. Бэкап только БД недостаточен: потеряются загруженные файлы.
2. `OUTPUTS_DIR` можно считать кэшем/временным слоем, если вас устраивает потеря старых output-файлов (в проекте уже есть TTL-cleanup).

## 2. Рекомендуемая стратегия бэкапов

## 2.1 Минимальный рабочий вариант

1. Ежедневно: backup SQLite.
2. Ежедневно: архив `uploads`.
3. `outputs` не бэкапить (или бэкапить только при необходимости).
4. Хранить копии вне текущего сервера (S3/другой VPS).

## 2.2 Ретеншн

1. Держать минимум 7 дней локально.
2. Держать 14-30 дней в удаленном хранилище.

## 3. Скрипт полного бэкапа

Создайте файл `/opt/visiomuson/bin/backup-all.sh`:

```bash
#!/usr/bin/env bash
set -euo pipefail

BASE="/opt/visiomuson"
DATA="$BASE/data"
BKP="$DATA/backups"
TS="$(date +%F_%H-%M-%S)"

mkdir -p "$BKP"

DB_SRC="$DATA/db.sqlite"
DB_BKP="$BKP/db_${TS}.sqlite"
UPL_BKP="$BKP/uploads_${TS}.tar.gz"
OUT_BKP="$BKP/outputs_${TS}.tar.gz"

echo "[backup] start: $TS"

# 1) Консистентный бэкап SQLite
sqlite3 "$DB_SRC" ".backup '$DB_BKP'"

# 2) Бэкап uploads (обязателен)
tar -czf "$UPL_BKP" -C "$DATA" uploads

# 3) Бэкап outputs (опционально: закомментируйте, если не нужен)
tar -czf "$OUT_BKP" -C "$DATA" outputs || true

# 4) Очистка старых локальных копий (7 дней)
find "$BKP" -type f -name "db_*.sqlite" -mtime +7 -delete
find "$BKP" -type f -name "uploads_*.tar.gz" -mtime +7 -delete
find "$BKP" -type f -name "outputs_*.tar.gz" -mtime +7 -delete

echo "[backup] done"
```

Сделайте исполняемым:

```bash
chmod +x /opt/visiomuson/bin/backup-all.sh
```

## 4. Планировщик (cron)

Запуск каждый день в 03:30:

```bash
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/visiomuson/bin/backup-all.sh >> /opt/visiomuson/data/backups/backup.log 2>&1") | crontab -
```

Проверка:

```bash
crontab -l
tail -n 100 /opt/visiomuson/data/backups/backup.log
ls -lah /opt/visiomuson/data/backups
```

## 5. Куда выгружать бэкапы

Локальные бэкапы полезны, но не спасут при потере диска сервера.

Рекомендуется:

1. Выгружать в S3-совместимое хранилище.
2. Либо копировать на второй VPS.

Пример выгрузки через `rclone` (после настройки remote):

```bash
rclone copy /opt/visiomuson/data/backups remote:visiomuson-backups --progress
```

## 6. Восстановление после аварии (Disaster Recovery)

Предположим, есть:

1. `db_YYYY-mm-dd_HH-MM-SS.sqlite`
2. `uploads_YYYY-mm-dd_HH-MM-SS.tar.gz`
3. (опционально) `outputs_...tar.gz`

Шаги:

1. Остановите сервисы:

```bash
sudo systemctl stop visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

2. Подготовьте каталоги:

```bash
mkdir -p /opt/visiomuson/data/{uploads,outputs}
```

3. Восстановите БД:

```bash
cp /path/to/db_YYYY-mm-dd_HH-MM-SS.sqlite /opt/visiomuson/data/db.sqlite
```

4. Восстановите uploads:

```bash
tar -xzf /path/to/uploads_YYYY-mm-dd_HH-MM-SS.tar.gz -C /opt/visiomuson/data
```

5. (Опционально) восстановите outputs:

```bash
tar -xzf /path/to/outputs_YYYY-mm-dd_HH-MM-SS.tar.gz -C /opt/visiomuson/data || true
```

6. Запустите сервисы:

```bash
sudo systemctl start visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

7. Проверьте здоровье:

```bash
curl -fsS https://YOUR_DOMAIN/api/health
curl -fsS https://YOUR_DOMAIN/api/readiness
```

## 7. Переезд на новый сервер (минимальный простой)

## 7.1 Общая идея

1. Новый сервер поднимается заранее и полностью готовится.
2. В момент переключения делается короткое окно "freeze writes" на старом.
3. Копируются финальные данные.
4. Новый сервер запускается и проходит проверки.
5. DNS переключается на новый IP.

## 7.2 Подготовка нового сервера заранее

На новом сервере заранее сделать:

1. Выполнить runbook деплоя (`docs/ISHOSTING_DEPLOY_RUNBOOK.ru.md`).
2. Склонировать код, поставить зависимости, собрать проект.
3. Подготовить тот же `.env` (или эквивалент).
4. Настроить nginx/systemd, но не переключать трафик.

## 7.3 Финальная миграция (cutover)

На старом сервере:

1. Остановить web + worker:

```bash
sudo systemctl stop visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

2. Сделать финальный консистентный snapshot:

```bash
sqlite3 /opt/visiomuson/data/db.sqlite ".backup '/opt/visiomuson/data/db_migrate.sqlite'"
tar -czf /opt/visiomuson/data/uploads_migrate.tar.gz -C /opt/visiomuson/data uploads
tar -czf /opt/visiomuson/data/outputs_migrate.tar.gz -C /opt/visiomuson/data outputs || true
```

3. Передать файлы на новый сервер:

```bash
scp /opt/visiomuson/data/db_migrate.sqlite <USER>@<NEW_HOST>:/opt/visiomuson/data/db.sqlite
scp /opt/visiomuson/data/uploads_migrate.tar.gz <USER>@<NEW_HOST>:/opt/visiomuson/data/
scp /opt/visiomuson/data/outputs_migrate.tar.gz <USER>@<NEW_HOST>:/opt/visiomuson/data/ || true
```

На новом сервере:

4. Распаковать данные:

```bash
tar -xzf /opt/visiomuson/data/uploads_migrate.tar.gz -C /opt/visiomuson/data
tar -xzf /opt/visiomuson/data/outputs_migrate.tar.gz -C /opt/visiomuson/data || true
```

5. Проверить права:

```bash
chown -R <DEPLOY_USER>:<DEPLOY_USER> /opt/visiomuson/data
```

6. Запустить сервисы:

```bash
sudo systemctl start visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

7. Проверить готовность:

```bash
curl -fsS https://NEW_DOMAIN_OR_IP/api/health
curl -fsS https://NEW_DOMAIN_OR_IP/api/readiness
```

8. Переключить DNS на новый IP.

9. Старый сервер оставить выключенным для записи, но доступным 24-48 часов как rollback-вариант.

## 8. Быстрый rollback при неудачном переезде

Если на новом сервере проблемы:

1. Верните DNS на старый IP.
2. На старом сервере запустите сервисы:

```bash
sudo systemctl start visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

3. Проверьте:

```bash
curl -fsS https://OLD_DOMAIN/api/readiness
```

## 9. Контрольный чеклист

Перед миграцией:

1. Проверен последний успешный backup.
2. На новом сервере проходят `health`/`readiness`.
3. Совпадают критичные env-переменные (`DB_PATH`, `UPLOADS_DIR`, `OUTPUTS_DIR`, JWT secrets).

После миграции:

1. Логин работает.
2. Рендер ставится в очередь и завершается.
3. Скачивание готового рендера работает.
4. Ошибок в `journalctl` нет.
