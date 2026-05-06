# Visiomuson: Р¤РёРЅР°Р»СЊРЅС‹Р№ Runbook Р”РµРїР»РѕСЏ (РїСЂРѕРІРµСЂРµРЅРЅС‹Р№ РІ Р±РѕСЋ)

РћР±РЅРѕРІР»РµРЅРѕ: 2026-04-08  
РЎС†РµРЅР°СЂРёР№: `is*hosting`, Ubuntu 24, РґРѕРјРµРЅ `visiomuson.com`, backend + worker С‡РµСЂРµР· `systemd`.

Р­С‚РѕС‚ С„Р°Р№Р» СЃРґРµР»Р°РЅ РїРѕ РёС‚РѕРіР°Рј СЂРµР°Р»СЊРЅРѕРіРѕ РґРµРїР»РѕСЏ СЃ РѕС€РёР±РєР°РјРё Рё С„РёРєСЃР°Рј.  
РќРёР¶Рµ С‚РѕР»СЊРєРѕ СЂР°Р±РѕС‡Р°СЏ СЃС…РµРјР°, Р±РµР· С‚РµРѕСЂРёРё.

---

## 1. РўРµРєСѓС‰Р°СЏ СЂР°Р±РѕС‡Р°СЏ Р°СЂС…РёС‚РµРєС‚СѓСЂР°

1. `backend web` Рё `backend worker` Р·Р°РїСѓСЃРєР°СЋС‚СЃСЏ РєР°Рє `systemd` СЃРµСЂРІРёСЃС‹.
2. Р—Р°РїСѓСЃРє РёРґРµС‚ РёР· `dist` С‡РµСЂРµР· `node` (РЅРµ С‡РµСЂРµР· `tsx` РІ РїСЂРѕРґРµ).
3. `Nginx`:
   - РѕС‚РґР°РµС‚ С„СЂРѕРЅС‚ (`frontend/dist`) РЅР° `/`
   - РїСЂРѕРєСЃРёСЂСѓРµС‚ API РЅР° `127.0.0.1:43119` РґР»СЏ `/api/*`
4. TLS: Let's Encrypt (`certbot`).
5. Health:
   - `https://visiomuson.com/api/health`
   - `https://visiomuson.com/api/readiness`

---

## 2. One-time setup (РµСЃР»Рё РїРѕРґРЅРёРјР°РµС€СЊ СЃ РЅСѓР»СЏ)

```bash
sudo apt update
sudo apt install -y curl ca-certificates gnupg git ffmpeg sqlite3 nginx certbot python3-certbot-nginx
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

sudo mkdir -p /opt/visiomuson/{app,bin,data/{uploads,outputs,backups}}
sudo chown -R deploy:deploy /opt/visiomuson
```

РљР»РѕРЅРёСЂРѕРІР°РЅРёРµ:
```bash
cd /opt/visiomuson/app
git clone git@github.com:mathyber/visiomuson.git .
```

---

## 3. РџСЂРѕРґ-`.env` (backend)

Р¤Р°Р№Р»: `/opt/visiomuson/app/backend/.env`

```env
NODE_ENV=production
PORT=43119

JWT_ACCESS_SECRET=REPLACE_ME_LONG_RANDOM
JWT_REFRESH_SECRET=REPLACE_ME_LONG_RANDOM

UPLOADS_DIR=/opt/visiomuson/data/uploads
DB_PATH=/opt/visiomuson/data/db.sqlite

FRONTEND_URL=https://visiomuson.com

MAX_PROJECTS_PER_USER=100

```

Р“РµРЅРµСЂР°С†РёСЏ СЃРµРєСЂРµС‚РѕРІ:
```bash
openssl rand -hex 48
openssl rand -hex 48
```

### РљР°Рє РјРµРЅСЏС‚СЊ `.env` Р·РЅР°С‡РµРЅРёСЏ РЅР° СЃРµСЂРІРµСЂРµ (РїРѕС€Р°РіРѕРІРѕ)

Р¤Р°Р№Р»:

```text
/opt/visiomuson/app/backend/.env
```

1. РЎРґРµР»Р°С‚СЊ Р±СЌРєР°Рї РїРµСЂРµРґ РёР·РјРµРЅРµРЅРёРµРј:

```bash
cp /opt/visiomuson/app/backend/.env /opt/visiomuson/app/backend/.env.bak.$(date +%F_%H-%M-%S)
```

