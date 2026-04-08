# Visiomuson on is*hosting: Production Runbook (Step-by-step)

Last update: 2026-04-08

This guide gives you a one-time setup, then push-to-deploy workflow.

## 0. What you get

After this runbook:

1. App runs on one domain with HTTPS.
2. `backend web` and `backend worker` run as systemd services.
3. Deploy is one command on server (`/opt/visiomuson/bin/deploy.sh`).
4. Optional: auto-deploy from GitHub on push to `main`.

## 1. Recommended VPS for this project

For current architecture (CPU-heavy FFmpeg + canvas):

1. Minimum stable start: `4 CPU / 8 GB RAM / 100+ GB SSD`.
2. Comfortable: `6 CPU / 16 GB RAM / 120+ GB SSD`.

## 2. Prerequisites

1. Ubuntu 22.04/24.04 VPS on is*hosting.
2. Domain pointing to server IP (`A` record).
3. SSH access as user with sudo rights.
4. GitHub repo available from server.

## 3. One-time server bootstrap

Run as sudo user:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg nginx certbot python3-certbot-nginx ffmpeg sqlite3 ufw build-essential
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
ffmpeg -version | head -n 1
```

Firewall:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
sudo ufw status
```

## 4. Project directory layout

```bash
sudo mkdir -p /opt/visiomuson/{app,bin,data/{uploads,outputs,backups}}
sudo chown -R "$USER":"$USER" /opt/visiomuson
cd /opt/visiomuson/app
git clone <YOUR_REPO_SSH_OR_HTTPS_URL> .
```

## 5. Environment file

Create `/opt/visiomuson/app/backend/.env`:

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

Generate strong secrets:

```bash
openssl rand -hex 48
```

## 6. First build + migrate

```bash
cd /opt/visiomuson/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci
npm run build:all
npm --prefix backend run migrate
```

## 7. Systemd services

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

Enable (replace `<DEPLOY_USER>` with your Linux user):

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-web@<DEPLOY_USER>
sudo systemctl enable --now visiomuson-worker@<DEPLOY_USER>
sudo systemctl status visiomuson-web@<DEPLOY_USER> --no-pager
sudo systemctl status visiomuson-worker@<DEPLOY_USER> --no-pager
```

## 8. Nginx reverse proxy

Create `/etc/nginx/sites-available/visiomuson.conf`:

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

Enable site:

```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl reload nginx
```

Issue SSL cert:

```bash
sudo certbot --nginx -d YOUR_DOMAIN -d www.YOUR_DOMAIN --redirect -m YOUR_EMAIL --agree-tos -n
```

## 9. One-command deploy script

Create `/opt/visiomuson/bin/deploy.sh`:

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

Allow service restart without password:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-web@*, /bin/systemctl restart visiomuson-worker@*, /bin/systemctl status visiomuson-web@*, /bin/systemctl status visiomuson-worker@*" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

Manual deploy command:

```bash
/opt/visiomuson/bin/deploy.sh
```

## 10. Optional auto-deploy from GitHub Actions

Add secrets in GitHub repo:

1. `DEPLOY_HOST` (server IP or hostname)
2. `DEPLOY_USER` (linux user)
3. `DEPLOY_SSH_KEY` (private key content)
4. `DEPLOY_PORT` (usually `22`)

Create workflow `.github/workflows/deploy-ishosting.yml`:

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

Now every push to `main` triggers deployment automatically.

## 11. Critical project-specific gotchas

1. Current code does not have production SMTP transport.
2. In production mode, password reset and verification email send endpoints will fail until SMTP is implemented.
3. Core app (login/render/projects) still works without SMTP.

## 12. Post-deploy checks

```bash
curl -fsS https://YOUR_DOMAIN/api/health
curl -fsS https://YOUR_DOMAIN/api/readiness
sudo journalctl -u visiomuson-web@$(whoami) -n 100 --no-pager
sudo journalctl -u visiomuson-worker@$(whoami) -n 100 --no-pager
```

Expect:

1. `/api/health` -> `{"ok":true}`
2. `/api/readiness` -> `{"ok":true,...}`

## 13. Backups (SQLite + uploads/outputs metadata)

Daily DB backup:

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

## 14. Scaling rule for this app

1. On `4 CPU / 8 GB`: keep `RENDER_WORKER_CONCURRENCY=1`.
2. On `6-8 CPU / 16 GB`: set `RENDER_WORKER_CONCURRENCY=2`.
3. If queue grows, scale CPU first, then increase concurrency.

## 15. Rollback plan (fast)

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
