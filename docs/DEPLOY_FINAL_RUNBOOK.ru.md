# Visiomuson: Финальный Runbook Деплоя (проверенный в бою)

Обновлено: 2026-04-08  
Сценарий: `is*hosting`, Ubuntu 24, домен `visiomuson.com`, backend + worker через `systemd`.

Этот файл сделан по итогам реального деплоя с ошибками и фиксам.  
Ниже только рабочая схема, без теории.

---

## 1. Текущая рабочая архитектура

1. `backend web` и `backend worker` запускаются как `systemd` сервисы.
2. Запуск идет из `dist` через `node` (не через `tsx` в проде).
3. `Nginx`:
   - отдает фронт (`frontend/dist`) на `/`
   - проксирует API на `127.0.0.1:43119` для `/api/*`
4. TLS: Let's Encrypt (`certbot`).
5. Health:
   - `https://visiomuson.com/api/health`
   - `https://visiomuson.com/api/readiness`

---

## 2. One-time setup (если поднимаешь с нуля)

```bash
sudo apt update
sudo apt install -y curl ca-certificates gnupg git ffmpeg sqlite3 nginx certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

sudo mkdir -p /opt/visiomuson/{app,bin,data/{uploads,outputs,backups}}
sudo chown -R deploy:deploy /opt/visiomuson
```

Клонирование:
```bash
cd /opt/visiomuson/app
git clone git@github.com:mathyber/visiomuson.git .
```

---

## 3. Прод-`.env` (backend)

Файл: `/opt/visiomuson/app/backend/.env`

```env
NODE_ENV=production
PORT=43119

JWT_ACCESS_SECRET=REPLACE_ME_LONG_RANDOM
JWT_REFRESH_SECRET=REPLACE_ME_LONG_RANDOM

UPLOADS_DIR=/opt/visiomuson/data/uploads
OUTPUTS_DIR=/opt/visiomuson/data/outputs
DB_PATH=/opt/visiomuson/data/db.sqlite
FFMPEG_PATH=/usr/bin/ffmpeg

FRONTEND_URL=https://visiomuson.com

MAX_PROJECTS_PER_USER=100
MAX_QUEUED_RENDER_JOBS_PER_USER=20
MAX_PROCESSING_RENDER_JOBS_PER_USER=2
RENDER_WORKER_CONCURRENCY=1

MAX_RENDER_RETRIES=2
MAX_RENDER_WIDTH=1920
MAX_RENDER_HEIGHT=1080
MAX_RENDER_FPS=60
MAX_RENDER_VIDEO_BITRATE=12000000
```

Генерация секретов:
```bash
openssl rand -hex 48
openssl rand -hex 48
```

### Как менять `.env` значения на сервере (пошагово)

Файл:

```text
/opt/visiomuson/app/backend/.env
```

1. Сделать бэкап перед изменением:

```bash
cp /opt/visiomuson/app/backend/.env /opt/visiomuson/app/backend/.env.bak.$(date +%F_%H-%M-%S)
```

2. Открыть редактор и поменять нужные переменные:

```bash
nano /opt/visiomuson/app/backend/.env
```

3. Быстрый просмотр ключевых переменных после правки:

```bash
grep -E '^(NODE_ENV|PORT|FRONTEND_URL|FFMPEG_PATH|RENDER_WORKER_CONCURRENCY|MAX_RENDER_WIDTH|MAX_RENDER_HEIGHT|MAX_RENDER_FPS|MAX_RENDER_VIDEO_BITRATE|JWT_ACCESS_SECRET|JWT_REFRESH_SECRET)=' /opt/visiomuson/app/backend/.env
```

4. Применить изменения:

```bash
sudo systemctl restart visiomuson-web@deploy visiomuson-worker@deploy
```

5. Проверить, что сервис жив после правки:

```bash
curl -sS http://127.0.0.1:43119/api/readiness
curl -sS https://visiomuson.com/api/readiness
```

6. Если после правки что-то сломалось, откатиться:

```bash
cp /opt/visiomuson/app/backend/.env.bak.<TIMESTAMP> /opt/visiomuson/app/backend/.env
sudo systemctl restart visiomuson-web@deploy visiomuson-worker@deploy
```

---

## 4. Критичный фикс сборки (alias `@shared/*`)

Чтобы запуск из `dist` работал стабильно, нужен `tsc-alias`.

```bash
cd /opt/visiomuson/app
npm --prefix backend install -D tsc-alias
sed -i 's/"build": "tsc"/"build": "tsc \&\& tsc-alias"/' backend/package.json
```

Сборка:
```bash
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

Проверка dist:
```bash
ls -lah /opt/visiomuson/app/backend/dist/backend/src/index.js
ls -lah /opt/visiomuson/app/backend/dist/backend/src/render/workerService.js
```

---

## 5. Systemd (финальные юниты)

`/etc/systemd/system/visiomuson-web@.service`

```ini
[Unit]
Description=Visiomuson Backend Web
After=network.target

[Service]
Type=simple
User=%i
WorkingDirectory=/opt/visiomuson/app/backend
EnvironmentFile=/opt/visiomuson/app/backend/.env
ExecStart=/usr/bin/node /opt/visiomuson/app/backend/dist/backend/src/index.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

`/etc/systemd/system/visiomuson-worker@.service`

