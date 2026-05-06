# Visiomuson: ����� ������, prod+test � ������� ������

���������: 2026-05-06

�������� ��������� ��� ������:

1. ������� ������ �� ����� ������� ���, ����� �� ����� VPS ���� `prod` � `test`.
2. ��������� `prod` �� ������� ������� � ����������� SQLite-�� � ���������������� ������, �� ��� ������ ��������� ��������.

� ������� ������ ���������� ������� ������ ���, ������� �� ����� ������� ����� ������ ���� backend web-������� �� ���������. Worker, ffmpeg, Playwright/������� ��� ���������� ������� � `outputs` ������ �� �����.

## 0. ������ ��� Docker

��� ���� ������ Docker �� ���������� � ������ �������� ������������:

1. ���������� - ���� Node backend + ����������� frontend ����� Nginx.
2. ������ - SQLite-���� � ����� `uploads`, �� ����� � ���������� ������� �� �����.
3. `prod` � `test` ����� �������� ����� �������, ����� `.env`, ����� systemd-��������� � ����� �������.

Docker ����� �������� �����, ���� �������� ��������� ��������, ��������� ��, ������� ��� CI/CD ����� registry. ��� �������� �� ������� VPS ������� ����� �����.

## 1. ����� �� ����� �������

������ ���� ���������� ����� ���� � �����:

```text
/opt/visiomuson/prod/app       ��� prod
/opt/visiomuson/prod/data      �� � uploads prod
/opt/visiomuson/test/app       ��� test
/opt/visiomuson/test/data      �� � uploads test
/opt/visiomuson/bin            deploy/backup �������

prod backend: 127.0.0.1:43119
test backend: 127.0.0.1:43129
```

������ � ��������:

```text
PROD_DOMAIN=visiomuson.com
TEST_DOMAIN=test.visiomuson.com
```

������ �� �� ���� �������� ������.

## 2. ���������� DNS

�� ��������� ������� ������ DNS `A`-������:

```text
visiomuson.com       -> NEW_SERVER_IP
www.visiomuson.com   -> NEW_SERVER_IP
test.visiomuson.com  -> NEW_SERVER_IP
```

��� �������� prod ����� ������� ������� TTL � ������ �� `300` ������. ������ ��� �� ��������� ����� �� ���������� ������������.

## 3. ��������� ���������� ������ VPS

����� �� ����� ������ ��� sudo-�������������.

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg nginx certbot python3-certbot-nginx sqlite3 rsync ufw build-essential
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
```

�������:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
sudo ufw status
```

���� ������������ `deploy` ��� ���:

```bash
sudo adduser deploy
sudo usermod -aG sudo deploy
```

������ ������� �������� ��� `deploy`:

```bash
su - deploy
```

## 4. �������� ��������� �����

```bash
sudo mkdir -p /opt/visiomuson/{prod,test}/{app,data/uploads,data/backups}
sudo mkdir -p /opt/visiomuson/bin
sudo chown -R deploy:deploy /opt/visiomuson
```

�������:

```bash
ls -lah /opt/visiomuson
ls -lah /opt/visiomuson/prod
ls -lah /opt/visiomuson/test
```

## 5. ������������ ����

������� � ����� ���������� checkout-���:

```bash
cd /opt/visiomuson/prod/app
git clone YOUR_REPO_SSH_OR_HTTPS_URL .

cd /opt/visiomuson/test/app
git clone YOUR_REPO_SSH_OR_HTTPS_URL .
```

���� ��� ����� ���� ��������� �����:

```bash
cd /opt/visiomuson/test/app
git checkout YOUR_TEST_BRANCH
```

���� ���� ���� ������ ���� ��� �� �����, ��� prod, ������ �� �� �����.

## 6. `.env` ��� prod

������ ����:

```bash
nano /opt/visiomuson/prod/app/backend/.env
```

����������:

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

������� ���������� ���:

```bash
openssl rand -hex 48
openssl rand -hex 48
```

� `.env` ������ �� ���������:

```text
OUTPUTS_DIR
FFMPEG_PATH
RENDER_WORKER_CONCURRENCY
MAX_RENDER_*
MAX_QUEUED_RENDER_JOBS_PER_USER
MAX_PROCESSING_RENDER_JOBS_PER_USER
```

## 7. `.env` ��� test

������ ����:

```bash
nano /opt/visiomuson/test/app/backend/.env
```

����������:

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