2. РћС‚РєСЂС‹С‚СЊ СЂРµРґР°РєС‚РѕСЂ Рё РїРѕРјРµРЅСЏС‚СЊ РЅСѓР¶РЅС‹Рµ РїРµСЂРµРјРµРЅРЅС‹Рµ:

```bash
nano /opt/visiomuson/app/backend/.env
```

3. Р‘С‹СЃС‚СЂС‹Р№ РїСЂРѕСЃРјРѕС‚СЂ РєР»СЋС‡РµРІС‹С… РїРµСЂРµРјРµРЅРЅС‹С… РїРѕСЃР»Рµ РїСЂР°РІРєРё:

```bash
```

4. РџСЂРёРјРµРЅРёС‚СЊ РёР·РјРµРЅРµРЅРёСЏ:

```bash
sudo systemctl restart visiomuson-web@deploy visiomuson-worker@deploy
```

5. РџСЂРѕРІРµСЂРёС‚СЊ, С‡С‚Рѕ СЃРµСЂРІРёСЃ Р¶РёРІ РїРѕСЃР»Рµ РїСЂР°РІРєРё:

```bash
curl -sS http://127.0.0.1:43119/api/readiness
curl -sS https://visiomuson.com/api/readiness
```

6. Р•СЃР»Рё РїРѕСЃР»Рµ РїСЂР°РІРєРё С‡С‚Рѕ-С‚Рѕ СЃР»РѕРјР°Р»РѕСЃСЊ, РѕС‚РєР°С‚РёС‚СЊСЃСЏ:

```bash
cp /opt/visiomuson/app/backend/.env.bak.<TIMESTAMP> /opt/visiomuson/app/backend/.env
sudo systemctl restart visiomuson-web@deploy visiomuson-worker@deploy
```

---

## 4. РљСЂРёС‚РёС‡РЅС‹Р№ С„РёРєСЃ СЃР±РѕСЂРєРё (alias `@shared/*`)

Р§С‚РѕР±С‹ Р·Р°РїСѓСЃРє РёР· `dist` СЂР°Р±РѕС‚Р°Р» СЃС‚Р°Р±РёР»СЊРЅРѕ, РЅСѓР¶РµРЅ `tsc-alias`.

```bash
cd /opt/visiomuson/app
npm --prefix backend install -D tsc-alias
sed -i 's/"build": "tsc"/"build": "tsc \&\& tsc-alias"/' backend/package.json
```

РЎР±РѕСЂРєР°:
```bash
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

РџСЂРѕРІРµСЂРєР° dist:
```bash
ls -lah /opt/visiomuson/app/backend/dist/backend/src/index.js
```

---

## 5. Systemd (С„РёРЅР°Р»СЊРЅС‹Рµ СЋРЅРёС‚С‹)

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
After=network.target

[Service]
Type=simple
User=%i
WorkingDirectory=/opt/visiomuson/app/backend
EnvironmentFile=/opt/visiomuson/app/backend/.env
Restart=always
RestartSec=3
LimitNOFILE=65535

[Install]
WantedBy=multi-user.target
```

РџСЂРёРјРµРЅРµРЅРёРµ:
```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-web@deploy
sudo systemctl enable --now visiomuson-worker@deploy
sudo systemctl status visiomuson-web@deploy --no-pager -l
sudo systemctl status visiomuson-worker@deploy --no-pager -l
```

---

## 6. Nginx (С„РёРЅР°Р»СЊРЅС‹Р№ РєРѕРЅС„РёРі)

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

РџСЂРёРјРµРЅРµРЅРёРµ:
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

## 7. РџСЂРѕРІРµСЂРєРё РїРѕСЃР»Рµ Р·Р°РїСѓСЃРєР°

```bash
curl -sS http://127.0.0.1:43119/api/health
curl -sS http://127.0.0.1:43119/api/readiness
curl -sS https://visiomuson.com/api/health
curl -sS https://visiomuson.com/api/readiness
```

РћР¶РёРґР°РµС‚СЃСЏ `ok: true`.

---

## 8. Р”РµРїР»РѕР№ РѕРґРЅРѕР№ РєРѕРјР°РЅРґРѕР№ (С„РёРЅР°Р»СЊРЅР°СЏ РІРµСЂСЃРёСЏ)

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

