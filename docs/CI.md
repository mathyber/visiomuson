# CI Guide

РђРєС‚СѓР°Р»СЊРЅРѕ РЅР°: 2026-05-03

## Р§С‚Рѕ СѓР¶Рµ РЅР°СЃС‚СЂРѕРµРЅРѕ

- Workflow: `.github/workflows/ci.yml`
- РўСЂРёРіРіРµСЂС‹:
  - `push` РІ `main`
  - `pull_request`
- РЁР°РіРё pipeline:
  1. install Р·Р°РІРёСЃРёРјРѕСЃС‚РµР№ (`root`, `frontend`, `backend`)
  2. `npm --prefix frontend run build`
  3. `npm --prefix backend run build`
  4. Р·Р°РїСѓСЃРє backend + `npm run test:smoke`

## Р›РѕРєР°Р»СЊРЅС‹Р№ Р·Р°РїСѓСЃРє РїРµСЂРµРґ PR

```bash
npm --prefix frontend run build
npm --prefix backend run build
npm --prefix backend run migrate
```

Smoke (РІ РѕС‚РґРµР»СЊРЅРѕРј С‚РµСЂРјРёРЅР°Р»Рµ СЃРЅР°С‡Р°Р»Р° РїРѕРґРЅСЏС‚СЊ backend):

```bash
npm --prefix backend exec tsx src/index.ts
npm run test:smoke
```

## Р§С‚Рѕ РїСЂРѕРІРµСЂСЏРµС‚ smoke

РЎРєСЂРёРїС‚: `tests/smoke/api-smoke.mjs`

- `GET /api/health` -> `200`, `{ ok: true }`
- РџСЂРѕРІРµСЂРєР° security headers РЅР° `/api/health`:
  - `X-Content-Type-Options: nosniff`
  - `X-Frame-Options: DENY`
  - `Referrer-Policy: strict-origin-when-cross-origin`
  - `Permissions-Policy` (РїСЂРѕРІРµСЂРєР° РєР»СЋС‡РµРІС‹С… capability)
- `GET /api/config` -> `200`, РїСЂРѕРІРµСЂРєР° СЃС‚СЂСѓРєС‚СѓСЂС‹ `palettes` Рё `effects`
- `GET /api/auth/me` Р±РµР· С‚РѕРєРµРЅР° -> `401`, `{ error: "Unauthorized" }`

## Troubleshooting

### Smoke СѓРїР°Р» РІ CI

РџСЂРѕРІРµСЂСЊ:

1. РџРѕРґРЅСЏР»СЃСЏ Р»Рё backend РІ С€Р°РіРµ `Run smoke tests`.
2. Р”РѕСЃС‚СѓРїРµРЅ Р»Рё `http://127.0.0.1:43119/api/health`.
3. РќРµ РёР·РјРµРЅРёР»СЃСЏ Р»Рё РєРѕРЅС‚СЂР°РєС‚ `/api/config` РёР»Рё `/api/auth/me`.

Р’ CI backend СЃС‚Р°СЂС‚СѓРµС‚ СЃ СЂРµРґРёСЂРµРєС‚РѕРј stdout/stderr РІ `backend-smoke.log` (РІ СЂР°РјРєР°С… job step).

### Р›РѕРєР°Р»СЊРЅРѕ `test:smoke` РїР°РґР°РµС‚ СЃСЂР°Р·Сѓ

Р§Р°СЃС‚Р°СЏ РїСЂРёС‡РёРЅР°: backend РЅРµ Р·Р°РїСѓС‰РµРЅ.  
`test:smoke` РЅРµ РїРѕРґРЅРёРјР°РµС‚ backend СЃР°Рј, РѕРЅ С‚РѕР»СЊРєРѕ РїСЂРѕРІРµСЂСЏРµС‚ API.

### Р›РѕРєР°Р»СЊРЅРѕ `frontend build` РїР°РґР°РµС‚ СЃ `spawn EPERM`

Р­С‚Рѕ С‚РёРїРёС‡РЅРѕРµ РѕРіСЂР°РЅРёС‡РµРЅРёРµ sandbox/Р»РѕРєР°Р»СЊРЅРѕРіРѕ РѕРєСЂСѓР¶РµРЅРёСЏ РїСЂРѕС†РµСЃСЃР°.  
РџСЂРѕРІРµСЂСЏР№ СЃР±РѕСЂРєСѓ РІ РЅРѕСЂРјР°Р»СЊРЅРѕР№ shell-СЃРµСЃСЃРёРё РёР»Рё С‡РµСЂРµР· GitHub Actions runner.

## Branch Protection (РѕР±СЏР·Р°С‚РµР»СЊРЅС‹Р№ quality gate)

Р§С‚РѕР±С‹ РґРµР№СЃС‚РІРёС‚РµР»СЊРЅРѕ Р·Р°РїСЂРµС‚РёС‚СЊ merge Р±РµР· Р·РµР»РµРЅРѕРіРѕ CI:

1. GitHub -> `Settings` -> `Branches` -> `Add branch protection rule`
2. Branch name pattern: `main`
3. Р’РєР»СЋС‡РёС‚СЊ:
   - `Require a pull request before merging`
   - `Require status checks to pass before merging`
4. Р’ required checks РІС‹Р±СЂР°С‚СЊ job `build-and-smoke` (РёР· workflow `CI`)

РџРѕСЃР»Рµ СЌС‚РѕРіРѕ merge РІ `main` Р±РµР· СѓСЃРїРµС€РЅРѕРіРѕ CI Р±СѓРґРµС‚ Р·Р°Р±Р»РѕРєРёСЂРѕРІР°РЅ.
