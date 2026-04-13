# Premium-режим: технический и архитектурный разбор для текущего проекта

**Дата:** 2026-04-13  
**Основано на коде:** `backend/src/*`, `frontend/src/*`, `shared/*`, текущих docs в репозитории

---

## 1. Короткий вывод

В этом проекте premium нужно строить не как `role = premium`, а как отдельный слой **entitlements**:

- `role` отвечает только за админские права
- `plan/subscription` отвечает за коммерческий статус аккаунта
- `feature policy` отвечает за то, какие функции доступны плану
- `render policy` и ENV caps отвечают за физические лимиты сервера

Для текущего кода это лучший путь, потому что:

- роли уже есть, но это только `user/admin` (`backend/src/db/schema.ts`)
- есть готовый паттерн versioned policy + history + admin UI (`render_policy`, `render_policy_history`, `backend/src/render/policy.ts`, `frontend/src/pages/app/AdminRenderPolicyTab.tsx`)
- жёсткие лимиты уже проверяются на backend в `POST /api/render` и `POST /api/projects`
- текущий сервер слабый: по документам это `Xeon 4x2.60 GHz / 8 GB RAM / 50 GB NVMe`, и для него уже рекомендован очень зажатый server tier (`docs/RENDER_EFFICIENCY_PATHS.ru.md`)

Главная продуктовая мысль: **premium на этом сервере должен монетизировать дорогие серверные функции, а не обещать “безлимит” и не опираться только на frontend-проверки.**

---

## 2. Что уже есть в коде и на что можно опереться

### 2.1. Уже есть

1. **Разделение ролей и auth context**
   - `users.role` сейчас имеет только `user | admin`
   - `authenticate`, `requireAdmin`, `requireVerifiedEmail` уже централизуют доступ
   - это хороший фундамент для добавления не роли, а отдельного плана

2. **Versioned policy с history и rollback**
   - таблицы `render_policy` и `render_policy_history`
   - admin API для просмотра, сохранения и rollback
   - отдельный admin tab на frontend
   - этот же паттерн почти идеально подходит для `premium_policy`

3. **Серверные точки enforcement**
   - лимит проектов: `POST /api/projects`
   - лимит очереди/активных рендеров: `POST /api/render`
   - лимиты width/height/fps/bitrate: `parseSettings()` в `backend/src/render/routes.ts`
   - это значит, что premium можно реально защищать на backend, а не только скрывать кнопки

4. **Уже есть признаки будущей монетизации**
   - флаг `removeWatermark` уже существует и на frontend, и в render settings
   - в `docs/FEATURE_GAPS.md` прямо отмечен gap: paywall для снятия watermark и квоты по плану

5. **Уже есть база под админское глобальное управление**
   - admin panel умеет редактировать render policy через отдельный CRUD
   - значит premium policy и feature toggles логично встроятся туда же

### 2.2. Чего пока нет

1. **Нет billing/subscription слоя**
   - в зависимостях нет Stripe/ЮKassa/Telegram/другого billing SDK
   - нет subscription/webhook-логики

2. **Нет premium-модели в БД**
   - нет `plan`, `subscriptionStatus`, `premiumUntil`, `providerSubscriptionId` и т.п.

3. **Нет user-specific capability endpoint**
   - `GET /api/config` отдаёт общие публичные возможности
   - для premium нужен отдельный endpoint с эффективными правами текущего пользователя

4. **Нет надёжной монетизации для purely-local фич**
   - local export и часть editor-функций живут на клиенте
   - значит любые чисто frontend paywall-ограничения пользователь технически может обойти

---

## 3. Ответ на вопрос 1: как добавить premium и какой использовать технический подход

## 3.1. Не делать `premium` новой ролью

Это архитектурная ошибка.

Почему:

- `admin` и `premium` ортогональны
- админ может быть free/premium/manual override
- пользователь может быть premium без admin
- роль уже используется для security-решений, а premium относится к monetization/access

Правильно:

- оставить `role` как есть: `user | admin`
- добавить отдельное понятие `plan`

---

## 3.2. Минимальная правильная модель данных

### Вариант MVP без полноценного billing

Подходит, если сначала нужен ручной premium через админку.

Добавить в `users`:

- `plan_code` — `free | premium`
- `plan_source` — `manual | promo | billing`
- `plan_expires_at` — nullable

