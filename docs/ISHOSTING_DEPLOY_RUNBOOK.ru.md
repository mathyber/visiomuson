# Visiomuson на is*hosting: Production Runbook (шаг за шагом)

Обновлено: 2026-04-08

Это руководство рассчитано на настройку один раз, после чего у вас будет удобный push-to-deploy процесс.

## 0. Что вы получите

После выполнения этого runbook:

1. Проект работает на одном домене с HTTPS.
2. `backend web` и `backend worker` запущены как systemd-сервисы.
3. Деплой выполняется одной командой на сервере (`/opt/visiomuson/bin/deploy.sh`).
4. Опционально: автодеплой из GitHub при пуше в `main`.

## 1. Рекомендуемый VPS для этого проекта

С учетом текущей архитектуры (CPU-heavy FFmpeg + canvas):

1. Минимально стабильный старт: `4 CPU / 8 GB RAM / 100+ GB SSD`.
2. Комфортно: `6 CPU / 16 GB RAM / 120+ GB SSD`.

## 2. Что нужно заранее

1. Ubuntu 22.04/24.04 VPS на is*hosting.
2. Домен, направленный на IP сервера (`A` запись).
3. SSH-доступ пользователем с правами sudo.
4. Доступ к GitHub-репозиторию с сервера.

## 3. Первичная подготовка сервера

Выполнить под sudo-пользователем:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg nginx certbot python3-certbot-nginx ffmpeg sqlite3 ufw build-essential
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
ffmpeg -version | head -n 1
```

Фаервол:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
sudo ufw status
```

## 4. Структура директорий проекта

```bash
sudo mkdir -p /opt/visiomuson/{app,bin,data/{uploads,outputs,backups}}
sudo chown -R "$USER":"$USER" /opt/visiomuson
cd /opt/visiomuson/app
git clone <YOUR_REPO_SSH_OR_HTTPS_URL> .
```

## 5. Файл окружения

Создайте `/opt/visiomuson/app/backend/.env`:

```bash
cat > /opt/visiomuson/app/backend/.env << 'EOF'
NODE_ENV=production
PORT=43119

JWT_ACCESS_SECRET=CHANGE_ME_LONG_RANDOM_1
JWT_REFRESH_SECRET=CHANGE_ME_LONG_RANDOM_2

UPLOADS_DIR=/opt/visiomuson/data/uploads
OUTPUTS_DIR=/opt/visiomuson/data/outputs
DB_PATH=/opt/visiomuson/data/db.sqlite
FFMPEG_PATH=ffmpeg

FRONTEND_URL=https://YOUR_DOMAIN

MAX_PROJECTS_PER_USER=100
MAX_QUEUED_RENDER_JOBS_PER_USER=20
MAX_PROCESSING_RENDER_JOBS_PER_USER=2
RENDER_WORKER_CONCURRENCY=1

MAX_RENDER_RETRIES=2
MAX_RENDER_WIDTH=1920
MAX_RENDER_HEIGHT=1080
MAX_RENDER_FPS=60
MAX_RENDER_VIDEO_BITRATE=12000000
EOF
```

Сгенерируйте хорошие секреты:

```bash
openssl rand -hex 48
```

## 6. Первая сборка и миграции

```bash
cd /opt/visiomuson/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci
npm run build:all
npm --prefix backend run migrate
```

## 7. Systemd-сервисы

`/etc/systemd/system/visiomuson-web@.service`:

```ini
[Unit]
Description=Visiomuson Backend Web
After=network.target

[Service]
Type=simple
User=%i
WorkingDirectory=/opt/visiomuson/app
EnvironmentFile=/opt/visiomuson/app/backend/.env
ExecStart=/usr/bin/node /opt/visiomuson/app/dist/backend/src/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/visiomuson-worker@.service`:

```ini
[Unit]
Description=Visiomuson Render Worker
After=network.target

[Service]
Type=simple
User=%i
WorkingDirectory=/opt/visiomuson/app
EnvironmentFile=/opt/visiomuson/app/backend/.env
ExecStart=/usr/bin/node /opt/visiomuson/app/dist/backend/src/render/workerService.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

Включение сервисов (замените `<DEPLOY_USER>` на вашего Linux-пользователя):

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-web@<DEPLOY_USER>
sudo systemctl enable --now visiomuson-worker@<DEPLOY_USER>
sudo systemctl status visiomuson-web@<DEPLOY_USER> --no-pager
sudo systemctl status visiomuson-worker@<DEPLOY_USER> --no-pager
```

## 8. Nginx reverse proxy

Создайте `/etc/nginx/sites-available/visiomuson.conf`:

```nginx
server {
    listen 80;
    server_name YOUR_DOMAIN www.YOUR_DOMAIN;

    client_max_body_size 600m;
    proxy_read_timeout 600s;
    proxy_send_timeout 600s;

    location / {
        proxy_pass http://127.0.0.1:43119;
        proxy_http_version 1.1;
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
    }
}
```