��� ����� ����� ������������ ��������� JWT-������� � ��������� ��. �� ��������� test �� prod DB.

## 8. ��������� ������������ � ������ prod

```bash
cd /opt/visiomuson/prod/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

�������, ��� backend ��������:

```bash
ls -lah /opt/visiomuson/prod/app/backend/dist/backend/src/index.js
```

## 9. ��������� ������������ � ������ test

```bash
cd /opt/visiomuson/test/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

�������:

```bash
ls -lah /opt/visiomuson/test/app/backend/dist/backend/src/index.js
```

## 10. Systemd ��� prod

������ ������:

```bash
sudo nano /etc/systemd/system/visiomuson-prod.service
```

����������:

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

## 11. Systemd ��� test

������ ������:

```bash
sudo nano /etc/systemd/system/visiomuson-test.service
```

����������:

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

���������:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-prod.service
sudo systemctl enable --now visiomuson-test.service
sudo systemctl status visiomuson-prod.service --no-pager -l
sudo systemctl status visiomuson-test.service --no-pager -l
```

��������� ��������:

```bash
curl -fsS http://127.0.0.1:43119/api/health
curl -fsS http://127.0.0.1:43129/api/health
```

## 12. Nginx ��� prod � test

������ ������:

```bash
sudo nano /etc/nginx/sites-available/visiomuson.conf
```

����������:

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

���������:

```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

������� SSL-�����������:

```bash
sudo certbot --nginx -d visiomuson.com -d www.visiomuson.com --redirect -m YOUR_EMAIL --agree-tos -n
sudo certbot --nginx -d test.visiomuson.com --redirect -m YOUR_EMAIL --agree-tos -n
```

�������:

```bash
curl -fsS https://visiomuson.com/api/health
curl -fsS https://test.visiomuson.com/api/health
curl -fsS https://visiomuson.com/api/readiness
curl -fsS https://test.visiomuson.com/api/readiness
```

## 13. Deploy-������ ��� prod

```bash
nano /opt/visiomuson/bin/deploy-prod.sh
```

����������:

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/visiomuson/prod/app"
SERVICE="visiomuson-prod.service"

cd "$APP_DIR"
git pull --ff-only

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

```bash
chmod +x /opt/visiomuson/bin/deploy-prod.sh
```

## 14. Deploy-������ ��� test

```bash
nano /opt/visiomuson/bin/deploy-test.sh
```

����������:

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

���� ���� ������ ���� � `main`, ������ `YOUR_TEST_BRANCH` �� `main`.

```bash
chmod +x /opt/visiomuson/bin/deploy-test.sh
```

����� deploy-������� �� ���������� ������ �� restart:

