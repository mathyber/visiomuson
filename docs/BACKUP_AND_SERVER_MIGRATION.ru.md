# Visiomuson: Р‘Р”, Р±СЌРєР°РїС‹ Рё РїРµСЂРµРµР·Рґ РЅР° РЅРѕРІС‹Р№ СЃРµСЂРІРµСЂ

РћР±РЅРѕРІР»РµРЅРѕ: 2026-04-08

Р­С‚РѕС‚ РґРѕРєСѓРјРµРЅС‚ РѕРїРёСЃС‹РІР°РµС‚:

1. Р§С‚Рѕ РёРјРµРЅРЅРѕ РЅСѓР¶РЅРѕ Р±СЌРєР°РїРёС‚СЊ РІ С‚РµРєСѓС‰РµР№ Р°СЂС…РёС‚РµРєС‚СѓСЂРµ.
2. РљР°Рє РЅР°СЃС‚СЂРѕРёС‚СЊ СЂРµРіСѓР»СЏСЂРЅС‹Рµ Р±СЌРєР°РїС‹.
3. РљР°Рє РІРѕСЃСЃС‚Р°РЅРѕРІРёС‚СЊСЃСЏ РїРѕСЃР»Рµ СЃР±РѕСЏ.
4. РљР°Рє РїРµСЂРµРµС…Р°С‚СЊ РЅР° РЅРѕРІС‹Р№ СЃРµСЂРІРµСЂ СЃ РјРёРЅРёРјР°Р»СЊРЅС‹Рј РїСЂРѕСЃС‚РѕРµРј.

РЎРІСЏР·Р°РЅРЅР°СЏ РѕР±СЏР·Р°С‚РµР»СЊРЅР°СЏ РїРѕР»РёС‚РёРєР°:
- `docs/BACKUP_RETENTION_AND_RESTORE_DRILL.ru.md` (С„РёРєСЃРёСЂРѕРІР°РЅРЅС‹Р№ retention + monthly restore drill).

## 1. Р“РґРµ Р»РµР¶Р°С‚ РґР°РЅРЅС‹Рµ РїСЂРѕРµРєС‚Р°

РЎРѕСЃС‚РѕСЏРЅРёРµ РїСЂРёР»РѕР¶РµРЅРёСЏ С…СЂР°РЅРёС‚СЃСЏ РІ С‚СЂРµС… РјРµСЃС‚Р°С…:

1. `DB_PATH` (SQLite Р‘Р”), РѕР±С‹С‡РЅРѕ:
   - `/opt/visiomuson/data/db.sqlite`
2. `UPLOADS_DIR` (РёСЃС…РѕРґРЅС‹Рµ РїРѕР»СЊР·РѕРІР°С‚РµР»СЊСЃРєРёРµ С„Р°Р№Р»С‹):
   - `/opt/visiomuson/data/uploads`
   - `/opt/visiomuson/data/outputs`

Р’Р°Р¶РЅРѕ:

1. Р‘СЌРєР°Рї С‚РѕР»СЊРєРѕ Р‘Р” РЅРµРґРѕСЃС‚Р°С‚РѕС‡РµРЅ: РїРѕС‚РµСЂСЏСЋС‚СЃСЏ Р·Р°РіСЂСѓР¶РµРЅРЅС‹Рµ С„Р°Р№Р»С‹.

## 2. Р РµРєРѕРјРµРЅРґСѓРµРјР°СЏ СЃС‚СЂР°С‚РµРіРёСЏ Р±СЌРєР°РїРѕРІ

## 2.1 РњРёРЅРёРјР°Р»СЊРЅС‹Р№ СЂР°Р±РѕС‡РёР№ РІР°СЂРёР°РЅС‚

