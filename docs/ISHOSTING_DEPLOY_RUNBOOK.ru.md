# Visiomuson РЅР° is*hosting: Production Runbook (С€Р°Рі Р·Р° С€Р°РіРѕРј)

РћР±РЅРѕРІР»РµРЅРѕ: 2026-04-08

Р­С‚Рѕ СЂСѓРєРѕРІРѕРґСЃС‚РІРѕ СЂР°СЃСЃС‡РёС‚Р°РЅРѕ РЅР° РЅР°СЃС‚СЂРѕР№РєСѓ РѕРґРёРЅ СЂР°Р·, РїРѕСЃР»Рµ С‡РµРіРѕ Сѓ РІР°СЃ Р±СѓРґРµС‚ СѓРґРѕР±РЅС‹Р№ push-to-deploy РїСЂРѕС†РµСЃСЃ.

## 0. Р§С‚Рѕ РІС‹ РїРѕР»СѓС‡РёС‚Рµ

РџРѕСЃР»Рµ РІС‹РїРѕР»РЅРµРЅРёСЏ СЌС‚РѕРіРѕ runbook:

1. РџСЂРѕРµРєС‚ СЂР°Р±РѕС‚Р°РµС‚ РЅР° РѕРґРЅРѕРј РґРѕРјРµРЅРµ СЃ HTTPS.
2. `backend web` Рё `backend worker` Р·Р°РїСѓС‰РµРЅС‹ РєР°Рє systemd-СЃРµСЂРІРёСЃС‹.
3. Р”РµРїР»РѕР№ РІС‹РїРѕР»РЅСЏРµС‚СЃСЏ РѕРґРЅРѕР№ РєРѕРјР°РЅРґРѕР№ РЅР° СЃРµСЂРІРµСЂРµ (`/opt/visiomuson/bin/deploy.sh`).
4. РћРїС†РёРѕРЅР°Р»СЊРЅРѕ: Р°РІС‚РѕРґРµРїР»РѕР№ РёР· GitHub РїСЂРё РїСѓС€Рµ РІ `main`.

## 1. Р РµРєРѕРјРµРЅРґСѓРµРјС‹Р№ VPS РґР»СЏ СЌС‚РѕРіРѕ РїСЂРѕРµРєС‚Р°

РЎ СѓС‡РµС‚РѕРј С‚РµРєСѓС‰РµР№ Р°СЂС…РёС‚РµРєС‚СѓСЂС‹ (CPU-heavy FFmpeg + canvas):

1. РњРёРЅРёРјР°Р»СЊРЅРѕ СЃС‚Р°Р±РёР»СЊРЅС‹Р№ СЃС‚Р°СЂС‚: `4 CPU / 8 GB RAM / 100+ GB SSD`.
2. РљРѕРјС„РѕСЂС‚РЅРѕ: `6 CPU / 16 GB RAM / 120+ GB SSD`.

## 2. Р§С‚Рѕ РЅСѓР¶РЅРѕ Р·Р°СЂР°РЅРµРµ

1. Ubuntu 22.04/24.04 VPS РЅР° is*hosting.
2. Р”РѕРјРµРЅ, РЅР°РїСЂР°РІР»РµРЅРЅС‹Р№ РЅР° IP СЃРµСЂРІРµСЂР° (`A` Р·Р°РїРёСЃСЊ).
3. SSH-РґРѕСЃС‚СѓРї РїРѕР»СЊР·РѕРІР°С‚РµР»РµРј СЃ РїСЂР°РІР°РјРё sudo.
4. Р”РѕСЃС‚СѓРї Рє GitHub-СЂРµРїРѕР·РёС‚РѕСЂРёСЋ СЃ СЃРµСЂРІРµСЂР°.

## 3. РџРµСЂРІРёС‡РЅР°СЏ РїРѕРґРіРѕС‚РѕРІРєР° СЃРµСЂРІРµСЂР°

Р’С‹РїРѕР»РЅРёС‚СЊ РїРѕРґ sudo-РїРѕР»СЊР·РѕРІР°С‚РµР»РµРј:

```bash
sudo apt update && sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg nginx certbot python3-certbot-nginx ffmpeg sqlite3 ufw build-essential
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs
node -v
npm -v
ffmpeg -version | head -n 1
```

Р¤Р°РµСЂРІРѕР»:

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
sudo ufw status
```

## 4. РЎС‚СЂСѓРєС‚СѓСЂР° РґРёСЂРµРєС‚РѕСЂРёР№ РїСЂРѕРµРєС‚Р°

```bash
sudo mkdir -p /opt/visiomuson/{app,bin,data/{uploads,outputs,backups}}
sudo chown -R "$USER":"$USER" /opt/visiomuson
cd /opt/visiomuson/app
git clone <YOUR_REPO_SSH_OR_HTTPS_URL> .
```

## 5. Р¤Р°Р№Р» РѕРєСЂСѓР¶РµРЅРёСЏ

РЎРѕР·РґР°Р№С‚Рµ `/opt/visiomuson/app/backend/.env`:

```bash
cat > /opt/visiomuson/app/backend/.env << 'EOF'
NODE_ENV=production
PORT=43119

JWT_ACCESS_SECRET=CHANGE_ME_LONG_RANDOM_1
JWT_REFRESH_SECRET=CHANGE_ME_LONG_RANDOM_2

UPLOADS_DIR=/opt/visiomuson/data/uploads
DB_PATH=/opt/visiomuson/data/db.sqlite

FRONTEND_URL=https://YOUR_DOMAIN

MAX_PROJECTS_PER_USER=100

EOF
```

РЎРіРµРЅРµСЂРёСЂСѓР№С‚Рµ С…РѕСЂРѕС€РёРµ СЃРµРєСЂРµС‚С‹:

```bash
openssl rand -hex 48
```

## 6. РџРµСЂРІР°СЏ СЃР±РѕСЂРєР° Рё РјРёРіСЂР°С†РёРё

```bash
cd /opt/visiomuson/app
npm ci
npm --prefix frontend ci
npm --prefix backend ci
npm run build:all
npm --prefix backend run migrate
```

## 7. Systemd-СЃРµСЂРІРёСЃС‹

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
After=network.target

[Service]
Type=simple
User=%i
WorkingDirectory=/opt/visiomuson/app
EnvironmentFile=/opt/visiomuson/app/backend/.env
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

Р’РєР»СЋС‡РµРЅРёРµ СЃРµСЂРІРёСЃРѕРІ (Р·Р°РјРµРЅРёС‚Рµ `<DEPLOY_USER>` РЅР° РІР°С€РµРіРѕ Linux-РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ):

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-web@<DEPLOY_USER>
sudo systemctl enable --now visiomuson-worker@<DEPLOY_USER>
sudo systemctl status visiomuson-web@<DEPLOY_USER> --no-pager
sudo systemctl status visiomuson-worker@<DEPLOY_USER> --no-pager
```

## 8. Nginx reverse proxy

РЎРѕР·РґР°Р№С‚Рµ `/etc/nginx/sites-available/visiomuson.conf`:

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

РђРєС‚РёРІРёСЂСѓР№С‚Рµ СЃР°Р№С‚:

```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl reload nginx
```

Р’С‹РїСѓСЃС‚РёС‚Рµ SSL СЃРµСЂС‚РёС„РёРєР°С‚:

```bash
sudo certbot --nginx -d YOUR_DOMAIN -d www.YOUR_DOMAIN --redirect -m YOUR_EMAIL --agree-tos -n
```

## 9. Р”РµРїР»РѕР№ РѕРґРЅРѕР№ РєРѕРјР°РЅРґРѕР№

РЎРѕР·РґР°Р№С‚Рµ `/opt/visiomuson/bin/deploy.sh`:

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

Р Р°Р·СЂРµС€РµРЅРёРµ РЅР° `systemctl` Р±РµР· РїР°СЂРѕР»СЏ РґР»СЏ СЃРєСЂРёРїС‚Р°:

```bash
echo "$USER ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-web@*, /bin/systemctl restart visiomuson-worker@*, /bin/systemctl status visiomuson-web@*, /bin/systemctl status visiomuson-worker@*" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

РљРѕРјР°РЅРґР° СЂСѓС‡РЅРѕРіРѕ РґРµРїР»РѕСЏ:

```bash
/opt/visiomuson/bin/deploy.sh
```

## 10. РћРїС†РёРѕРЅР°Р»СЊРЅРѕ: Р°РІС‚РѕРґРµРїР»РѕР№ РёР· GitHub Actions

Р”РѕР±Р°РІСЊС‚Рµ СЃРµРєСЂРµС‚С‹ РІ GitHub СЂРµРїРѕР·РёС‚РѕСЂРёР№:

1. `DEPLOY_HOST` (IP/hostname СЃРµСЂРІРµСЂР°)
2. `DEPLOY_USER` (linux user)
3. `DEPLOY_SSH_KEY` (СЃРѕРґРµСЂР¶РёРјРѕРµ РїСЂРёРІР°С‚РЅРѕРіРѕ РєР»СЋС‡Р°)
4. `DEPLOY_PORT` (РѕР±С‹С‡РЅРѕ `22`)

РЎРѕР·РґР°Р№С‚Рµ workflow `.github/workflows/deploy-ishosting.yml`:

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

РўРµРїРµСЂСЊ Р»СЋР±РѕР№ push РІ `main` Р±СѓРґРµС‚ Р·Р°РїСѓСЃРєР°С‚СЊ РґРµРїР»РѕР№ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё.

## 11. Р’Р°Р¶РЅС‹Рµ РїСЂРѕРµРєС‚РЅС‹Рµ РЅСЋР°РЅСЃС‹

1. Production SMTP С‚СЂР°РЅСЃРїРѕСЂС‚ СЂРµР°Р»РёР·РѕРІР°РЅ Рё РІРєР»СЋС‡С‘РЅ.
2. РќР° production РёСЃРїРѕР»СЊР·СѓРµС‚СЃСЏ **Resend** РґР»СЏ РїРёСЃРµРј verify/reset.
3. SMTP-СЃРµРєСЂРµС‚С‹ РґРµСЂР¶РёРј С‚РѕР»СЊРєРѕ РІ env/secret store Рё РїРѕСЃР»Рµ РґРµРїР»РѕСЏ РїСЂРѕРІРµСЂСЏРµРј deliverability.

## 12. РџСЂРѕРІРµСЂРєРё РїРѕСЃР»Рµ РґРµРїР»РѕСЏ

```bash
curl -fsS https://YOUR_DOMAIN/api/health
curl -fsS https://YOUR_DOMAIN/api/readiness
sudo journalctl -u visiomuson-web@$(whoami) -n 100 --no-pager
sudo journalctl -u visiomuson-worker@$(whoami) -n 100 --no-pager
```

РћР¶РёРґР°РµРјРѕ:

1. `/api/health` -> `{"ok":true}`
2. `/api/readiness` -> `{"ok":true,...}`

## 13. Р‘СЌРєР°РїС‹ (SQLite + С„Р°Р№Р»С‹)

Р•Р¶РµРґРЅРµРІРЅС‹Р№ Р±СЌРєР°Рї Р‘Р”:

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

## 14. РџСЂР°РІРёР»Рѕ РјР°СЃС€С‚Р°Р±РёСЂРѕРІР°РЅРёСЏ РґР»СЏ СЌС‚РѕРіРѕ РїСЂРёР»РѕР¶РµРЅРёСЏ

3. Р•СЃР»Рё СЂР°СЃС‚РµС‚ РѕС‡РµСЂРµРґСЊ: СЃРЅР°С‡Р°Р»Р° РјР°СЃС€С‚Р°Р±РёСЂСѓР№С‚Рµ CPU, РїРѕС‚РѕРј СѓРІРµР»РёС‡РёРІР°Р№С‚Рµ concurrency.

## 15. Р‘С‹СЃС‚СЂС‹Р№ rollback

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