```bash
echo "deploy ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-prod.service, /bin/systemctl restart visiomuson-test.service" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

## 15. ����� prod �� ����� �������

����������� ���������� ����� SQLite:

```bash
nano /opt/visiomuson/bin/backup-prod-db.sh
```

����������:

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

Cron ��� � ����:

```bash
(crontab -l 2>/dev/null | grep -v 'backup-prod-db.sh'; echo "20 4 * * * /opt/visiomuson/bin/backup-prod-db.sh >> /opt/visiomuson/prod/data/backups/backup.log 2>&1") | crontab -
```

Uploads ���� ���� ������������ ���������� ������: �� ������ ������, S3 ��� ���� �� ������� ������� ����� ��������.

## 16. ������� prod �� ������� �������

����: ��������� ������ �� � ���������������� ����� `uploads`. ������ ��������� ������� `outputs` �� ���������.

���� � ������ SQLite-�� ��������� ������� ������� ���������� �������, ��� ���������: ����� ������ ���������� �� �� ����������. �������� ������� SQLite ����� ��������� �� �����.

### 16.1. �� ������ ������� ����� �������� ����

�� ������ �������:

```bash
ps aux | grep -E "node|tsx|npm|pm2" | grep -v grep
systemctl list-units --type=service | grep -Ei "visio|music|node|backend|render"
```

�������� ������ ���� ������ �� `.env`, �� ������ JWT/SMTP-�������:

```bash
grep -E '^(DB_PATH|UPLOADS_DIR|OUTPUTS_DIR)=' /opt/visiomuson/app/backend/.env
```

�������� ������ ��������:

```text
DB_PATH=./data/db.sqlite
UPLOADS_DIR=./data/uploads
OUTPUTS_DIR=./data/outputs
```

���� backend ���������� �� `/opt/visiomuson/app/backend`, �� �������� ����:

```text
/opt/visiomuson/app/backend/data/db.sqlite
/opt/visiomuson/app/backend/data/uploads
/opt/visiomuson/app/backend/data/outputs
```

���� �� ������ ������� ��� ���� ���������� data-�����, ���� ����� ����:

```text
/opt/visiomuson/data/db.sqlite
/opt/visiomuson/data/uploads
/opt/visiomuson/data/outputs
```

������� ����������:

```bash
ls -lah /opt/visiomuson/app/backend/data/db.sqlite 2>/dev/null || true
ls -lah /opt/visiomuson/app/backend/data/uploads 2>/dev/null || true
ls -lah /opt/visiomuson/data/db.sqlite 2>/dev/null || true
ls -lah /opt/visiomuson/data/uploads 2>/dev/null || true
```

������ � �������� ���� ������� ���������� ��� ���� �������� ������ ����. ��� �������� ������� �������, ���� �� ������� �� `/opt/visiomuson/app/backend/dist/...`, ������ ����� ������� ������ �������:

```bash
OLD_DB="/opt/visiomuson/app/backend/data/db.sqlite"
OLD_UPLOADS="/opt/visiomuson/app/backend/data/uploads"
OLD_OUTPUTS="/opt/visiomuson/app/backend/data/outputs"
```

��������:

```bash
ls -lah "$OLD_DB"
du -sh "$OLD_UPLOADS"
du -sh "$OLD_OUTPUTS" 2>/dev/null || true
```

### 16.2. ��������� ����� prod � ����� ������

�� ����� �������:

```bash
sudo systemctl stop visiomuson-prod.service
mkdir -p /opt/visiomuson/prod/data/uploads
sudo chown -R deploy:deploy /opt/visiomuson/prod/data
```

���� ����� prod ��� ����� ������� ������ ��, ������� � �� ������ ������:

```bash
cp /opt/visiomuson/prod/data/db.sqlite /opt/visiomuson/prod/data/db.sqlite.before-migration.$(date +%F_%H-%M-%S) 2>/dev/null || true
```

### 16.3. �������� ������ prod, ����� �� ���� ������ � SQLite

�� ������ �������:

```bash
sudo systemctl stop visiomuson-web@deploy.service 2>/dev/null || sudo systemctl stop visiomuson-web@deploy
sudo systemctl stop visiomuson-worker@deploy.service 2>/dev/null || sudo systemctl stop visiomuson-worker@deploy || true
```

�������, ��� Node-�������� ������� ���������� ������������:

```bash
ps aux | grep -E "node|tsx|npm|pm2" | grep -v grep || true
```

### 16.4. ������ ������������� snapshot �� �� ������ �������

�� ������ �������:

```bash
mkdir -p ~/visiomuson-migration
sqlite3 "$OLD_DB" ".backup '$HOME/visiomuson-migration/db.sqlite'"
ls -lh ~/visiomuson-migration/db.sqlite
```

Uploads ���������� ������� �� �����������, ������� ����� `rsync`. �� ����� ������� ����������� ������:

```bash
du -sh "$OLD_UPLOADS"
```

### 16.5. ������� �� � uploads �� ����� ������

�� ������ �������, ������ `NEW_SERVER_IP`:

```bash
rsync -avz --progress \
  ~/visiomuson-migration/db.sqlite \
  deploy@NEW_SERVER_IP:/opt/visiomuson/prod/data/db.sqlite
```

�������� uploads:

```bash
rsync -avz --delete --progress \
  "$OLD_UPLOADS"/ \
  deploy@NEW_SERVER_IP:/opt/visiomuson/prod/data/uploads/
```

�����: `outputs` �� ��������. �� �������� `rsync` �� ��� ����� `data`, ���� �� ������ `--exclude='outputs'`.

���� �� �� ������ ���������� ��� `data` ����� ��������, ��������� ������ ���:

```bash
rsync -avz --progress \
  --exclude='outputs' \
  --exclude='backups' \
  "$(dirname "$OLD_DB")"/ \
  deploy@NEW_SERVER_IP:/opt/visiomuson/prod/data/