Этого достаточно, чтобы:

- вручную выдать premium
- ограничить срок
- потом не ломая схему перейти к billing

### Нормальный следующий шаг

Добавить отдельную таблицу подписок, а не хранить всё в `users`:

```ts
subscriptions {
  id
  userId
  provider              // stripe | manual | promo | other
  providerCustomerId
  providerSubscriptionId
  planCode              // free | premium
  status                // active | trialing | grace | past_due | cancelled | expired
  currentPeriodStart
  currentPeriodEnd
  cancelAtPeriodEnd
  rawPayload
  createdAt
  updatedAt
}
```

Итоговая логика:

- `users` хранит быстрый current snapshot плана
- `subscriptions` хранит историю и provider-specific детали

Это лучший баланс между простотой и будущим ростом.

---

## 3.3. Главный слой: entitlement resolver

Нужен один сервис, который на вход получает:

- пользователя
- его план
- premium policy
- render policy
- ENV caps
- опционально manual overrides

И возвращает **effective entitlements**.

Пример:

```ts
interface EffectiveEntitlements {
  planCode: 'free' | 'premium';
  canRemoveWatermark: boolean;
  canUseServerRender: boolean;
  canUsePriorityQueue: boolean;
  canUseTimelineServerRender: boolean;
  maxProjects: number;
  maxQueuedRenderJobs: number;
  maxProcessingRenderJobs: number;
  maxRenderWidth: number;
  maxRenderHeight: number;
  maxRenderFps: number;
  maxRenderVideoBitrate: number;
  maxRenderDurationSec: number;
  outputRetentionHours: number;
}
```

Ключевая формула:

```text
effective = min(
  env caps,
  render policy,
  plan policy,
  user override
)
```

Где:

- **ENV caps** — абсолютный верхний потолок железа
- **render policy** — текущие рабочие лимиты сервера
- **plan policy** — что разрешено free/premium
- **user override** — редкое ручное исключение

---

## 3.4. Где именно внедрять premium enforcement

### На backend обязательно

Premium нужно проверять на backend в этих местах:

1. `POST /api/projects`
   - квота проектов

2. `POST /api/render`
   - очередь
   - активные рендеры
   - лимиты width/height/fps/bitrate
   - лимит duration
   - разрешение на `removeWatermark`
   - разрешение на premium-only render modes

3. cleanup/retention logic
   - если premium даёт другой TTL хранения output

4. future queue scheduler
   - если premium получает priority queue

### На frontend только как UX-подсказка

Frontend должен:

- скрывать/блокировать недоступные контролы
- показывать бейджи premium
- объяснять причину блокировки

Но **истина должна быть только на backend**.

---

## 3.5. Отдельный endpoint для capability snapshot

Сейчас `GET /api/config` не подходит для premium, потому что он общий и публичный.

Нужно добавить, например:

- `GET /api/account/entitlements`

или расширить `GET /api/auth/me`, но лучше держать отдельно.

Ответ должен содержать:

- текущий план
- effective entitlements
- причину деградации, если feature выключена глобально

Пример:

```json
{
  "planCode": "premium",
  "entitlements": {
    "canRemoveWatermark": true,
    "maxRenderWidth": 1920,
    "maxRenderHeight": 1080,
    "maxRenderFps": 30,
    "maxRenderDurationSec": 300,
    "maxQueuedRenderJobs": 3
  },
  "policyVersion": 7
}
```

---

## 3.6. Правильная последовательность внедрения

### Этап 1. Manual premium без billing

Сделать:

- миграцию БД под `plan_code`
- admin API для выдачи/снятия premium
- entitlement resolver
- backend enforcement
- frontend capability snapshot

Это даст рабочий premium без зависимости от платёжки.

### Этап 2. Premium policy

Сделать:

- таблицы `premium_policy` и `premium_policy_history`
- admin tab для редактирования плана
- rollout kill switches

### Этап 3. Billing provider

Сделать:

- provider-specific таблицу/таблицы
- checkout/session logic
- webhook, который меняет subscription state
- projection provider state -> `plan_code`

Важно: billing должен менять **статус подписки**, а не напрямую кодовые feature flags.

---

## 4. Ответ на вопрос 2: как сделать premium глобально настраиваемым для админа

## 4.1. Лучший путь: отдельная `premium_policy`, а не хардкод

