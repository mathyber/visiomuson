# Р РѕР»Рё, Р‘Р°РЅС‹ Рё РђРґРјРёРЅ-РїР°РЅРµР»СЊ

> РђРєС‚СѓР°Р»СЊРЅРѕ РЅР° 2026-04-13.

## 1. Р‘Р°Р·РѕРІР°СЏ РјРѕРґРµР»СЊ СЂРѕР»РµР№

- `user` вЂ” РѕР±С‹С‡РЅС‹Р№ РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ.
- `admin` вЂ” Р°РґРјРёРЅРёСЃС‚СЂР°С‚РѕСЂ.

РџРѕР»СЏ РІ С‚Р°Р±Р»РёС†Рµ `users`:

- `role` (`user` | `admin`)
- `ban_permanent` (`0`/`1`)
- `banned_until` (`unix ms` РёР»Рё `null`)

РњРёРіСЂР°С†РёСЏ: `backend/migrations/0004_user_roles_and_bans.sql`.

## 2. Р›РѕРіРёРєР° Р±Р»РѕРєРёСЂРѕРІРѕРє (Р±Р°РЅРѕРІ)

Р‘Р°РЅ РїСЂРѕРІРµСЂСЏРµС‚СЃСЏ:

- РїСЂРё `POST /api/auth/login`
- РїСЂРё `POST /api/auth/refresh`
- РЅР° Р·Р°С‰РёС‰РµРЅРЅС‹С… СЂРѕСѓС‚РёРЅРіР°С… С‡РµСЂРµР· `authenticate`

РџРѕРІРµРґРµРЅРёРµ:

- РµСЃР»Рё `ban_permanent = 1`, РІС…РѕРґ Рё РґРѕСЃС‚СѓРї Р±Р»РѕРєРёСЂСѓСЋС‚СЃСЏ
- РµСЃР»Рё `banned_until > now`, РІС…РѕРґ Рё РґРѕСЃС‚СѓРї Р±Р»РѕРєРёСЂСѓСЋС‚СЃСЏ РґРѕ СЌС‚РѕР№ РґР°С‚С‹
- РµСЃР»Рё `banned_until <= now`, Р±Р°РЅ Р°РІС‚РѕРјР°С‚РёС‡РµСЃРєРё СЃРЅРёРјР°РµС‚СЃСЏ РїСЂРё РїСЂРѕРІРµСЂРєРµ

РўРµРєСЃС‚ РѕС€РёР±РєРё РґР»СЏ РєР»РёРµРЅС‚Р°:

- `РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ РґРѕ <РґР°С‚Р° UTC>`
- `РїРѕР»СЊР·РѕРІР°С‚РµР»СЊ Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ РЅР°РІСЃРµРіРґР°`

РљРѕРґ РѕС€РёР±РєРё: `USER_BANNED`.

## 3. РђРґРјРёРЅ-РїР°РЅРµР»СЊ РІ UI

Р”Р»СЏ СЂРѕР»Рё `admin` РІ `/app` РїРѕСЏРІР»СЏРµС‚СЃСЏ РІРєР»Р°РґРєР°:


Р’РѕР·РјРѕР¶РЅРѕСЃС‚Рё:

- РїСЂРѕСЃРјРѕС‚СЂ РІСЃРµС… РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№
- РІС‹РґР°С‚СЊ Р±Р°РЅ РЅР° N РјРёРЅСѓС‚
- РІС‹РґР°С‚СЊ Р±Р°РЅ РЅР°РІСЃРµРіРґР°
- СЃРЅСЏС‚СЊ Р±Р°РЅ
- СѓРґР°Р»РёС‚СЊ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
- СЂРµРґР°РєС‚РёСЂРѕРІР°С‚СЊ storage policy (`maxStorageBytesPerUser`, `warnAtPercent`) СЃ РёСЃС‚РѕСЂРёРµР№ Рё rollback
- РїСЂРё РІРІРѕРґРµ `maxStorageBytesPerUser` (РІ Р±Р°Р№С‚Р°С…) UI РїРѕРєР°Р·С‹РІР°РµС‚ РїСЂРµРѕР±СЂР°Р·РѕРІР°РЅРёРµ РІ GB Рё MB
- РїСѓР±Р»РёРєРѕРІР°С‚СЊ/СЃРЅРёРјР°С‚СЊ РїСЂРѕРµРєС‚С‹ РІ РїСѓР±Р»РёС‡РЅРѕРј demo-РєР°С‚Р°Р»РѕРіРµ `/demo-projects` С‡РµСЂРµР· РєРЅРѕРїРєСѓ `D+ / D-` РІ TopBar СЂРµРґР°РєС‚РѕСЂР°

