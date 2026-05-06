# Deploy/Rollback Minimum (solo-friendly)

РћР±РЅРѕРІР»РµРЅРѕ: 2026-04-13

Р¦РµР»СЊ: Р·Р°С„РёРєСЃРёСЂРѕРІР°С‚СЊ РѕРґРёРЅ СЂР°Р±РѕС‡РёР№ СЃС†РµРЅР°СЂРёР№ РґРµРїР»РѕСЏ Рё РѕС‚РєР°С‚Р°, РєРѕС‚РѕСЂС‹Р№ СЂРµР°Р»СЊРЅРѕ
РїСЂРѕРіРѕРЅСЏРµС‚СЃСЏ Рё СЃС‡РёС‚Р°РµС‚СЃСЏ Р·Р°РєСЂС‹С‚С‹Рј РїСѓРЅРєС‚РѕРј РґР»СЏ production minimum.

## 1) РџСЂРµРґСѓСЃР»РѕРІРёСЏ

1. Р•СЃС‚СЊ СЃРІРµР¶РёР№ backup `db + uploads` (С‡РµСЂРµР· Р°РґРјРёРЅ-РєРЅРѕРїРєСѓ).
2. РќР° СЃРµСЂРІРµСЂРµ РЅР°СЃС‚СЂРѕРµРЅС‹ СЃРµСЂРІРёСЃС‹:
   - `visiomuson-web`
   - `visiomuson-worker`

## 2) Deploy (С„РёРєСЃРёСЂРѕРІР°РЅРЅС‹Р№ РїРѕСЂСЏРґРѕРє)

РџРѕСЂСЏРґРѕРє РѕР±СЏР·Р°С‚РµР»РµРЅ:
`build -> migrate -> restart web -> restart worker -> smoke`

РљРѕРјР°РЅРґС‹:

```bash
# 1) build
npm run build:all

# 2) migrate
npm --prefix backend run migrate

# 3) restart web
sudo systemctl restart visiomuson-web

# 4) restart worker
sudo systemctl restart visiomuson-worker

# 5) smoke
curl -f http://127.0.0.1:43119/api/health
curl -f http://127.0.0.1:43119/api/readiness
```

Р•СЃР»Рё Р»СЋР±РѕР№ С€Р°Рі СѓРїР°Р»: deploy СЃС‡РёС‚Р°РµС‚СЃСЏ `FAIL`, РїРµСЂРµС…РѕРґ Рє rollback.

## 3) Rollback (С„РёРєСЃРёСЂРѕРІР°РЅРЅС‹Р№ РїРѕСЂСЏРґРѕРє)

РџРѕСЂСЏРґРѕРє РѕР±СЏР·Р°С‚РµР»РµРЅ:
`stop -> restore db/uploads -> start -> smoke`

РљРѕРјР°РЅРґС‹:

```bash
# 1) stop
sudo systemctl stop visiomuson-worker
sudo systemctl stop visiomuson-web

# 2) restore db/uploads
cp /opt/visiomuson/data/backups/<backup-id>/db.sqlite /opt/visiomuson/data/db.sqlite
rsync -a --delete /opt/visiomuson/data/backups/<backup-id>/uploads/ /opt/visiomuson/data/uploads/

# 3) start
sudo systemctl start visiomuson-web
sudo systemctl start visiomuson-worker

# 4) smoke
curl -f http://127.0.0.1:43119/api/health
curl -f http://127.0.0.1:43119/api/readiness
```

Р•СЃР»Рё smoke РїРѕСЃР»Рµ rollback РЅРµ РїСЂРѕС…РѕРґРёС‚: РёРЅС†РёРґРµРЅС‚ `P1`, СЃРµСЂРІРёСЃ РІ degraded state.

## 4) Rehearsal (РѕР±СЏР·Р°С‚РµР»СЊРЅР°СЏ РїСЂР°РєС‚РёРєР°)

РќСѓР¶РЅРѕ РѕРґРёРЅ СЂР°Р· СЂРµР°Р»СЊРЅРѕ РїСЂРѕРіРЅР°С‚СЊ РѕР±Р° СЃС†РµРЅР°СЂРёСЏ:

1. Deploy rehearsal: `PASS/FAIL`
2. Rollback rehearsal: `PASS/FAIL`
3. Р—Р°С„РёРєСЃРёСЂРѕРІР°С‚СЊ РґР°С‚Сѓ Рё РёСЃРїРѕР»РЅРёС‚РµР»СЏ

## 5) Definition of Done

РџСѓРЅРєС‚ `РћРґРёРЅ СЂР°Р±РѕС‡РёР№ deploy/rollback СЃС†РµРЅР°СЂРёР№` Р·Р°РєСЂС‹С‚, РµСЃР»Рё:

1. Р•СЃС‚СЊ СЌС‚РѕС‚ РґРѕРєСѓРјРµРЅС‚ СЃ Р±СѓРєРІР°Р»СЊРЅС‹РјРё РєРѕРјР°РЅРґР°РјРё.
2. Р•СЃС‚СЊ Р·Р°РїРёСЃСЊ Рѕ СЂРµР°Р»СЊРЅРѕРј РїСЂРѕРіРѕРЅРµ deploy Рё rollback.
3. РџРѕСЃР»РµРґРЅРёР№ rehearsal РЅРµ СЃС‚Р°СЂС€Рµ 31 РґРЅСЏ.

## 6) РЁР°Р±Р»РѕРЅ РѕС‚С‡РµС‚Р°

```md
# Deploy/Rollback Rehearsal Report

- Р”Р°С‚Р°: YYYY-MM-DD
- РСЃРїРѕР»РЅРёС‚РµР»СЊ: <РёРјСЏ>
- РҐРѕСЃС‚: <server>
- Backup id: <backup-id>

## Deploy
- Р РµР·СѓР»СЊС‚Р°С‚: PASS/FAIL
- РџСЂРёРјРµС‡Р°РЅРёСЏ: <РєСЂР°С‚РєРѕ>

## Rollback
- Р РµР·СѓР»СЊС‚Р°С‚: PASS/FAIL
- РџСЂРёРјРµС‡Р°РЅРёСЏ: <РєСЂР°С‚РєРѕ>

## РС‚РѕРі
- РЎС‚Р°С‚СѓСЃ: PASS/FAIL
- РЎР»РµРґСѓСЋС‰РёР№ РєРѕРЅС‚СЂРѕР»СЊ РґРѕ: YYYY-MM-DD
```