Не надо размазывать условия по коду в стиле:

- `if (user.plan === 'premium') allow X`
- `if (ENV_PREMIUM_1080) allow Y`

Правильно:

- завести policy-объект в БД
- версионировать его
- редактировать из админки
- хранить историю изменений и rollback

То есть буквально повторить уже существующий паттерн render policy.

---

## 4.2. Что должно быть в premium policy

### Глобальные kill switches

Нужны для аварийного отключения:

- `premiumEnabled`
- `premiumServerRenderEnabled`
- `priorityQueueEnabled`
- `watermarkRemovalEnabled`
- `premium1080Enabled`
- `premiumExtendedRetentionEnabled`

### Настройки по планам

Например:

```ts
interface PlanPolicy {
  canUseServerRender: boolean;
  canRemoveWatermark: boolean;
  canUsePriorityQueue: boolean;
  canUseTimelineServerRender: boolean;
  maxProjects: number;
  maxQueuedRenderJobs: number;
  maxProcessingRenderJobs: number;
  maxRenderWidth: number;
  maxRenderHeight: number;
  maxRenderFps: number;
  maxRenderVideoBitrate: number;
  maxRenderDurationSec: number;
  outputRetentionHours: number;
}

interface PremiumPolicy {
  free: PlanPolicy;
  premium: PlanPolicy;
  flags: {
    premiumEnabled: boolean;
    premiumServerRenderEnabled: boolean;
    priorityQueueEnabled: boolean;
    watermarkRemovalEnabled: boolean;
    premium1080Enabled: boolean;
    premiumExtendedRetentionEnabled: boolean;
  };
}
```

---

## 4.3. Почему policy надо держать отдельно от render policy

Потому что это **разные слои ответственности**.

### Render policy отвечает за сервер

- сколько реально выдерживает узел
- какие caps сейчас допустимы
- какой advisory/hard limit нужен для рендера

### Premium policy отвечает за продукт

- что продавать free/premium
- кому дать watermark removal
- кому дать больший TTL
- кому дать priority queue

Если смешать их в одну сущность:

- инфраструктурные решения начнут ломать тарифную логику
- маркетинговые изменения начнут случайно влиять на серверные caps

Правильнее:

- `render policy` = infra layer
- `premium policy` = commercial access layer

---

## 4.4. Как встроить это в текущую админку

Сейчас уже есть:

- `GET /api/admin/render-policy`
- `PUT /api/admin/render-policy`
- `POST /api/admin/render-policy/rollback`
- готовый frontend tab

Для premium логично добавить такой же набор:

- `GET /api/admin/premium-policy`
- `PUT /api/admin/premium-policy`
- `POST /api/admin/premium-policy/rollback`

И отдельный tab:

- `AdminPremiumPolicyTab.tsx`

Технически это самый дешёвый путь, потому что команда уже использует этот паттерн.

---

## 5. Ответ на вопрос 3: как сделать всё правильно архитектурно

## 5.1. Разделить 4 сущности

Это главный архитектурный принцип.

### 1. Security role

Отвечает за:

- admin access
- moderation
- служебные bypass-права

Текущее место:

- `users.role`
- `requireAdmin`

### 2. Billing/subscription state

Отвечает за:

- paid/free
- active/cancelled/grace
- provider-specific данные

### 3. Entitlements

Отвечает за:

- что конкретно разрешено пользователю сейчас

### 4. Infra caps

Отвечает за:

- что сервер физически может выдержать

Если эти четыре слоя не смешивать, система будет расширяться без боли.

---

## 5.2. Не проверять premium через сырой `user.plan` по всему коду

Плохой путь:

```ts
if (user.plan === 'premium') { ... }
```

размноженный по десяткам файлов.

Почему это плохо:

- невозможно централизованно изменить логику
- трудно дебажить
- невозможно понять, какая feature реально доступна
- сложно добавить временные overrides и kill switches

Правильно:

- один resolver
- route-level helper
- единый объект entitlements

Например:

```ts
const entitlements = resolveEntitlements(user);
if (!entitlements.canRemoveWatermark) {
  settings.removeWatermark = false;
}
```

---

## 5.3. Backend-first enforcement особенно важен из-за local export

В этом проекте часть функций клиентские:

- live preview
- local recording
- local export
- часть editor UI

Это значит:

- premium-only ограничения в local-only логике защищаются слабо
- мотивированный пользователь может изменить frontend code или запросы

Следствие:

### Надёжно монетизировать здесь можно прежде всего:

- server render
- project/storage quotas
- watermark removal для server render
- priority queue
- server-side retention

### Слабо защищаемые premium-фичи:

- purely-local export limits
- premium-only эффекты только на frontend
- local watermark removal как единственный paywall

Это не значит, что local premium делать нельзя.  
Это значит, что **нельзя строить на этом главный hard business guarantee**.

---

## 5.4. Что делать с watermark

Сейчас флаг `removeWatermark` уже передаётся в render settings, но server-side premium check отсутствует.

Это означает:

- feature уже почти готова технически
- её надо не “изобретать”, а именно **обернуть в entitlement check**

Правильная логика в `POST /api/render`:

1. загрузить entitlements пользователя
2. если `!canRemoveWatermark`, принудительно ставить `removeWatermark = false`
3. optionally возвращать `403 PREMIUM_REQUIRED`, если UI должен это явно показывать

Рекомендация:

- для надёжности именно сервер должен либо форсировать `false`, либо отклонять запрос
- не полагаться на checkbox на frontend

---

## 5.5. Приоритет очереди нужно делать не через “больше processing jobs”

На текущем сервере premium не должен означать:

- больше одновременно рендерящихся job

Потому что сервер и так слабый, а в docs уже рекомендуется один active render job на весь сервер.

Если premium нужен как “быстрее обслуживаемый” план, правильнее:

- оставить глобальную concurrency низкой
- но изменить порядок claim в worker service

Например:

- `priority_weight`
- `queued_at`

И сортировка:

```text
premium first -> then by createdAt
```

или

```text
priorityScore DESC, createdAt ASC
```

Это даёт ценность premium без разрушения устойчивости узла.

---

## 5.6. Нужен отдельный код ошибки для premium block

Сейчас проект уже использует `errorCode` для auth/render сценариев.

Для premium лучше добавить системные коды:

- `PREMIUM_REQUIRED`
- `PLAN_LIMIT_EXCEEDED`
- `FEATURE_DISABLED_BY_POLICY`
- `FEATURE_DISABLED_BY_SERVER_TIER`

Это позволит:

- нормально локализовать UI
- различать “не куплено” и “временно выключено админом”
- не путать premium ограничения с просто плохими входными данными

---

## 5.7. Нужны миграции, а не ad-hoc схема

Для premium почти точно понадобится:

- новая колонка/таблица плана
- новая policy table
- возможно subscription table

Это нужно вводить через миграции, а не только через схему.

Иначе monetization-часть будет слишком рискованной для production.

---

## 6. Ответ на вопрос 4: какой функционал вынести в premium с учётом текущего сервера

## 6.1. Что логично делать premium прямо сейчас

Ниже список в порядке от самого разумного к менее приоритетному.

### 1. Снятие watermark для server export

Почему это хорошо:

- уже есть флаг
- легко объяснить пользователю
- легко enforce-ить на backend
- почти нулевая инженерная сложность относительно ценности

Это лучший первый premium feature.

### 2. Повышенные лимиты server render, но только в рамках реального tier

То есть не “безлимит”, а:

- более длинный max duration
- более высокий bitrate
- возможно 1080p30, если этот сервер или отдельный узел реально это держит

Почему это хорошо:

- это серверно-дорогая функция
- её легко проверять в `POST /api/render`
- это честная причина платить

Но важно: выдавать premium caps только в пересечении с текущим render policy и ENV caps.

### 3. Более высокая очередь для server jobs

Например:

- free: 1 queued job
- premium: 3 queued jobs

Это легко реализуется, потому что per-user queue limit уже есть в коде.

### 4. Priority queue

Очень разумная premium-фича именно на слабом сервере.

Плюсы:

- не требует раздувать concurrency
- даёт заметную ценность
- хорошо согласуется с single-job architecture

### 5. Более длинное хранение output

Сейчас TTL готовых файлов общий.

Premium можно дать:

- longer retention

Но это уже потребует:

- либо per-job TTL
- либо per-user entitlement в cleanup job

Это хорошая фича, но второй очереди после watermark и render caps.

### 6. Email-уведомление “render готов”

Хорошая premium-фича, если вы её всё равно планируете делать.

