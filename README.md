# visiomuson

## Запуск

### В режиме разработки (HMR, два процесса)
1. Установить зависимости:
   - в корне: `npm install`
   - во фронте: `npm --prefix frontend install`
   - в бэкенде: `npm --prefix backend install`
2. Запустить фронт:
   - `npm run dev`
3. В отдельном терминале запустить API:
   - `npm run dev:backend`

Фронт будет на `http://localhost:3000`, API на `http://localhost:3001` (через прокси `/api`).

Можно одной командой (оба процесса):
- `npm run dev:all`

### В одном домене (прод/проверка авторизации)
1. Собрать фронт и бэкенд:
   - `npm run build:all`
2. Запустить сервер:
   - `npm run start`

Открыть `http://localhost:3001`. Фронт и API будут на одном origin, refresh-cookie работает корректно.
