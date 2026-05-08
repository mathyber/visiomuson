# Visiomuson: новый сервер с нуля, prod+test, GitHub deploy и перенос данных

Обновлено: 2026-05-08

Этот runbook рассчитан на новый VPS, где уже могли остаться битые попытки установки. Поэтому сначала всё, что относится к Visiomuson на новом сервере, удаляется, а затем окружение поднимается заново.

Что получится в конце:

1. `prod` на `https://visiomuson.com`.
2. `test` на `https://test.visiomuson.com`.
3. Оба окружения деплоятся из GitHub.
4. `prod` восстанавливается из админского бэкапа, созданного во вкладке «Бэкапы».
5. Старые server-render артефакты (`outputs`, worker, ffmpeg-настройки) не переносятся и не настраиваются.

Важно: секреты из старого `.env`, которые уже были отправлены в чат или куда-то вставлялись руками, считаются скомпрометированными. После запуска нужно заменить `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` и `SMTP_PASS`.

## 0. Принятые значения

```text
repo:          git@github.com:mathyber/visiomuson.git
prod app:      /opt/visiomuson/prod/app
prod data:     /opt/visiomuson/prod/data
test app:      /opt/visiomuson/test/app
test data:     /opt/visiomuson/test/data
prod port:     43119
test port:     43129
prod domain:   visiomuson.com
test domain:   test.visiomuson.com
deploy user:   deploy
prod branch:   main
test branch:   main
```

Если для test нужна отдельная ветка, ниже замени `TEST_BRANCH=main` на нужное имя.

## 1. Очистить новый сервер

Выполнять только на новом VPS. Эти команды удаляют текущую установку Visiomuson на новом сервере.

```bash
sudo systemctl stop visiomuson-prod.service 2>/dev/null || true
sudo systemctl stop visiomuson-test.service 2>/dev/null || true
sudo systemctl disable visiomuson-prod.service 2>/dev/null || true
sudo systemctl disable visiomuson-test.service 2>/dev/null || true
sudo rm -f /etc/systemd/system/visiomuson-prod.service
sudo rm -f /etc/systemd/system/visiomuson-test.service
sudo systemctl daemon-reload
```

```bash
sudo rm -f /etc/nginx/sites-enabled/visiomuson.conf
sudo rm -f /etc/nginx/sites-available/visiomuson.conf
sudo nginx -t 2>/dev/null && sudo systemctl reload nginx || true
```

```bash
sudo rm -rf /opt/visiomuson
sudo rm -rf /tmp/visiomuson-restore
```

Убрать конфликтующие старые node-пакеты:

```bash
sudo apt remove -y libnode-dev nodejs npm || true
sudo apt autoremove -y
sudo rm -f /usr/bin/node /usr/bin/npm /usr/local/bin/node /usr/local/bin/npm
sudo apt clean
```

## 2. Установить системные пакеты и Node 20

```bash
sudo apt update
sudo apt upgrade -y
sudo apt install -y git curl ca-certificates gnupg nginx certbot python3-certbot-nginx sqlite3 rsync ufw build-essential unzip
```

```bash
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt update
sudo apt install -y nodejs
```

Проверка:

```bash
node -v
npm -v
which node
which npm
```

Должен быть Node `v20.x`. Если снова всплывает конфликт `libnode-dev`, вернись к разделу 1 и повтори удаление старых node-пакетов.

## 3. Firewall

```bash
sudo ufw allow OpenSSH
sudo ufw allow 'Nginx Full'
sudo ufw --force enable
sudo ufw status
```

## 4. Пользователь и папки

```bash
id deploy || sudo adduser --disabled-password --gecos "" deploy
sudo usermod -aG sudo deploy
```

```bash
sudo mkdir -p /opt/visiomuson/{prod,test}/{app,data/uploads,data/backups}
sudo mkdir -p /opt/visiomuson/bin
sudo chown -R deploy:deploy /opt/visiomuson
```

Дальше работать под `deploy`:

```bash
sudo -iu deploy
```

## 5. GitHub доступ через SSH

Пароль GitHub для `git clone` не работает. На сервере нужен SSH deploy key.

Под `deploy`:

```bash
ssh-keygen -t ed25519 -C "deploy@visiomuson" -N "" -f ~/.ssh/id_ed25519
cat ~/.ssh/id_ed25519.pub
```

Добавить публичный ключ в GitHub:

1. Открыть репозиторий `mathyber/visiomuson`.
2. `Settings -> Deploy keys -> Add deploy key`.
3. Вставить ключ из `cat ~/.ssh/id_ed25519.pub`.
4. Read-only достаточно для deploy.

Проверка:

```bash
ssh -T git@github.com
```

Нормально, если GitHub ответит, что shell access не предоставляется. Главное, чтобы не было `Permission denied`.