РћРіСЂР°РЅРёС‡РµРЅРёСЏ Р±РµР·РѕРїР°СЃРЅРѕСЃС‚Рё:

- РЅРµР»СЊР·СЏ Р·Р°Р±Р°РЅРёС‚СЊ `admin`-РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
- РЅРµР»СЊР·СЏ СѓРґР°Р»РёС‚СЊ `admin`-РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
- РЅРµР»СЊР·СЏ СѓРґР°Р»РёС‚СЊ СЃР°РјРѕРіРѕ СЃРµР±СЏ РёР· Р°РґРјРёРЅ-РїР°РЅРµР»Рё

## 4. Admin API

РџСЂРµС„РёРєСЃ: `/api/admin/*` (С‚СЂРµР±СѓРµС‚ `authenticate + requireAdmin`).

- `GET /api/admin/users` вЂ” СЃРїРёСЃРѕРє РїРѕР»СЊР·РѕРІР°С‚РµР»РµР№
- `PATCH /api/admin/users/:userId/ban` вЂ” СѓРїСЂР°РІР»РµРЅРёРµ Р±Р°РЅРѕРј
  - `{ durationMinutes: number }` вЂ” РІСЂРµРјРµРЅРЅС‹Р№ Р±Р°РЅ
  - `{ permanent: true }` вЂ” РІРµС‡РЅС‹Р№ Р±Р°РЅ
  - `{ clear: true }` вЂ” СЃРЅСЏС‚СЊ Р±Р°РЅ
- `DELETE /api/admin/users/:userId` вЂ” СѓРґР°Р»РёС‚СЊ РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
- `POST /api/admin/render-policy/rollback` вЂ” РѕС‚РєР°С‚ Рє РѕРґРЅРѕР№ РёР· РїРѕСЃР»РµРґРЅРёС… РєРѕРЅС„РёРіСѓСЂР°С†РёР№ (`historyId`)
- `GET /api/admin/storage-policy` вЂ” РїРѕР»СѓС‡РёС‚СЊ С‚РµРєСѓС‰СѓСЋ storage policy + env caps + РёСЃС‚РѕСЂРёСЋ
- `PUT /api/admin/storage-policy` вЂ” СЃРѕС…СЂР°РЅРёС‚СЊ РёР·РјРµРЅС‘РЅРЅСѓСЋ storage policy (СЏРІРЅРѕ РїРѕ РєРЅРѕРїРєРµ Save)
- `POST /api/admin/storage-policy/rollback` вЂ” РѕС‚РєР°С‚ Рє РѕРґРЅРѕР№ РёР· РїРѕСЃР»РµРґРЅРёС… РєРѕРЅС„РёРіСѓСЂР°С†РёР№ (`historyId`)
- `POST /api/admin/users/:userId/storage/recalculate` вЂ” РїСЂРёРЅСѓРґРёС‚РµР»СЊРЅРѕ РїРµСЂРµСЃС‡РёС‚Р°С‚СЊ storage usage РїРѕР»СЊР·РѕРІР°С‚РµР»СЏ
- `POST /api/admin/backup/request` вЂ” РѕС‚РїСЂР°РІРёС‚СЊ РѕРґРЅРѕСЂР°Р·РѕРІС‹Р№ РєРѕРґ РїРѕРґС‚РІРµСЂР¶РґРµРЅРёСЏ РЅР° email Р°РґРјРёРЅР°
- `POST /api/admin/backup/create` вЂ” СЃРѕР·РґР°С‚СЊ snapshot backup (`db.sqlite + uploads`, Р±РµР· `outputs`) РїРѕ 6-Р·РЅР°С‡РЅРѕРјСѓ РєРѕРґСѓ
- `GET /api/admin/backup/:backupId/download` вЂ” СЃРєР°С‡Р°С‚СЊ backup РєР°Рє `tar.gz` Р°СЂС…РёРІ (С‚СЂРµР±СѓРµС‚ admin-Р°РІС‚РѕСЂРёР·Р°С†РёСЋ)

