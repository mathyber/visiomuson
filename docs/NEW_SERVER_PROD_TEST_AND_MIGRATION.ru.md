# Visiomuson: новый сервер, prod+test и перенос данных

Обновлено: 2026-05-06

Документ описывает две задачи:

1. Поднять проект на новом сервере так, чтобы на одном VPS жили `prod` и `test`.
2. Перенести `prod` со старого сервера с сохранением SQLite-БД и пользовательских файлов, но без старых серверных рендеров.
3. Обновлять `test` и `prod` напрямую из GitHub-репозитория через deploy-скрипты.

В текущей версии серверного рендера больше нет, поэтому на новом сервере нужен только один backend web-процесс на окружение. Worker, ffmpeg, Playwright/браузер для серверного рендера и `outputs` больше не нужны.

## 0. Почему без Docker

Для этой версии Docker не обязателен и скорее усложнит эксплуатацию:

1. Приложение - один Node backend + статический frontend через Nginx.
2. Данные - SQLite-файл и папка `uploads`, их проще и безопаснее держать на хосте.
3. `prod` и `test` проще развести двумя папками, двумя `.env`, двумя systemd-сервисами и двумя портами.

Docker можно добавить позже, если появится несколько сервисов, отдельная БД, очереди или CI/CD через registry. Для переезда на дешёвый VPS текущая схема проще.

## 1. Схема на новом сервере

Пример ниже использует такие пути и порты:

```text
/opt/visiomuson/prod/app       код prod
/opt/visiomuson/prod/data      БД и uploads prod
/opt/visiomuson/test/app       код test
/opt/visiomuson/test/data      БД и uploads test
/opt/visiomuson/bin            deploy/backup скрипты

prod backend: 127.0.0.1:43119
test backend: 127.0.0.1:43129
```

Домены в примерах:

```text
PROD_DOMAIN=visiomuson.com
TEST_DOMAIN=test.visiomuson.com
```

Замени их на свои реальные домены.

## 2. Подготовка DNS

До настройки сервера создай DNS `A`-записи:

```text
visiomuson.com       -> NEW_SERVER_IP
www.visiomuson.com   -> NEW_SERVER_IP
test.visiomuson.com  -> NEW_SERVER_IP
```

Для переезда prod лучше заранее снизить TTL у домена до `300` секунд. Сделай это за несколько часов до финального переключения.

## 3. Первичная подготовка нового VPS

Зайди на новый сервер под sudo-пользователем.

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg nginx certbot python3-certbot-nginx sqlite3 rsync ufw build-essential
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

Фаервол:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
sudo ufw status
```

Если пользователя `deploy` ещё нет:

```bash
sudo adduser deploy
sudo usermod -aG sudo deploy
```

Дальше удобнее работать под `deploy`:

```bash
su - deploy
```

## 4. Создание структуры папок

```bash
sudo mkdir -p /opt/visiomuson/{prod,test}/{app,data/uploads,data/backups}
sudo mkdir -p /opt/visiomuson/bin
sudo chown -R deploy:deploy /opt/visiomuson
```

Проверь:

```bash
ls -lah /opt/visiomuson
ls -lah /opt/visiomuson/prod
ls -lah /opt/visiomuson/test
```

## 5. Клонирование кода

Важно про доступ к GitHub: пароль аккаунта GitHub для `git clone` по HTTPS не работает. Используй один из вариантов:

1. SSH-ключ (рекомендуется для сервера).
2. HTTPS + Personal Access Token (PAT).

### 5.1. Вариант A: SSH (рекомендуется)

Под пользователем `deploy`:

```bash
ssh-keygen -t ed25519 -C "deploy@visiomuson"
cat ~/.ssh/id_ed25519.pub
```

Добавь ключ в GitHub:

1. `Repository -> Settings -> Deploy keys -> Add deploy key`.
2. Вставь публичный ключ.
3. Для деплоя достаточно read-only; write доступ включай только если реально нужен.

Проверка:

```bash
ssh -T git@github.com
```

Клонирование:

```bash
cd /opt/visiomuson/prod/app
git clone git@github.com:mathyber/visiomuson.git .

cd /opt/visiomuson/test/app
git clone git@github.com:mathyber/visiomuson.git .
```

### 5.2. Вариант B: HTTPS + PAT

Если SSH не используешь, создай PAT в GitHub с правом чтения репозитория и клонируй так:

```bash
cd /opt/visiomuson/prod/app
git clone https://<GITHUB_USERNAME>:<PAT>@github.com/mathyber/visiomuson.git .

