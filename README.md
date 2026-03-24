# visiomusonica

## Запуск

### В режиме разработки (HMR, два процесса)
1. Установить зависимости:
   - в корне: `npm install`
   - в `server`: `npm --prefix server install`
2. Запустить фронт:
   - `npm run dev`
3. В отдельном терминале запустить API:
   - `npm --prefix server run dev`

Фронт будет на `http://localhost:3000`, API на `http://localhost:3001` (через прокси `/api`).

Можно одной командой (оба процесса):
- `npm run dev:all`

### В одном домене (прод/проверка авторизации)
1. Собрать фронт:
   - `npm run build`
2. Собрать сервер:
   - `npm --prefix server run build`
3. Запустить сервер:
   - `npm --prefix server run start`

Открыть `http://localhost:3001`. Фронт и API будут на одном origin, refresh-cookie работает корректно.

Можно одной командой:
- `npm run build:all`
- `npm run start`