1. Р•Р¶РµРґРЅРµРІРЅРѕ: backup SQLite.
2. Р•Р¶РµРґРЅРµРІРЅРѕ: Р°СЂС…РёРІ `uploads`.
3. `outputs` РЅРµ Р±СЌРєР°РїРёС‚СЊ (РёР»Рё Р±СЌРєР°РїРёС‚СЊ С‚РѕР»СЊРєРѕ РїСЂРё РЅРµРѕР±С…РѕРґРёРјРѕСЃС‚Рё).
4. РҐСЂР°РЅРёС‚СЊ РєРѕРїРёРё РІРЅРµ С‚РµРєСѓС‰РµРіРѕ СЃРµСЂРІРµСЂР° (S3/РґСЂСѓРіРѕР№ VPS).

## 2.2 Р РµС‚РµРЅС€РЅ

1. Р”РµСЂР¶Р°С‚СЊ РјРёРЅРёРјСѓРј 7 РґРЅРµР№ Р»РѕРєР°Р»СЊРЅРѕ.
2. Р”РµСЂР¶Р°С‚СЊ 14-30 РґРЅРµР№ РІ СѓРґР°Р»РµРЅРЅРѕРј С…СЂР°РЅРёР»РёС‰Рµ.

## 3. РЎРєСЂРёРїС‚ РїРѕР»РЅРѕРіРѕ Р±СЌРєР°РїР°

РЎРѕР·РґР°Р№С‚Рµ С„Р°Р№Р» `/opt/visiomuson/bin/backup-all.sh`:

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

# 1) РљРѕРЅСЃРёСЃС‚РµРЅС‚РЅС‹Р№ Р±СЌРєР°Рї SQLite
sqlite3 "$DB_SRC" ".backup '$DB_BKP'"

# 2) Р‘СЌРєР°Рї uploads (РѕР±СЏР·Р°С‚РµР»РµРЅ)
tar -czf "$UPL_BKP" -C "$DATA" uploads

# 3) Р‘СЌРєР°Рї outputs (РѕРїС†РёРѕРЅР°Р»СЊРЅРѕ: Р·Р°РєРѕРјРјРµРЅС‚РёСЂСѓР№С‚Рµ, РµСЃР»Рё РЅРµ РЅСѓР¶РµРЅ)
tar -czf "$OUT_BKP" -C "$DATA" outputs || true

# 4) РћС‡РёСЃС‚РєР° СЃС‚Р°СЂС‹С… Р»РѕРєР°Р»СЊРЅС‹С… РєРѕРїРёР№ (7 РґРЅРµР№)
find "$BKP" -type f -name "db_*.sqlite" -mtime +7 -delete
find "$BKP" -type f -name "uploads_*.tar.gz" -mtime +7 -delete
find "$BKP" -type f -name "outputs_*.tar.gz" -mtime +7 -delete