cd /opt/visiomuson/test/app
git clone https://<GITHUB_USERNAME>:<PAT>@github.com/mathyber/visiomuson.git .
```

После клонирования убери токен из shell history и не храни PAT в скриптах/файлах.

### 5.3. Общий шаблон

Вариант с двумя отдельными checkout-ами:

```bash
cd /opt/visiomuson/prod/app
git clone YOUR_REPO_SSH_OR_HTTPS_URL .

cd /opt/visiomuson/test/app
git clone YOUR_REPO_SSH_OR_HTTPS_URL .
```

Важно: в конце команды должен быть `.` (точка), чтобы код клонировался прямо в `/opt/visiomuson/*/app`, а не во вложенную папку `visiomuson`.

Если для теста есть отдельная ветка:

```bash
cd /opt/visiomuson/test/app
git checkout YOUR_TEST_BRANCH
```

Если тест пока должен быть тем же кодом, что prod, оставь ту же ветку.

Важно: оба окружения (`prod` и `test`) должны быть привязаны к вашему GitHub-репозиторию (`origin`), чтобы дальнейший деплой выполнялся только через `git fetch/git pull` из GitHub.

## 6. `.env` для prod

Создай файл:

```bash
nano /opt/visiomuson/prod/app/backend/.env
```

Содержимое:

```env
NODE_ENV=production
PORT=43119

JWT_ACCESS_SECRET=CHANGE_ME_LONG_RANDOM_PROD_ACCESS
JWT_REFRESH_SECRET=CHANGE_ME_LONG_RANDOM_PROD_REFRESH

UPLOADS_DIR=/opt/visiomuson/prod/data/uploads
DB_PATH=/opt/visiomuson/prod/data/db.sqlite
FRONTEND_URL=https://visiomuson.com

MAX_PROJECTS_PER_USER=5000
MAX_STORAGE_BYTES_PER_USER=21474836480
ADMIN_BACKUP_DIR=/opt/visiomuson/prod/data/backups

SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
SMTP_REPLY_TO=
SMTP_REQUIRE_TLS=false
SMTP_TLS_REJECT_UNAUTHORIZED=true
SMTP_CONNECTION_TIMEOUT_MS=10000
SMTP_GREETING_TIMEOUT_MS=10000
SMTP_SOCKET_TIMEOUT_MS=20000

ALERTS_ENABLED=true
ALERTS_POLL_MS=60000
ALERTS_COOLDOWN_MS=900000
```

Секреты сгенерируй так:

```bash
openssl rand -hex 48
openssl rand -hex 48
```

В `.env` больше не добавлять:

```text
OUTPUTS_DIR
FFMPEG_PATH
RENDER_WORKER_CONCURRENCY
MAX_RENDER_*
MAX_QUEUED_RENDER_JOBS_PER_USER
MAX_PROCESSING_RENDER_JOBS_PER_USER
```

## 7. `.env` для test

Создай файл:

```bash
nano /opt/visiomuson/test/app/backend/.env
```

Содержимое:

```env
NODE_ENV=production
PORT=43129

JWT_ACCESS_SECRET=CHANGE_ME_LONG_RANDOM_TEST_ACCESS
JWT_REFRESH_SECRET=CHANGE_ME_LONG_RANDOM_TEST_REFRESH

UPLOADS_DIR=/opt/visiomuson/test/data/uploads
DB_PATH=/opt/visiomuson/test/data/db.sqlite
FRONTEND_URL=https://test.visiomuson.com

MAX_PROJECTS_PER_USER=5000
MAX_STORAGE_BYTES_PER_USER=21474836480
ADMIN_BACKUP_DIR=/opt/visiomuson/test/data/backups

SMTP_HOST=
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=
SMTP_PASS=
SMTP_FROM=
SMTP_REPLY_TO=
SMTP_REQUIRE_TLS=false
SMTP_TLS_REJECT_UNAUTHORIZED=true
SMTP_CONNECTION_TIMEOUT_MS=10000
SMTP_GREETING_TIMEOUT_MS=10000
SMTP_SOCKET_TIMEOUT_MS=20000

ALERTS_ENABLED=false
ALERTS_POLL_MS=60000
ALERTS_COOLDOWN_MS=900000
```

Для теста лучше использовать отдельные JWT-секреты и отдельную БД. Не направляй test на prod DB.

## 8. Установка зависимостей и сборка prod

```bash
cd /opt/visiomuson/prod/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

Проверь, что backend собрался:

```bash
ls -lah /opt/visiomuson/prod/app/backend/dist/backend/src/index.js
```

## 9. Установка зависимостей и сборка test

```bash
cd /opt/visiomuson/test/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

Проверь:

```bash
ls -lah /opt/visiomuson/test/app/backend/dist/backend/src/index.js
```

## 10. Systemd для prod

Создай сервис:

```bash
sudo nano /etc/systemd/system/visiomuson-prod.service
```

Содержимое:

```ini
[Unit]
Description=Visiomuson Production Backend
After=network.target

[Service]
Type=simple
User=deploy
WorkingDirectory=/opt/visiomuson/prod/app/backend
EnvironmentFile=/opt/visiomuson/prod/app/backend/.env
ExecStart=/usr/bin/node /opt/visiomuson/prod/app/backend/dist/backend/src/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

## 11. Systemd для test

Создай сервис:

```bash
sudo nano /etc/systemd/system/visiomuson-test.service
```

Содержимое:

```ini
[Unit]
Description=Visiomuson Test Backend
After=network.target

[Service]
Type=simple
User=deploy
WorkingDirectory=/opt/visiomuson/test/app/backend
EnvironmentFile=/opt/visiomuson/test/app/backend/.env
ExecStart=/usr/bin/node /opt/visiomuson/test/app/backend/dist/backend/src/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

Применить:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-prod.service
sudo systemctl enable --now visiomuson-test.service
sudo systemctl status visiomuson-prod.service --no-pager -l
sudo systemctl status visiomuson-test.service --no-pager -l
```

Проверить локально:

```bash
curl -fsS http://127.0.0.1:43119/api/health
curl -fsS http://127.0.0.1:43129/api/health
```

## 12. Nginx для prod и test

Создай конфиг:

```bash
sudo nano /etc/nginx/sites-available/visiomuson.conf
```

Содержимое:

```nginx
server {
    listen 80;
    server_name visiomuson.com www.visiomuson.com;

    root /opt/visiomuson/prod/app/frontend/dist;
    index index.html;

    client_max_body_size 600m;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;

    location /api/ {
        proxy_pass http://127.0.0.1:43119;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}

server {
    listen 80;
    server_name test.visiomuson.com;

    root /opt/visiomuson/test/app/frontend/dist;
    index index.html;

    client_max_body_size 600m;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;

    location /api/ {
        proxy_pass http://127.0.0.1:43129;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }

    location / {
        try_files $uri $uri/ /index.html;
    }
}
```

Активируй:

```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

Выпусти SSL-сертификаты:

```bash
sudo certbot --nginx -d visiomuson.com -d www.visiomuson.com --redirect -m YOUR_EMAIL --agree-tos -n
sudo certbot --nginx -d test.visiomuson.com --redirect -m YOUR_EMAIL --agree-tos -n
```

Проверь:

```bash
curl -fsS https://visiomuson.com/api/health
curl -fsS https://test.visiomuson.com/api/health
curl -fsS https://visiomuson.com/api/readiness
curl -fsS https://test.visiomuson.com/api/readiness
```

## 13. Deploy-скрипт для prod

```bash
nano /opt/visiomuson/bin/deploy-prod.sh
```

Содержимое:

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/visiomuson/prod/app"
SERVICE="visiomuson-prod.service"
BRANCH="main"

cd "$APP_DIR"
git fetch origin
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"

npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev

npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate

sudo systemctl restart "$SERVICE"
sleep 2
curl -fsS http://127.0.0.1:43119/api/readiness >/dev/null
echo "Prod deploy OK"
```

Если `prod` должен деплоиться не из `main`, замени `BRANCH` на нужную ветку.

```bash
chmod +x /opt/visiomuson/bin/deploy-prod.sh
```

## 14. Deploy-скрипт для test

```bash
nano /opt/visiomuson/bin/deploy-test.sh
```

Содержимое:

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/visiomuson/test/app"
SERVICE="visiomuson-test.service"
BRANCH="YOUR_TEST_BRANCH"

cd "$APP_DIR"
git fetch origin
git checkout "$BRANCH"
git pull --ff-only origin "$BRANCH"

npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev

npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate

sudo systemctl restart "$SERVICE"
sleep 2
curl -fsS http://127.0.0.1:43129/api/readiness >/dev/null
echo "Test deploy OK"
```

Если тест должен идти с `main`, замени `YOUR_TEST_BRANCH` на `main`.

```bash
chmod +x /opt/visiomuson/bin/deploy-test.sh
```

Чтобы deploy-скрипты не спрашивали пароль на restart:

```bash
echo "deploy ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-prod.service, /bin/systemctl restart visiomuson-test.service" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

## 15. Бэкап prod на новом сервере

Минимальный регулярный бэкап SQLite:

```bash
nano /opt/visiomuson/bin/backup-prod-db.sh
```

Содержимое:

```bash
#!/usr/bin/env bash
set -euo pipefail

BKP="/opt/visiomuson/prod/data/backups"
DB="/opt/visiomuson/prod/data/db.sqlite"
TS="$(date +%F_%H-%M-%S)"

mkdir -p "$BKP"
sqlite3 "$DB" ".backup '$BKP/db_${TS}.sqlite'"
ls -1t "$BKP"/db_*.sqlite 2>/dev/null | tail -n +8 | xargs -r rm -f
```

```bash
chmod +x /opt/visiomuson/bin/backup-prod-db.sh
```

Cron раз в день:

```bash
(crontab -l 2>/dev/null | grep -v 'backup-prod-db.sh'; echo "20 4 * * * /opt/visiomuson/bin/backup-prod-db.sh >> /opt/visiomuson/prod/data/backups/backup.log 2>&1") | crontab -
```

Uploads тоже надо периодически копировать наружу: на другой сервер, S3 или хотя бы архивом вручную перед релизами.

## 16. Перенос prod со старого сервера

Цель: перенести только БД и пользовательские файлы `uploads`. Старые серверные рендеры `outputs` не переносим.

Если в старой SQLite-БД останутся таблицы старого серверного рендера, это нормально: новая версия приложения их не использует. Отдельно чистить SQLite перед переездом не нужно.

### 16.0. Рекомендуемый путь: восстановление из админ-бэкапа (вкладка «Бэкапы»)

Если у вас уже есть бэкап, созданный админом через UI (вкладка «Бэкапы»), используй его как основной источник для миграции `prod`.

На старом `prod`:

1. В админке открой вкладку «Бэкапы» и создай свежий бэкап перед переключением.
2. Скачай архив бэкапа локально или сразу на новый сервер.
3. Убедись, что это самый свежий файл по времени создания.

На новом сервере:

```bash
sudo systemctl stop visiomuson-prod.service
mkdir -p /opt/visiomuson/prod/data/uploads
```

Распакуй архив и скопируй данные в рабочие пути `prod`:

```bash
# пример: подставь реальные имена файлов/папок из распакованного бэкапа
cp /path/from-backup/db.sqlite /opt/visiomuson/prod/data/db.sqlite
rsync -av --delete /path/from-backup/uploads/ /opt/visiomuson/prod/data/uploads/
sudo chown -R deploy:deploy /opt/visiomuson/prod/data
```

После восстановления:

```bash
cd /opt/visiomuson/prod/app
npm --prefix backend run migrate
sudo systemctl start visiomuson-prod.service
curl -fsS http://127.0.0.1:43119/api/readiness
```

Ниже (16.1-16.9) оставлен альтернативный путь прямого переноса через `rsync` со старого сервера, если админ-бэкапа нет или он неполный.

### 16.1. На старом сервере найди реальные пути

На старом сервере:

```bash
ps aux | grep -E "node|tsx|npm|pm2" | grep -v grep
systemctl list-units --type=service | grep -Ei "visio|music|node|backend|render"
```

Посмотри только пути данных из `.env`, не выводя JWT/SMTP-секреты:

```bash
grep -E '^(DB_PATH|UPLOADS_DIR|OUTPUTS_DIR)=' /opt/visiomuson/app/backend/.env
```

Типичные старые варианты:

```text
DB_PATH=./data/db.sqlite
UPLOADS_DIR=./data/uploads
OUTPUTS_DIR=./data/outputs
```

Если backend запускался из `/opt/visiomuson/app/backend`, то реальные пути:

```text
/opt/visiomuson/app/backend/data/db.sqlite
/opt/visiomuson/app/backend/data/uploads
/opt/visiomuson/app/backend/data/outputs
```

Если на старом сервере уже была вынесенная data-папка, пути могут быть:

```text
/opt/visiomuson/data/db.sqlite
/opt/visiomuson/data/uploads
/opt/visiomuson/data/outputs
```

Проверь фактически:

```bash
ls -lah /opt/visiomuson/app/backend/data/db.sqlite 2>/dev/null || true
ls -lah /opt/visiomuson/app/backend/data/uploads 2>/dev/null || true
ls -lah /opt/visiomuson/data/db.sqlite 2>/dev/null || true
ls -lah /opt/visiomuson/data/uploads 2>/dev/null || true
```

Дальше в командах ниже выставь переменные под свой реальный старый путь. Для текущего старого сервера, судя по запуску из `/opt/visiomuson/app/backend/dist/...`, скорее всего подойдёт первый вариант:

```bash
OLD_DB="/opt/visiomuson/app/backend/data/db.sqlite"
OLD_UPLOADS="/opt/visiomuson/app/backend/data/uploads"
OLD_OUTPUTS="/opt/visiomuson/app/backend/data/outputs"
```

Проверка:

```bash
ls -lah "$OLD_DB"
du -sh "$OLD_UPLOADS"
du -sh "$OLD_OUTPUTS" 2>/dev/null || true
```

### 16.2. Подготовь новый prod к приёму данных

На новом сервере:

```bash
sudo systemctl stop visiomuson-prod.service
mkdir -p /opt/visiomuson/prod/data/uploads
sudo chown -R deploy:deploy /opt/visiomuson/prod/data
```

Если новый prod уже успел создать пустую БД, сохрани её на всякий случай:

```bash
cp /opt/visiomuson/prod/data/db.sqlite /opt/visiomuson/prod/data/db.sqlite.before-migration.$(date +%F_%H-%M-%S) 2>/dev/null || true
```

### 16.3. Останови старый prod, чтобы не было записи в SQLite

На старом сервере:

```bash
sudo systemctl stop visiomuson-web@deploy.service 2>/dev/null || sudo systemctl stop visiomuson-web@deploy
sudo systemctl stop visiomuson-worker@deploy.service 2>/dev/null || sudo systemctl stop visiomuson-worker@deploy || true
```

Проверь, что Node-процессы старого приложения остановились:

```bash
ps aux | grep -E "node|tsx|npm|pm2" | grep -v grep || true
```

### 16.4. Сделай консистентный snapshot БД на старом сервере

На старом сервере:

```bash
mkdir -p ~/visiomuson-migration
sqlite3 "$OLD_DB" ".backup '$HOME/visiomuson-migration/db.sqlite'"
ls -lh ~/visiomuson-migration/db.sqlite
```

Uploads копировать архивом не обязательно, удобнее через `rsync`. Но можно сделать контрольный размер:

```bash
du -sh "$OLD_UPLOADS"
```

### 16.5. Передай БД и uploads на новый сервер

На старом сервере, замени `NEW_SERVER_IP`:

```bash
rsync -avz --progress \
  ~/visiomuson-migration/db.sqlite \
  deploy@NEW_SERVER_IP:/opt/visiomuson/prod/data/db.sqlite
```

Передача uploads:

```bash
rsync -avz --delete --progress \
  "$OLD_UPLOADS"/ \
  deploy@NEW_SERVER_IP:/opt/visiomuson/prod/data/uploads/
```

Важно: `outputs` не копируем. Не запускай `rsync` на всю папку `data`, если не указал `--exclude='outputs'`.

Если всё же хочешь копировать всю `data` одним проходом, используй только так:

```bash
rsync -avz --progress \
  --exclude='outputs' \
  --exclude='backups' \
  "$(dirname "$OLD_DB")"/ \
  deploy@NEW_SERVER_IP:/opt/visiomuson/prod/data/
```

Но предпочтительнее копировать `db.sqlite` и `uploads` отдельно, как выше.

### 16.6. На новом сервере проверь данные

На новом сервере:

```bash
ls -lah /opt/visiomuson/prod/data/db.sqlite
du -sh /opt/visiomuson/prod/data/uploads
ls -lah /opt/visiomuson/prod/data/outputs 2>/dev/null || true
sudo chown -R deploy:deploy /opt/visiomuson/prod/data
```

Если случайно появилась папка `outputs` после копирования, её можно удалить, потому что старые серверные рендеры больше не нужны:

```bash
rm -rf /opt/visiomuson/prod/data/outputs
```

Перед `rm -rf` обязательно проверь путь:

```bash
pwd
ls -lah /opt/visiomuson/prod/data
```

### 16.7. Прогони миграции на новом prod

На новом сервере:

```bash
cd /opt/visiomuson/prod/app
npm --prefix backend run migrate
```

### 16.8. Запусти новый prod и проверь

На новом сервере:

```bash
sudo systemctl start visiomuson-prod.service
sudo systemctl status visiomuson-prod.service --no-pager -l
curl -fsS http://127.0.0.1:43119/api/health
curl -fsS http://127.0.0.1:43119/api/readiness
```

Если DNS уже направлен на новый сервер:

```bash
curl -fsS https://visiomuson.com/api/health
curl -fsS https://visiomuson.com/api/readiness
```

Проверь в браузере:

1. Логин.
2. Список проектов.
3. Открытие проекта.
4. Наличие загруженных аудио/изображений в проектах.
5. Экспорт в браузере.

### 16.9. Переключи DNS

Если всё работает по IP/локальным проверкам, переключи DNS `A`-записи prod-домена на новый IP.

После переключения:

```bash
dig +short visiomuson.com
curl -fsS https://visiomuson.com/api/readiness
```

Старый сервер не запускай обратно, пока DNS полностью не разойдётся, иначе часть пользователей может писать в старую БД.

## 17. Rollback при неудачном переезде

Если новый сервер не работает:

1. Верни DNS на старый IP.
2. На старом сервере запусти старые сервисы:

```bash
sudo systemctl start visiomuson-web@deploy.service 2>/dev/null || sudo systemctl start visiomuson-web@deploy
sudo systemctl start visiomuson-worker@deploy.service 2>/dev/null || sudo systemctl start visiomuson-worker@deploy || true
```

3. Проверь:

```bash
curl -fsS https://visiomuson.com/api/readiness
```

Если после неудачного переключения пользователи уже успели что-то создать на новом сервере, не смешивай БД вручную. Сначала выбери, какая БД является источником истины.

## 18. Как обновлять test и prod после переезда

Test:

```bash
/opt/visiomuson/bin/deploy-test.sh
```

Prod:

```bash
/opt/visiomuson/bin/deploy-prod.sh
```

Правило: сначала проверяешь изменения на `test.visiomuson.com`, потом деплоишь `prod`.

## 19. Быстрая диагностика

Статусы:

```bash
sudo systemctl status visiomuson-prod.service --no-pager -l
sudo systemctl status visiomuson-test.service --no-pager -l
```

Логи:

```bash
sudo journalctl -u visiomuson-prod.service -n 200 --no-pager
sudo journalctl -u visiomuson-test.service -n 200 --no-pager
```

Live-логи:

```bash
sudo journalctl -u visiomuson-prod.service -f
sudo journalctl -u visiomuson-test.service -f
```

Nginx:

```bash
sudo nginx -t
sudo systemctl status nginx --no-pager -l
sudo tail -n 100 /var/log/nginx/error.log
```

Порты:

```bash
ss -ltnp | grep -E '43119|43129|:80|:443'
```

SQLite:

```bash
sqlite3 /opt/visiomuson/prod/data/db.sqlite ".tables"
sqlite3 /opt/visiomuson/prod/data/db.sqlite "pragma integrity_check;"
```

Размеры данных:

```bash
du -sh /opt/visiomuson/prod/data
du -sh /opt/visiomuson/prod/data/uploads
du -sh /opt/visiomuson/test/data
```

## 20. Контрольный чеклист

Перед переключением prod:

1. `prod` и `test` сервисы на новом сервере запускаются.
2. `https://test.visiomuson.com/api/readiness` возвращает `ok: true`.
3. На новом `prod` лежит перенесённый `db.sqlite`.
4. На новом `prod` перенесён `uploads`.
5. Для миграции использован свежий админ-бэкап из вкладки «Бэкапы» (или документирован fallback через прямой `rsync`).
6. `outputs` не перенесён.
7. Старый backend остановлен перед финальным snapshot.
8. Новый backend проходит `/api/health` и `/api/readiness`.
9. В браузере проверены логин, проекты и открытие проекта.
10. DNS TTL снижен заранее.
11. Старый сервер оставлен выключенным для записи, но доступным для rollback 24-48 часов.