Потому что:

- особенно полезна для долгих server render jobs
- имеет ценность именно для paid users

Но сначала нужно стабильно закрыть SMTP/notification слой.

### 7. Более высокая квота проектов

Это тоже логично:

- server-side enforcement уже есть для project limit
- фича легко объяснима

Но это менее сильная premium-фича, чем server render improvements.

---

## 6.2. Что НЕ стоит обещать как premium на текущем сервере

### 1. Unlimited server render

Не подходит, потому что текущий узел слабый.

### 2. 4K / ultra / 120 fps как обычный premium

Это плохая идея на текущем VPS.

По текущим docs именно эти режимы считаются опасными для такого железа.

Если их продавать как premium сейчас, получится продуктовый долг:

- пользователь платит
- сервер не тянет
- premium превращается в источник конфликтов

### 3. Несколько одновременно processing jobs для premium

На этом сервере premium не должен означать больше параллельного compute.

Лучше priority queue, а не higher live concurrency.

### 4. Purely-local paywalls как основной monetization layer

Например:

- “premium local 4K export only”
- “premium local effects only”

Это слабо защищается архитектурно.

Можно использовать как UX/paywall, но не как главный hard-enforced premium contract.

---

## 6.3. Практичная модель free vs premium для текущего сервера

### Free

- полный editor и core value продукта
- save/load проектов
- local preview и local export
- server render в базовом дешёвом режиме
- watermark присутствует
- низкие project/render quotas

### Premium

- watermark removal для server render
- более высокий server render tier в рамках текущих caps
- более длинные треки
- больше queued jobs
- priority queue
- longer render retention
- future email notifications

### Не включать в premium на этом узле как обещание

- 4K normal tier
- ultra как штатный режим
- 120 fps как повседневную опцию
- много параллельных активных задач

---

## 7. Рекомендуемая целевая схема внедрения

## Этап A. Быстрый и правильный MVP

Сделать:

1. добавить `plan_code` в БД
2. добавить ручное управление premium из админки
3. добавить `premium_policy`
4. написать entitlement resolver
5. внедрить enforcement в `POST /api/projects` и `POST /api/render`
6. добавить `GET /api/account/entitlements`

Результат:

- premium уже работает
- billing ещё не нужен
- архитектура уже правильная

## Этап B. Продуктовая доработка

Сделать:

1. priority queue
2. retention by plan
3. premium UI labels и paywall messages
4. audit trail в policy history

## Этап C. Billing

Сделать:

1. subscriptions table
2. payment provider integration
3. webhook sync
4. переход provider state -> `plan_code`

---

## 8. Конкретные файлы, которые придётся трогать при реальной реализации

### Backend

- `backend/src/db/schema.ts`
- `backend/migrations/*`
- `backend/src/auth/routes.ts`
- `backend/src/auth/middleware.ts`
- `backend/src/admin/routes.ts`
- `backend/src/projects/routes.ts`
- `backend/src/render/routes.ts`
- новый модуль вида `backend/src/access/entitlements.ts`
- новый модуль вида `backend/src/access/premiumPolicy.ts`

### Frontend

- `frontend/src/api/client.ts`
- `frontend/src/auth/AuthContext.tsx`
- `frontend/src/pages/app/AdminUsersTab.tsx`
- новый `frontend/src/pages/app/AdminPremiumPolicyTab.tsx`
- export/editor UI, где надо показывать premium gates

---

## 9. Финальная рекомендация

Если делать premium в этом проекте правильно, то схема должна быть такой:

1. **Не трогать `role` для premium.**
2. **Ввести `plan/subscription` отдельно.**
3. **Сделать отдельную `premium_policy` с history и rollback, по образцу render policy.**
4. **Вычислять effective entitlements на backend.**
5. **Монетизировать в первую очередь server-side функции:**
   - watermark removal
   - повышенные render caps в рамках железа
   - queue priority
   - output retention
   - project/render quotas
6. **Не продавать на текущем сервере как обычный premium то, что узел физически не тянет:**
   - 4K
   - ultra как штатный режим
   - высокую параллельность

Самый прагматичный старт здесь:

- **manual premium + entitlement resolver + premium policy + backend enforcement для watermark и render quotas**

Это даст рабочий monetization layer без архитектурного мусора и без ложных обещаний относительно текущего сервера.