echo "[backup] done"
```

РЎРґРµР»Р°Р№С‚Рµ РёСЃРїРѕР»РЅСЏРµРјС‹Рј:

```bash
chmod +x /opt/visiomuson/bin/backup-all.sh
```

## 4. РџР»Р°РЅРёСЂРѕРІС‰РёРє (cron)

Р—Р°РїСѓСЃРє РєР°Р¶РґС‹Р№ РґРµРЅСЊ РІ 03:30:

```bash
(crontab -l 2>/dev/null; echo "30 3 * * * /opt/visiomuson/bin/backup-all.sh >> /opt/visiomuson/data/backups/backup.log 2>&1") | crontab -
```

РџСЂРѕРІРµСЂРєР°:

```bash
crontab -l
tail -n 100 /opt/visiomuson/data/backups/backup.log
ls -lah /opt/visiomuson/data/backups
```

## 5. РљСѓРґР° РІС‹РіСЂСѓР¶Р°С‚СЊ Р±СЌРєР°РїС‹

Р›РѕРєР°Р»СЊРЅС‹Рµ Р±СЌРєР°РїС‹ РїРѕР»РµР·РЅС‹, РЅРѕ РЅРµ СЃРїР°СЃСѓС‚ РїСЂРё РїРѕС‚РµСЂРµ РґРёСЃРєР° СЃРµСЂРІРµСЂР°.

Р РµРєРѕРјРµРЅРґСѓРµС‚СЃСЏ:

1. Р’С‹РіСЂСѓР¶Р°С‚СЊ РІ S3-СЃРѕРІРјРµСЃС‚РёРјРѕРµ С…СЂР°РЅРёР»РёС‰Рµ.
2. Р›РёР±Рѕ РєРѕРїРёСЂРѕРІР°С‚СЊ РЅР° РІС‚РѕСЂРѕР№ VPS.

РџСЂРёРјРµСЂ РІС‹РіСЂСѓР·РєРё С‡РµСЂРµР· `rclone` (РїРѕСЃР»Рµ РЅР°СЃС‚СЂРѕР№РєРё remote):

```bash
rclone copy /opt/visiomuson/data/backups remote:visiomuson-backups --progress
```

## 6. Р’РѕСЃСЃС‚Р°РЅРѕРІР»РµРЅРёРµ РїРѕСЃР»Рµ Р°РІР°СЂРёРё (Disaster Recovery)

РџСЂРµРґРїРѕР»РѕР¶РёРј, РµСЃС‚СЊ:

1. `db_YYYY-mm-dd_HH-MM-SS.sqlite`
2. `uploads_YYYY-mm-dd_HH-MM-SS.tar.gz`
3. (РѕРїС†РёРѕРЅР°Р»СЊРЅРѕ) `outputs_...tar.gz`

РЁР°РіРё:

1. РћСЃС‚Р°РЅРѕРІРёС‚Рµ СЃРµСЂРІРёСЃС‹:

```bash
sudo systemctl stop visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

2. РџРѕРґРіРѕС‚РѕРІСЊС‚Рµ РєР°С‚Р°Р»РѕРіРё:

```bash
mkdir -p /opt/visiomuson/data/{uploads,outputs}
```

3. Р’РѕСЃСЃС‚Р°РЅРѕРІРёС‚Рµ Р‘Р”:

```bash
cp /path/to/db_YYYY-mm-dd_HH-MM-SS.sqlite /opt/visiomuson/data/db.sqlite
```

4. Р’РѕСЃСЃС‚Р°РЅРѕРІРёС‚Рµ uploads:

```bash
tar -xzf /path/to/uploads_YYYY-mm-dd_HH-MM-SS.tar.gz -C /opt/visiomuson/data
```

5. (РћРїС†РёРѕРЅР°Р»СЊРЅРѕ) РІРѕСЃСЃС‚Р°РЅРѕРІРёС‚Рµ outputs:

```bash
tar -xzf /path/to/outputs_YYYY-mm-dd_HH-MM-SS.tar.gz -C /opt/visiomuson/data || true
```

6. Р—Р°РїСѓСЃС‚РёС‚Рµ СЃРµСЂРІРёСЃС‹:

```bash
sudo systemctl start visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

7. РџСЂРѕРІРµСЂСЊС‚Рµ Р·РґРѕСЂРѕРІСЊРµ:

```bash
curl -fsS https://YOUR_DOMAIN/api/health
curl -fsS https://YOUR_DOMAIN/api/readiness
```

## 7. РџРµСЂРµРµР·Рґ РЅР° РЅРѕРІС‹Р№ СЃРµСЂРІРµСЂ (РјРёРЅРёРјР°Р»СЊРЅС‹Р№ РїСЂРѕСЃС‚РѕР№)

## 7.1 РћР±С‰Р°СЏ РёРґРµСЏ

1. РќРѕРІС‹Р№ СЃРµСЂРІРµСЂ РїРѕРґРЅРёРјР°РµС‚СЃСЏ Р·Р°СЂР°РЅРµРµ Рё РїРѕР»РЅРѕСЃС‚СЊСЋ РіРѕС‚РѕРІРёС‚СЃСЏ.
2. Р’ РјРѕРјРµРЅС‚ РїРµСЂРµРєР»СЋС‡РµРЅРёСЏ РґРµР»Р°РµС‚СЃСЏ РєРѕСЂРѕС‚РєРѕРµ РѕРєРЅРѕ "freeze writes" РЅР° СЃС‚Р°СЂРѕРј.
3. РљРѕРїРёСЂСѓСЋС‚СЃСЏ С„РёРЅР°Р»СЊРЅС‹Рµ РґР°РЅРЅС‹Рµ.
4. РќРѕРІС‹Р№ СЃРµСЂРІРµСЂ Р·Р°РїСѓСЃРєР°РµС‚СЃСЏ Рё РїСЂРѕС…РѕРґРёС‚ РїСЂРѕРІРµСЂРєРё.
5. DNS РїРµСЂРµРєР»СЋС‡Р°РµС‚СЃСЏ РЅР° РЅРѕРІС‹Р№ IP.

## 7.2 РџРѕРґРіРѕС‚РѕРІРєР° РЅРѕРІРѕРіРѕ СЃРµСЂРІРµСЂР° Р·Р°СЂР°РЅРµРµ

РќР° РЅРѕРІРѕРј СЃРµСЂРІРµСЂРµ Р·Р°СЂР°РЅРµРµ СЃРґРµР»Р°С‚СЊ:

1. Р’С‹РїРѕР»РЅРёС‚СЊ runbook РґРµРїР»РѕСЏ (`docs/ISHOSTING_DEPLOY_RUNBOOK.ru.md`).
2. РЎРєР»РѕРЅРёСЂРѕРІР°С‚СЊ РєРѕРґ, РїРѕСЃС‚Р°РІРёС‚СЊ Р·Р°РІРёСЃРёРјРѕСЃС‚Рё, СЃРѕР±СЂР°С‚СЊ РїСЂРѕРµРєС‚.
3. РџРѕРґРіРѕС‚РѕРІРёС‚СЊ С‚РѕС‚ Р¶Рµ `.env` (РёР»Рё СЌРєРІРёРІР°Р»РµРЅС‚).
4. РќР°СЃС‚СЂРѕРёС‚СЊ nginx/systemd, РЅРѕ РЅРµ РїРµСЂРµРєР»СЋС‡Р°С‚СЊ С‚СЂР°С„РёРє.

## 7.3 Р¤РёРЅР°Р»СЊРЅР°СЏ РјРёРіСЂР°С†РёСЏ (cutover)

РќР° СЃС‚Р°СЂРѕРј СЃРµСЂРІРµСЂРµ:

1. РћСЃС‚Р°РЅРѕРІРёС‚СЊ web + worker:

```bash
sudo systemctl stop visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

2. РЎРґРµР»Р°С‚СЊ С„РёРЅР°Р»СЊРЅС‹Р№ РєРѕРЅСЃРёСЃС‚РµРЅС‚РЅС‹Р№ snapshot:

```bash
sqlite3 /opt/visiomuson/data/db.sqlite ".backup '/opt/visiomuson/data/db_migrate.sqlite'"
tar -czf /opt/visiomuson/data/uploads_migrate.tar.gz -C /opt/visiomuson/data uploads
tar -czf /opt/visiomuson/data/outputs_migrate.tar.gz -C /opt/visiomuson/data outputs || true
```

3. РџРµСЂРµРґР°С‚СЊ С„Р°Р№Р»С‹ РЅР° РЅРѕРІС‹Р№ СЃРµСЂРІРµСЂ:

```bash
scp /opt/visiomuson/data/db_migrate.sqlite <USER>@<NEW_HOST>:/opt/visiomuson/data/db.sqlite
scp /opt/visiomuson/data/uploads_migrate.tar.gz <USER>@<NEW_HOST>:/opt/visiomuson/data/
scp /opt/visiomuson/data/outputs_migrate.tar.gz <USER>@<NEW_HOST>:/opt/visiomuson/data/ || true
```

РќР° РЅРѕРІРѕРј СЃРµСЂРІРµСЂРµ:

4. Р Р°СЃРїР°РєРѕРІР°С‚СЊ РґР°РЅРЅС‹Рµ:

```bash
tar -xzf /opt/visiomuson/data/uploads_migrate.tar.gz -C /opt/visiomuson/data
tar -xzf /opt/visiomuson/data/outputs_migrate.tar.gz -C /opt/visiomuson/data || true
```

5. РџСЂРѕРІРµСЂРёС‚СЊ РїСЂР°РІР°:

```bash
chown -R <DEPLOY_USER>:<DEPLOY_USER> /opt/visiomuson/data
```

6. Р—Р°РїСѓСЃС‚РёС‚СЊ СЃРµСЂРІРёСЃС‹:

```bash
sudo systemctl start visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

7. РџСЂРѕРІРµСЂРёС‚СЊ РіРѕС‚РѕРІРЅРѕСЃС‚СЊ:

```bash
curl -fsS https://NEW_DOMAIN_OR_IP/api/health
curl -fsS https://NEW_DOMAIN_OR_IP/api/readiness
```

8. РџРµСЂРµРєР»СЋС‡РёС‚СЊ DNS РЅР° РЅРѕРІС‹Р№ IP.

9. РЎС‚Р°СЂС‹Р№ СЃРµСЂРІРµСЂ РѕСЃС‚Р°РІРёС‚СЊ РІС‹РєР»СЋС‡РµРЅРЅС‹Рј РґР»СЏ Р·Р°РїРёСЃРё, РЅРѕ РґРѕСЃС‚СѓРїРЅС‹Рј 24-48 С‡Р°СЃРѕРІ РєР°Рє rollback-РІР°СЂРёР°РЅС‚.

## 8. Р‘С‹СЃС‚СЂС‹Р№ rollback РїСЂРё РЅРµСѓРґР°С‡РЅРѕРј РїРµСЂРµРµР·РґРµ

Р•СЃР»Рё РЅР° РЅРѕРІРѕРј СЃРµСЂРІРµСЂРµ РїСЂРѕР±Р»РµРјС‹:

1. Р’РµСЂРЅРёС‚Рµ DNS РЅР° СЃС‚Р°СЂС‹Р№ IP.
2. РќР° СЃС‚Р°СЂРѕРј СЃРµСЂРІРµСЂРµ Р·Р°РїСѓСЃС‚РёС‚Рµ СЃРµСЂРІРёСЃС‹:

```bash
sudo systemctl start visiomuson-web@<DEPLOY_USER> visiomuson-worker@<DEPLOY_USER>
```

3. РџСЂРѕРІРµСЂСЊС‚Рµ:

```bash
curl -fsS https://OLD_DOMAIN/api/readiness
```

## 9. РљРѕРЅС‚СЂРѕР»СЊРЅС‹Р№ С‡РµРєР»РёСЃС‚

РџРµСЂРµРґ РјРёРіСЂР°С†РёРµР№:

1. РџСЂРѕРІРµСЂРµРЅ РїРѕСЃР»РµРґРЅРёР№ СѓСЃРїРµС€РЅС‹Р№ backup.
2. РќР° РЅРѕРІРѕРј СЃРµСЂРІРµСЂРµ РїСЂРѕС…РѕРґСЏС‚ `health`/`readiness`.

РџРѕСЃР»Рµ РјРёРіСЂР°С†РёРё:

1. Р›РѕРіРёРЅ СЂР°Р±РѕС‚Р°РµС‚.
2. Р РµРЅРґРµСЂ СЃС‚Р°РІРёС‚СЃСЏ РІ РѕС‡РµСЂРµРґСЊ Рё Р·Р°РІРµСЂС€Р°РµС‚СЃСЏ.
3. РЎРєР°С‡РёРІР°РЅРёРµ РіРѕС‚РѕРІРѕРіРѕ СЂРµРЅРґРµСЂР° СЂР°Р±РѕС‚Р°РµС‚.
4. РћС€РёР±РѕРє РІ `journalctl` РЅРµС‚.