## 6. Склонировать код

Под `deploy`:

```bash
PROD_BRANCH=main
TEST_BRANCH=main
REPO=git@github.com:mathyber/visiomuson.git
```

```bash
cd /opt/visiomuson/prod/app
git init
git remote add origin "$REPO"
git fetch origin
git checkout -B "$PROD_BRANCH" "origin/$PROD_BRANCH"
```

```bash
cd /opt/visiomuson/test/app
git init
git remote add origin "$REPO"
git fetch origin
git checkout -B "$TEST_BRANCH" "origin/$TEST_BRANCH"
```

Проверить, что код реально появился:

```bash
cd /opt/visiomuson/prod/app
git remote -v
git branch --show-current
git log -1 --oneline
ls -lah
```

```bash
cd /opt/visiomuson/test/app
git remote -v
git branch --show-current
git log -1 --oneline
ls -lah
```

## 7. Создать `.env` для prod

Старый сервер использовал:

```text
UPLOADS_DIR=/opt/visiomuson/data/uploads
OUTPUTS_DIR=/opt/visiomuson/data/outputs
DB_PATH=/opt/visiomuson/data/db.sqlite
```

На новом сервере пути должны быть разнесены по окружениям:

```text
prod uploads: /opt/visiomuson/prod/data/uploads
prod db:      /opt/visiomuson/prod/data/db.sqlite
test uploads: /opt/visiomuson/test/data/uploads
test db:      /opt/visiomuson/test/data/db.sqlite
```

В новом `.env` не добавлять:

```text
OUTPUTS_DIR
FFMPEG_PATH
RENDER_WORKER_CONCURRENCY
MAX_RENDER_*
MAX_QUEUED_RENDER_JOBS_PER_USER
MAX_PROCESSING_RENDER_JOBS_PER_USER
```

Создать prod `.env`:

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
ADMIN_BACKUP_DIR=/opt/visiomuson/prod/data/backups

MAX_PROJECTS_PER_USER=100
MAX_STORAGE_BYTES_PER_USER=21474836480

SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_REQUIRE_TLS=true
SMTP_USER=resend
SMTP_PASS=CHANGE_ME_RESEND_API_KEY
SMTP_FROM=visiomuson <noreply@mail.visiomuson.com>

ALERTS_ENABLED=true
ALERTS_POLL_MS=60000
ALERTS_COOLDOWN_MS=900000
ALERTS_QUEUE_STUCK_MS=600000
ALERTS_PROCESSING_STUCK_MS=1800000
```

Сгенерировать JWT-секреты:

```bash
openssl rand -hex 48
openssl rand -hex 48
```

Подставить оба значения в `JWT_ACCESS_SECRET` и `JWT_REFRESH_SECRET`.

## 8. Создать `.env` для test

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
ADMIN_BACKUP_DIR=/opt/visiomuson/test/data/backups

MAX_PROJECTS_PER_USER=100
MAX_STORAGE_BYTES_PER_USER=21474836480

SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_REQUIRE_TLS=true
SMTP_USER=resend
SMTP_PASS=CHANGE_ME_TEST_RESEND_API_KEY
SMTP_FROM=visiomuson <noreply@mail.visiomuson.com>

ALERTS_ENABLED=false
ALERTS_POLL_MS=60000
ALERTS_COOLDOWN_MS=900000
ALERTS_QUEUE_STUCK_MS=600000
ALERTS_PROCESSING_STUCK_MS=1800000
```

Сгенерировать отдельные JWT-секреты для test:

```bash
openssl rand -hex 48
openssl rand -hex 48
```

## 9. Установить зависимости и собрать

Prod:

```bash
cd /opt/visiomuson/prod/app
rm -rf node_modules frontend/node_modules backend/node_modules
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
```

Test:

```bash
cd /opt/visiomuson/test/app
rm -rf node_modules frontend/node_modules backend/node_modules
npm ci
npm --prefix frontend ci
npm --prefix backend ci --include=dev
npm --prefix frontend run build
npm --prefix backend run build
```

Проверка артефактов:

```bash
ls -lah /opt/visiomuson/prod/app/frontend/dist
ls -lah /opt/visiomuson/prod/app/backend/dist/backend/src/index.js
ls -lah /opt/visiomuson/test/app/frontend/dist
ls -lah /opt/visiomuson/test/app/backend/dist/backend/src/index.js
```

## 10. Восстановить prod из админ-бэкапа

Использовать бэкап, созданный старой админкой во вкладке «Бэкапы». Он должен содержать SQLite БД и `uploads`.

Создать рабочую папку:

```bash
mkdir -p /tmp/visiomuson-restore
```

Положить архив бэкапа в:

```text
/tmp/visiomuson-restore/backup.zip
```