Р§С‚РѕР±С‹ РЅРµ СЃРїСЂР°С€РёРІР°Р»Рѕ РїР°СЂРѕР»СЊ РЅР° `systemctl`:
```bash
echo "deploy ALL=(ALL) NOPASSWD: /bin/systemctl restart visiomuson-web@deploy, /bin/systemctl restart visiomuson-worker@deploy" | sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

---

## 9. Р›Р°Р№С‚-Р±СЌРєР°РїС‹ (С‡С‚РѕР±С‹ РЅРµ Р·Р°СЃСЂР°С‚СЊ РґРёСЃРє)

РўРµРєСѓС‰РёР№ СЂРµР¶РёРј: СЂР°Р· РІ РЅРµРґРµР»СЋ, С‚РѕР»СЊРєРѕ SQLite, С…СЂР°РЅРёС‚СЊ 2 РїРѕСЃР»РµРґРЅРёС….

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

## 10. Р§Р°СЃС‚С‹Рµ РїСЂРѕР±Р»РµРјС‹ Рё С„РёРєСЃС‹ (СѓР¶Рµ РїРѕР№РјР°РЅС‹)

1. `MODULE_NOT_FOUND /dist/backend/src/index.js`  
РџСЂРёС‡РёРЅР°: РЅРµРІРµСЂРЅС‹Р№ РїСѓС‚СЊ РІ `ExecStart`.  
Р¤РёРєСЃ: РїСѓС‚СЊ РґРѕР»Р¶РµРЅ Р±С‹С‚СЊ `/opt/visiomuson/app/backend/dist/backend/src/index.js`.

2. `ERR_MODULE_NOT_FOUND @shared/...` РїСЂРё Р·Р°РїСѓСЃРєРµ `node dist`  
РџСЂРёС‡РёРЅР°: alias РЅРµ РїРµСЂРµРїРёСЃР°РЅ РїРѕСЃР»Рµ `tsc`.  
Р¤РёРєСЃ: `tsc-alias` РІ build (`tsc && tsc-alias`).

3. `Cannot find package 'tsx'` / РѕС€РёР±РєРё РёР· `~/.npm/_npx/...`  
РџСЂРёС‡РёРЅР°: Р·Р°РїСѓСЃРє С‡РµСЂРµР· `npm exec/npx` РІ systemd + Р±РёС‚С‹Р№ РєСЌС€.  
Р¤РёРєСЃ: РІ РїСЂРѕРґРµ РЅРµ РёСЃРїРѕР»СЊР·РѕРІР°С‚СЊ `tsx` СЃРµСЂРІРёСЃРѕРј; Р·Р°РїСѓСЃРєР°С‚СЊ `node dist`.

4. `readiness: ffmpeg ENOENT`  
Р¤РёРєСЃ:
```bash
sudo apt install -y ffmpeg
sudo systemctl restart visiomuson-web@deploy visiomuson-worker@deploy
```

5. РќР° `/` JSON `Route GET:/ not found`  
РџСЂРёС‡РёРЅР°: Nginx РїСЂРѕРєСЃРёСЂРѕРІР°Р» РІСЃС‘ РІ backend, Р° С„СЂРѕРЅС‚ РЅРµ РѕС‚РґР°РІР°Р»СЃСЏ.  
Р¤РёРєСЃ: Nginx `root frontend/dist`, `/api` РѕС‚РґРµР»СЊРЅРѕ РїСЂРѕРєСЃРёСЂРѕРІР°С‚СЊ.

6. `502 Bad Gateway` СЃСЂР°Р·Сѓ РїРѕСЃР»Рµ `restart`  
РџСЂРёС‡РёРЅР°: backend РµС‰Рµ РЅРµ РїРѕРґРЅСЏР»СЃСЏ.  
Р¤РёРєСЃ: РїРѕРґРѕР¶РґР°С‚СЊ 2-3 СЃРµРє, РїСЂРѕРІРµСЂРёС‚СЊ `journalctl` Рё `curl 127.0.0.1:43119/api/health`.

---

## 11. РџРѕР»РµР·РЅС‹Рµ РєРѕРјР°РЅРґС‹ РґРёР°РіРЅРѕСЃС‚РёРєРё

```bash
sudo systemctl status visiomuson-web@deploy --no-pager -l
sudo systemctl status visiomuson-worker@deploy --no-pager -l
sudo journalctl -u visiomuson-web@deploy -n 200 --no-pager
sudo journalctl -u visiomuson-worker@deploy -n 200 --no-pager

curl -sS https://visiomuson.com/api/readiness
curl -sS http://127.0.0.1:43119/api/readiness
```