```

�� ���������������� ���������� `db.sqlite` � `uploads` ��������, ��� ����.

### 16.6. �� ����� ������� ������� ������

�� ����� �������:

```bash
ls -lah /opt/visiomuson/prod/data/db.sqlite
du -sh /opt/visiomuson/prod/data/uploads
ls -lah /opt/visiomuson/prod/data/outputs 2>/dev/null || true
sudo chown -R deploy:deploy /opt/visiomuson/prod/data
```

���� �������� ��������� ����� `outputs` ����� �����������, � ����� �������, ������ ��� ������ ��������� ������� ������ �� �����:

```bash
rm -rf /opt/visiomuson/prod/data/outputs
```

����� `rm -rf` ����������� ������� ����:

```bash
pwd
ls -lah /opt/visiomuson/prod/data
```

### 16.7. ������� �������� �� ����� prod

�� ����� �������:

```bash
cd /opt/visiomuson/prod/app
npm --prefix backend run migrate
```

### 16.8. ������� ����� prod � �������

�� ����� �������:

```bash
sudo systemctl start visiomuson-prod.service
sudo systemctl status visiomuson-prod.service --no-pager -l
curl -fsS http://127.0.0.1:43119/api/health
curl -fsS http://127.0.0.1:43119/api/readiness
```

���� DNS ��� ��������� �� ����� ������:

```bash
curl -fsS https://visiomuson.com/api/health
curl -fsS https://visiomuson.com/api/readiness
```

������� � ��������:

1. �����.
2. ������ ��������.
3. �������� �������.
4. ������� ����������� �����/����������� � ��������.
5. ������� � ��������.

### 16.9. ��������� DNS

���� �� �������� �� IP/��������� ���������, ��������� DNS `A`-������ prod-������ �� ����� IP.

����� ������������:

```bash
dig +short visiomuson.com
curl -fsS https://visiomuson.com/api/readiness
```

������ ������ �� �������� �������, ���� DNS ��������� �� ���������, ����� ����� ������������� ����� ������ � ������ ��.

## 17. Rollback ��� ��������� ��������

���� ����� ������ �� ��������:

1. ����� DNS �� ������ IP.
2. �� ������ ������� ������� ������ �������:

```bash
sudo systemctl start visiomuson-web@deploy.service 2>/dev/null || sudo systemctl start visiomuson-web@deploy
sudo systemctl start visiomuson-worker@deploy.service 2>/dev/null || sudo systemctl start visiomuson-worker@deploy || true
```

3. �������:

```bash
curl -fsS https://visiomuson.com/api/readiness
```

���� ����� ���������� ������������ ������������ ��� ������ ���-�� ������� �� ����� �������, �� �������� �� �������. ������� ������, ����� �� �������� ���������� ������.

## 18. ��� ��������� test � prod ����� ��������

Test:

```bash
/opt/visiomuson/bin/deploy-test.sh
```

Prod:

```bash
/opt/visiomuson/bin/deploy-prod.sh
```

�������: ������� ���������� ��������� �� `test.visiomuson.com`, ����� �������� `prod`.

## 19. ������� �����������

�������:

```bash
sudo systemctl status visiomuson-prod.service --no-pager -l
sudo systemctl status visiomuson-test.service --no-pager -l
```

����:

```bash
sudo journalctl -u visiomuson-prod.service -n 200 --no-pager
sudo journalctl -u visiomuson-test.service -n 200 --no-pager
```

Live-����:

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

�����:

```bash
ss -ltnp | grep -E '43119|43129|:80|:443'
```

SQLite:

```bash
sqlite3 /opt/visiomuson/prod/data/db.sqlite ".tables"
sqlite3 /opt/visiomuson/prod/data/db.sqlite "pragma integrity_check;"
```

������� ������:

```bash
du -sh /opt/visiomuson/prod/data
du -sh /opt/visiomuson/prod/data/uploads
du -sh /opt/visiomuson/test/data
```

## 20. ����������� �������

����� ������������� prod:

1. `prod` � `test` ������� �� ����� ������� �����������.
2. `https://test.visiomuson.com/api/readiness` ���������� `ok: true`.
3. �� ����� `prod` ����� ����������� `db.sqlite`.
4. �� ����� `prod` �������� `uploads`.
5. `outputs` �� ��������.
6. ������ backend ���������� ����� ��������� snapshot.
7. ����� backend �������� `/api/health` � `/api/readiness`.
8. � �������� ��������� �����, ������� � �������� �������.
9. DNS TTL ������ �������.
10. ������ ������ �������� ����������� ��� ������, �� ��������� ��� rollback 24-48 �����.