Распаковать:

```bash
cd /tmp/visiomuson-restore
unzip -o backup.zip
find /tmp/visiomuson-restore -maxdepth 3 -type f | sort | head -100
find /tmp/visiomuson-restore -maxdepth 3 -type d | sort | head -100
```

Найти БД и uploads:

```bash
find /tmp/visiomuson-restore -type f -name "*.sqlite" -o -name "db.sqlite"
find /tmp/visiomuson-restore -type d -name "uploads"
```

Дальше подставить реальные найденные пути:

```bash
RESTORE_DB=/tmp/visiomuson-restore/PATH_TO/db.sqlite
RESTORE_UPLOADS=/tmp/visiomuson-restore/PATH_TO/uploads
```

Восстановить:

```bash
cp "$RESTORE_DB" /opt/visiomuson/prod/data/db.sqlite
rsync -av --delete "$RESTORE_UPLOADS"/ /opt/visiomuson/prod/data/uploads/
sudo chown -R deploy:deploy /opt/visiomuson/prod/data
```

Проверить:

```bash
ls -lah /opt/visiomuson/prod/data/db.sqlite
du -sh /opt/visiomuson/prod/data/uploads
sqlite3 /opt/visiomuson/prod/data/db.sqlite "pragma integrity_check;"
```

Если вывод `ok`, БД читается.

## 11. Миграции БД

Prod:

```bash
cd /opt/visiomuson/prod/app
npm --prefix backend run migrate
```

Test:

```bash
cd /opt/visiomuson/test/app
npm --prefix backend run migrate
```

## 12. Systemd

Выйти из `deploy`, если сейчас внутри него:

```bash
exit
```

Создать prod service:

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

Создать test service:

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

Запустить:

```bash
sudo systemctl daemon-reload
sudo systemctl enable --now visiomuson-prod.service
sudo systemctl enable --now visiomuson-test.service
```

Проверить:

```bash
sudo systemctl status visiomuson-prod.service --no-pager -l
sudo systemctl status visiomuson-test.service --no-pager -l
curl -fsS http://127.0.0.1:43119/api/health
curl -fsS http://127.0.0.1:43129/api/health
curl -fsS http://127.0.0.1:43119/api/readiness
curl -fsS http://127.0.0.1:43129/api/readiness
```

## 13. Nginx

Создать конфиг:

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

Активировать:

```bash
sudo ln -sf /etc/nginx/sites-available/visiomuson.conf /etc/nginx/sites-enabled/visiomuson.conf
sudo nginx -t
sudo systemctl enable --now nginx
sudo systemctl reload nginx
```

## 14. SSL

DNS `A`-записи должны указывать на новый сервер:

```text
visiomuson.com       -> NEW_SERVER_IP
www.visiomuson.com   -> NEW_SERVER_IP
test.visiomuson.com  -> NEW_SERVER_IP
```

Выпустить сертификаты:

```bash
sudo certbot --nginx -d visiomuson.com -d www.visiomuson.com --redirect -m YOUR_EMAIL --agree-tos -n
sudo certbot --nginx -d test.visiomuson.com --redirect -m YOUR_EMAIL --agree-tos -n
```

Проверить:

```bash
curl -fsS https://visiomuson.com/api/health
curl -fsS https://test.visiomuson.com/api/health
curl -fsS https://visiomuson.com/api/readiness
curl -fsS https://test.visiomuson.com/api/readiness
```

## 15. Deploy-скрипты из GitHub

Вернуться под `deploy`:

```bash
sudo -iu deploy
```

Prod deploy:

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

Test deploy:

```bash
nano /opt/visiomuson/bin/deploy-test.sh
```

Содержимое:

```bash
#!/usr/bin/env bash
set -euo pipefail

APP_DIR="/opt/visiomuson/test/app"
SERVICE="visiomuson-test.service"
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
curl -fsS http://127.0.0.1:43129/api/readiness >/dev/null
echo "Test deploy OK"
```

Права:

```bash
chmod +x /opt/visiomuson/bin/deploy-prod.sh
chmod +x /opt/visiomuson/bin/deploy-test.sh
```

Разрешить `deploy` перезапускать только эти сервисы без пароля:

```bash
exit
sudo tee /etc/sudoers.d/visiomuson-deploy >/dev/null << 'EOF'
deploy ALL=(ALL) NOPASSWD: /usr/bin/systemctl restart visiomuson-prod.service, /usr/bin/systemctl restart visiomuson-test.service, /bin/systemctl restart visiomuson-prod.service, /bin/systemctl restart visiomuson-test.service
EOF
sudo chmod 440 /etc/sudoers.d/visiomuson-deploy
sudo visudo -cf /etc/sudoers.d/visiomuson-deploy
```