```ini
[Unit]
Description=Visiomuson Render Worker
After=network.target

[Service]
Type=simple
User=%i
WorkingDirectory=/opt/visiomuson/app/backend
EnvironmentFile=/opt/visiomuson/app/backend/.env
ExecStart=/usr/bin/node /opt/visiomuson/app/backend/dist/backend/src/render/workerService.js
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

Применение:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-web@deploy
sudo systemctl enable --now visiomuson-worker@deploy
sudo systemctl status visiomuson-web@deploy --no-pager -l
sudo systemctl status visiomuson-worker@deploy --no-pager -l
```

---

## 6. Nginx (финальный конфиг)

`/etc/nginx/sites-available/visiomuson.conf`

```nginx
server {
    listen 80;
    server_name visiomuson.com www.visiomuson.com;
    return 301 https://$host$request_uri;
}

server {
    listen 443 ssl http2;
    server_name visiomuson.com www.visiomuson.com;

    ssl_certificate /etc/letsencrypt/live/visiomuson.com/fullchain.pem;
    ssl_certificate_key /etc/letsencrypt/live/visiomuson.com/privkey.pem;

    root /opt/visiomuson/app/frontend/dist;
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
```

Применение:
```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

SSL:
```bash
sudo certbot --nginx -d visiomuson.com -d www.visiomuson.com --redirect -m you@example.com --agree-tos -n
```

---

## 7. Проверки после запуска

```bash
curl -sS http://127.0.0.1:43119/api/health
curl -sS http://127.0.0.1:43119/api/readiness
curl -sS https://visiomuson.com/api/health
curl -sS https://visiomuson.com/api/readiness
```

Ожидается `ok: true`.

---

## 8. Деплой одной командой (финальная версия)

`/opt/visiomuson/bin/deploy.sh`

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/visiomuson/app"
WEB_SERVICE="visiomuson-web@deploy"
WORKER_SERVICE="visiomuson-worker@deploy"

cd "$APP_DIR"
git pull --ff-only

npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev

npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate

sudo systemctl restart "$WEB_SERVICE" "$WORKER_SERVICE"
sleep 2
curl -fsS http://127.0.0.1:43119/api/readiness > /dev/null

echo "Deploy OK"
```

```bash
chmod +x /opt/visiomuson/bin/deploy.sh
```

Чтобы не спрашивало пароль на `systemctl`:
```bash
echo "deploy ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-web@deploy, /bin/systemctl restart visiomuson-worker@deploy" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

---

## 9. Лайт-бэкапы (чтобы не засрать диск)

Текущий режим: раз в неделю, только SQLite, хранить 2 последних.

```bash
cat > /opt/visiomuson/bin/backup-db-lite.sh << 'EOF'
#!/usr/bin/env bash
set -euo pipefail
BKP="/opt/visiomuson/data/backups"
DB="/opt/visiomuson/data/db.sqlite"
TS="$(date +%F_%H-%M-%S)"
mkdir -p "$BKP"
sqlite3 "$DB" ".backup '$BKP/db_${TS}.sqlite'"
ls -1t "$BKP"/db_*.sqlite 2>/dev/null | tail -n +3 | xargs -r rm -f
EOF
chmod +x /opt/visiomuson/bin/backup-db-lite.sh

(crontab -l 2>/dev/null | grep -v 'backup-all.sh' | grep -v 'backup-db-lite.sh'; echo "10 4 * * 0 /opt/visiomuson/bin/backup-db-lite.sh >> /opt/visiomuson/data/backups/backup.log 2>&1") | crontab -
```

---

## 10. Частые проблемы и фиксы (уже пойманы)

1. `MODULE_NOT_FOUND /dist/backend/src/index.js`  
Причина: неверный путь в `ExecStart`.  
Фикс: путь должен быть `/opt/visiomuson/app/backend/dist/backend/src/index.js`.

2. `ERR_MODULE_NOT_FOUND @shared/...` при запуске `node dist`  
Причина: alias не переписан после `tsc`.  
Фикс: `tsc-alias` в build (`tsc && tsc-alias`).

3. `Cannot find package 'tsx'` / ошибки из `~/.npm/_npx/...`  
Причина: запуск через `npm exec/npx` в systemd + битый кэш.  
Фикс: в проде не использовать `tsx` сервисом; запускать `node dist`.

4. `readiness: ffmpeg ENOENT`  
Фикс:
```bash
sudo apt install -y ffmpeg
sed -i 's|^FFMPEG_PATH=.*|FFMPEG_PATH=/usr/bin/ffmpeg|' /opt/visiomuson/app/backend/.env
sudo systemctl restart visiomuson-web@deploy visiomuson-worker@deploy
```

5. На `/` JSON `Route GET:/ not found`  
Причина: Nginx проксировал всё в backend, а фронт не отдавался.  
Фикс: Nginx `root frontend/dist`, `/api` отдельно проксировать.

6. `502 Bad Gateway` сразу после `restart`  
Причина: backend еще не поднялся.  
Фикс: подождать 2-3 сек, проверить `journalctl` и `curl 127.0.0.1:43119/api/health`.

---

## 11. Полезные команды диагностики

```bash
sudo systemctl status visiomuson-web@deploy --no-pager -l
sudo systemctl status visiomuson-worker@deploy --no-pager -l
sudo journalctl -u visiomuson-web@deploy -n 200 --no-pager
sudo journalctl -u visiomuson-worker@deploy -n 200 --no-pager

curl -sS https://visiomuson.com/api/readiness
curl -sS http://127.0.0.1:43119/api/readiness
```