## 5. Render/Storage Policy Рё РѕРіСЂР°РЅРёС‡РµРЅРёСЏ

РђРєС‚СѓР°Р»СЊРЅР°СЏ РјРѕРґРµР»СЊ:

- `admin` **РЅРµ** РѕР±С…РѕРґРёС‚ РѕРіСЂР°РЅРёС‡РµРЅРёСЏ СЂРµРЅРґРµСЂР°.
- ENV-РїРµСЂРµРјРµРЅРЅС‹Рµ Р·Р°РґР°СЋС‚ РІРµСЂС…РЅРёР№ РїРѕС‚РѕР»РѕРє (caps).
- РђРґРјРёРЅ С‡РµСЂРµР· РїР°РЅРµР»СЊ РјРѕР¶РµС‚ Р·Р°РґР°С‚СЊ СЂР°Р±РѕС‡РёРµ Р·РЅР°С‡РµРЅРёСЏ РЅРёР¶Рµ ENV caps.
- РЎРѕС…СЂР°РЅСЏРµС‚СЃСЏ РёСЃС‚РѕСЂРёСЏ РїРѕСЃР»РµРґРЅРёС… 5 РІРµСЂСЃРёР№ policy, РґРѕСЃС‚СѓРїРµРЅ Р±С‹СЃС‚СЂС‹Р№ rollback.
- Р”Р»СЏ storage policy РґРµР№СЃС‚РІСѓРµС‚ Р°РЅР°Р»РѕРіРёС‡РЅР°СЏ СЃС…РµРјР° caps + effective:
  - `maxStorageBytesPerUser` РѕРіСЂР°РЅРёС‡РµРЅ `MAX_STORAGE_BYTES_PER_USER` РёР· ENV.
  - `warnAtPercent` Р·Р°РґР°С‘С‚ РїРѕСЂРѕРі РїСЂРµРґСѓРїСЂРµР¶РґРµРЅРёР№ РІ UI (TopBar + Profile).
  - РџСЂРё РїСЂРµРІС‹С€РµРЅРёРё РєРІРѕС‚С‹ backend Р±Р»РѕРєРёСЂСѓРµС‚ РЅРѕРІС‹Рµ uploads/СЂРµРЅРґРµСЂС‹ СЃ `errorCode: STORAGE_QUOTA_EXCEEDED`.

## 6. Р“РґРµ РІ РєРѕРґРµ

- Р‘Р”: `backend/src/db/schema.ts`
- РњРёРіСЂР°С†РёСЏ: `backend/migrations/0004_user_roles_and_bans.sql`
- РњРёРіСЂР°С†РёСЏ storage quota/policy: `backend/migrations/0008_storage_quota.sql`
- РњРёРіСЂР°С†РёСЏ admin backup OTP: `backend/migrations/0009_admin_backup_otp.sql`
- РњРёРіСЂР°С†РёСЏ demo-РїСЂРѕРµРєС‚РѕРІ: `backend/migrations/0010_demo_projects.sql`
- РџСЂРѕРІРµСЂРєР° РґРѕСЃС‚СѓРїР°/Р±Р°РЅРѕРІ: `backend/src/auth/middleware.ts`, `backend/src/auth/userAccess.ts`
- Auth-СЂРѕСѓС‚С‹ (login/refresh/me): `backend/src/auth/routes.ts`
- Admin API: `backend/src/admin/routes.ts`
- Admin backup service: `backend/src/admin/backup.ts`
- РђРґРјРёРЅ-С‚Р°Р± РІ UI: `frontend/src/pages/app/AdminUsersTab.tsx`
- Storage policy С‚Р°Р± РІ UI: `frontend/src/pages/app/AdminStoragePolicyTab.tsx`
- Backup С‚Р°Р± РІ UI: `frontend/src/pages/app/AdminBackupTab.tsx`
- РџСѓР±Р»РёС‡РЅС‹Р№ demo API: `backend/src/demoProjects/routes.ts`
- Storage policy СЃРµСЂРІРёСЃ: `backend/src/storage/policy.ts`
- Storage usage/quota СЃРµСЂРІРёСЃ: `backend/src/storage/stats.ts`
- User storage API: `backend/src/storage/routes.ts`