Проверить, что GitHub Actions сможет перезапустить сервис без интерактивного пароля:

```bash
sudo -iu deploy
sudo -n systemctl restart visiomuson-test.service
```

Если команда просит пароль или пишет `a terminal is required`, значит sudoers не применился или указан не тот путь до `systemctl`. Проверить путь:

```bash
which systemctl
```

Проверка deploy:

```bash
sudo -iu deploy
/opt/visiomuson/bin/deploy-test.sh
```

Prod запускать после проверки test:

```bash
/opt/visiomuson/bin/deploy-prod.sh
```

## 16. GitHub Actions deploy

В репозитории есть workflow:

```text
.github/workflows/deploy.yml
```

Логика:

1. После успешного `CI` на ветке `main` автоматически запускается deploy на `test`.
2. `prod` запускается вручную через `Actions -> Deploy -> Run workflow -> target: prod`.
3. Ручной deploy на `test` тоже доступен через `target: test`.

### 16.1. SSH-ключ для GitHub Actions

На новом сервере создать отдельный ключ под пользователем `deploy`:

```bash
sudo -iu deploy
ssh-keygen -t ed25519 -C "github-actions@visiomuson" -N "" -f ~/.ssh/github_actions_deploy
cat ~/.ssh/github_actions_deploy.pub >> ~/.ssh/authorized_keys
chmod 700 ~/.ssh
chmod 600 ~/.ssh/authorized_keys
cat ~/.ssh/github_actions_deploy
```

Приватный ключ из последней команды добавить в GitHub Secret `DEPLOY_SSH_KEY`.

### 16.2. Secrets в GitHub

В GitHub открыть:

```text
Repository -> Settings -> Secrets and variables -> Actions -> New repository secret
```

Добавить:

```text
DEPLOY_HOST=NEW_SERVER_IP
DEPLOY_USER=deploy
DEPLOY_PORT=22
DEPLOY_SSH_KEY=<private key from ~/.ssh/github_actions_deploy>
DEPLOY_SSH_PASSPHRASE=
```

Если у ключа нет passphrase, `DEPLOY_SSH_PASSPHRASE` можно оставить пустым secret или не создавать. Если action начнёт ругаться на отсутствие секрета, создай его пустым значением.

### 16.3. Environments в GitHub

Создать environments:

```text
Repository -> Settings -> Environments
```

1. `test` - без обязательного approval.
2. `production` - желательно включить Required reviewers, чтобы prod нельзя было случайно выкатить одним кликом.

### 16.4. Проверка

Сначала проверить с сервера:

```bash
sudo -iu deploy
/opt/visiomuson/bin/deploy-test.sh
```

Потом проверить из GitHub:

1. Открыть `Actions`.
2. Выбрать `Deploy`.
3. `Run workflow`.
4. `target: test`.

Если `test` прошёл, запустить:

```text
target: prod
```

## 17. Диагностика

Проверить Node:

```bash
node -v
npm -v
which node
which npm
```

Проверить Git:

```bash
cd /opt/visiomuson/prod/app
git remote -v
git branch --show-current
git log -1 --oneline
```

Логи:

```bash
sudo journalctl -u visiomuson-prod.service -n 200 --no-pager
sudo journalctl -u visiomuson-test.service -n 200 --no-pager
```

Порты:

```bash
ss -ltnp | grep -E '43119|43129|:80|:443'
```

БД:

```bash
sqlite3 /opt/visiomuson/prod/data/db.sqlite ".tables"
sqlite3 /opt/visiomuson/prod/data/db.sqlite "pragma integrity_check;"
```

Размеры:

```bash
du -sh /opt/visiomuson/prod/data
du -sh /opt/visiomuson/prod/data/uploads
du -sh /opt/visiomuson/test/data
```

## 18. Финальный чеклист

Перед тем как считать переезд завершенным:

1. `node -v` показывает Node 20.
2. `prod` и `test` код подтянуты из GitHub.
3. `frontend/dist` существует в обоих окружениях.
4. `backend/dist/backend/src/index.js` существует в обоих окружениях.
5. `prod` восстановлен из свежего админ-бэкапа.
6. `prod` БД проходит `pragma integrity_check;` со значением `ok`.
7. `uploads` восстановлены в `/opt/visiomuson/prod/data/uploads`.
8. `outputs` не переносились.
9. `curl http://127.0.0.1:43119/api/readiness` проходит.
10. `curl http://127.0.0.1:43129/api/readiness` проходит.
11. `https://visiomuson.com/api/readiness` проходит после DNS/SSL.
12. `https://test.visiomuson.com/api/readiness` проходит после DNS/SSL.
13. В браузере проверены логин, список проектов, открытие проекта и наличие загруженных файлов.
14. Старые засвеченные JWT/SMTP-секреты заменены.
