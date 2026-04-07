# visiomuson

## Запуск

### В режиме разработки (HMR)
1. Установить зависимости:
   - в корне: `npm install`
   - во фронте: `npm --prefix frontend install`
   - в бэкенде: `npm --prefix backend install`
2. Запустить фронт:
   - `npm run dev`
3. В отдельном терминале запустить API (web):
   - `npm run dev:backend`
4. В третьем терминале запустить render worker:
   - `npm run dev:backend:worker`

Фронт будет на `http://localhost:3000`, API на `http://localhost:3001` (через прокси `/api`).

Можно одной командой (frontend + backend web + backend worker):
- `npm run dev:all`

### В одном домене (прод/проверка авторизации)
1. Собрать фронт и бэкенд:
   - `npm run build:all`
2. Запустить сервисы:
   - `npm run start`

Открыть `http://localhost:3001`. Фронт и API будут на одном origin, refresh-cookie работает корректно.

`npm run start` запускает два backend-процесса:
- web API/server
- render worker (обрабатывает очередь рендера из БД)