Активируйте сайт:

```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl reload nginx
```

Выпустите SSL сертификат:

```bash
sudo certbot --nginx -d YOUR_DOMAIN -d www.YOUR_DOMAIN --redirect -m YOUR_EMAIL --agree-tos -n
```

## 9. Деплой одной командой

Создайте `/opt/visiomuson/bin/deploy.sh`:

```bash
cat > /opt/visiomuson/bin/deploy.sh << 'EOF'
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/visiomuson/app"
SERVICE_WEB="visiomuson-web@__DEPLOY_USER__"
SERVICE_WORKER="visiomuson-worker@__DEPLOY_USER__"

cd "$APP_DIR"
git pull --ff-only

npm ci
npm --prefix frontend ci
npm --prefix backend ci

npm run build:all
npm --prefix backend run migrate

sudo systemctl restart "$SERVICE_WEB" "$SERVICE_WORKER"
sudo systemctl --no-pager --full status "$SERVICE_WEB"
sudo systemctl --no-pager --full status "$SERVICE_WORKER"
EOF

sed -i "s/__DEPLOY_USER__/$USER/g" /opt/visiomuson/bin/deploy.sh
chmod +x /opt/visiomuson/bin/deploy.sh
```

Разрешение на `systemctl` без пароля для скрипта:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-web@*, /bin/systemctl restart visiomuson-worker@*, /bin/systemctl status visiomuson-web@*, /bin/systemctl status visiomuson-worker@*" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

Команда ручного деплоя:

```bash
/opt/visiomuson/bin/deploy.sh
```

## 10. Опционально: автодеплой из GitHub Actions

Добавьте секреты в GitHub репозиторий:

1. `DEPLOY_HOST` (IP/hostname сервера)
2. `DEPLOY_USER` (linux user)
3. `DEPLOY_SSH_KEY` (содержимое приватного ключа)
4. `DEPLOY_PORT` (обычно `22`)

Создайте workflow `.github/workflows/deploy-ishosting.yml`:

```yaml
name: Deploy to ishosting

on:
  push:
    branches: [ "main" ]

jobs:
  deploy:
    runs-on: ubuntu-latest
    steps:
      - name: Deploy over SSH
        uses: appleboy/ssh-action@v1.0.3
        with:
          host: ${{ secrets.DEPLOY_HOST }}
          username: ${{ secrets.DEPLOY_USER }}
          key: ${{ secrets.DEPLOY_SSH_KEY }}
          port: ${{ secrets.DEPLOY_PORT }}
          script: /opt/visiomuson/bin/deploy.sh
```

Теперь любой push в `main` будет запускать деплой автоматически.

## 11. Важные проектные нюансы

1. В текущем коде нет production SMTP транспорта.
2. В production будут падать endpoints отправки писем для reset/verify, пока SMTP не реализован.
3. Основной функционал (логин/рендер/проекты) работает и без SMTP.

## 12. Проверки после деплоя

```bash
curl -fsS https://YOUR_DOMAIN/api/health
curl -fsS https://YOUR_DOMAIN/api/readiness
sudo journalctl -u visiomuson-web@$(whoami) -n 100 --no-pager
sudo journalctl -u visiomuson-worker@$(whoami) -n 100 --no-pager
```

Ожидаемо:

1. `/api/health` -> `{"ok":true}`
2. `/api/readiness` -> `{"ok":true,...}`

## 13. Бэкапы (SQLite + файлы)

Ежедневный бэкап БД:

```bash
cat > /opt/visiomuson/bin/backup-db.sh << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
ts=$(date +%F_%H-%M-%S)
mkdir -p /opt/visiomuson/data/backups
sqlite3 /opt/visiomuson/data/db.sqlite ".backup '/opt/visiomuson/data/backups/db_${ts}.sqlite'"
find /opt/visiomuson/data/backups -type f -name "db_*.sqlite" -mtime +7 -delete
EOF
chmod +x /opt/visiomuson/bin/backup-db.sh
```

Cron:

```bash
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/visiomuson/bin/backup-db.sh >> /opt/visiomuson/data/backups/backup.log 2>&1") | crontab -
```

## 14. Правило масштабирования для этого приложения

1. На `4 CPU / 8 GB`: держите `RENDER_WORKER_CONCURRENCY=1`.
2. На `6-8 CPU / 16 GB`: ставьте `RENDER_WORKER_CONCURRENCY=2`.
3. Если растет очередь: сначала масштабируйте CPU, потом увеличивайте concurrency.

## 15. Быстрый rollback

```bash
cd /opt/visiomuson/app
git log --oneline -n 5
git checkout <PREVIOUS_COMMIT>
npm ci
npm --prefix frontend ci
npm --prefix backend ci
npm run build:all
sudo systemctl restart visiomuson-web@$(whoami) visiomuson-worker@$(whoami)
```

