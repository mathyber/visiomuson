?# Visiomuson: настройка почты для подтверждения email и сброса пароля

Обновлено: 2026-04-13

> Текущий production-выбор: **Resend** (настроен и используется).  
> Остальные провайдеры в документе оставлены как fallback/альтернативы.

Этот документ описывает полный путь запуска почты в текущем проекте:

1. где взять почтового провайдера;
2. что купить или создать заранее;
3. как подключить домен;
4. как прописать SMTP в backend;
5. как проверить подтверждение email и сброс пароля в бою.

---

## 1. Что уже реализовано в проекте

В проекте уже есть backend-логика для:

- повторной отправки письма подтверждения;
- подтверждения email по токену;
- отправки письма для сброса пароля;
- сброса пароля по токену.

Ключевые места в коде:

- [backend/src/auth/routes.ts](../backend/src/auth/routes.ts)
- [backend/src/auth/email.ts](../backend/src/auth/email.ts)
- [backend/src/config.ts](../backend/src/config.ts)
- [backend/.env.example](../backend/.env.example)

Важно:

- frontend после регистрации вызывает `POST /api/auth/send-verification`;
- для обычных пользователей подтверждение email обязательно: до верификации блокируются проекты и рендеры;
- администратор (`role = admin`) не блокируется по признаку неподтвержденной почты;
- в `development` без SMTP ссылка просто печатается в лог;
- в `production` без SMTP подтверждение email не отправится.

---

## 2. Что нужно иметь до старта

Минимум нужен такой набор:

- свой домен, которым вы управляете;
- доступ к DNS-записям этого домена;
- аккаунт у почтового провайдера транзакционной почты;
- адрес отправителя, например `noreply@your-domain.com`;
- сервер с заполненным `backend/.env`.

Если домена ещё нет:

- купите любой домен у регистратора, где вы можете менять DNS;
- используйте отдельный поддомен для писем, например `mail.your-domain.com` или `mg.your-domain.com`.

Рекомендация по поддомену — это инженерная практика, а не требование кода: так проще изолировать почтовую репутацию и не трогать основной домен сайта.

---

## 3. Где взять почтового провайдера

Для этого проекта нужен не “обычный почтовый ящик”, а сервис транзакционной доставки писем по SMTP.

Подходящие варианты:

### Вариант A: Resend

Подходит, если нужен самый быстрый старт для transactional email через обычный SMTP.

Почему удобно:

- есть обычный SMTP, который подходит текущему backend без отдельного SDK;
- по официальной документации production access включён сразу, без sandbox и без отдельного approval;
- в официальной форме регистрации видны `email`, `Google` и `GitHub`, без отдельного поля телефона;
- SMTP-настройки простые: `smtp.resend.com`, username `resend`, password = API key.

### Вариант B: Brevo

Подходит, если нужен самый прямой старт через SMTP.

Почему удобно:

- есть SMTP relay;
- можно создать SMTP key;
- есть пошаговая аутентификация домена;
- для SMTP достаточно логина, ключа и хоста `smtp-relay.brevo.com`.

### Вариант C: Postmark

Подходит, если нужна именно транзакционная почта и строгая deliverability.

Почему удобно:

- сервис заточен под transactional email;
- есть SMTP;
- есть отдельные SMTP Tokens;
- домен верифицируется через DKIM и Return-Path.

Для текущего backend лучше использовать именно `SMTP Token`, а не вариант с custom header, потому что код проекта отправляет обычный SMTP username/password.

### Вариант D: Mailgun

Подходит, если вам привычны DNS-настройки и нужно больше контроля.

Почему удобно:

- можно добавлять sending domain;
- можно создавать отдельные SMTP credentials;
- подробно документированы DNS и SMTP.

### Вариант E: Amazon SES

Подходит, если вы уже работаете в AWS и хотите минимальную стоимость на объёме.

Но входной порог выше:

- SMTP credentials завязаны на AWS Region;
- новый аккаунт обычно стартует в sandbox;
- нужно отдельно получать production access.

### Что выбрать на практике

Моя инженерная рекомендация:

- если нужен самый быстрый старт и обычный SMTP без sandbox, сначала пробуйте `Resend`;
- если нужен самый быстрый старт без лишнего AWS-слоя, но `Resend` не подходит, берите `Brevo`;
- если хотите именно transactional-first сервис, берите `Postmark`;
- если уже живёте в AWS, можно брать `Amazon SES`;
- если нужен привычный SMTP/DNS-процесс и гибкость, берите `Mailgun`.

---

## 4. Какой сценарий рекомендован для этого проекта

Самый безопасный и понятный путь:

1. взять существующий домен сайта;
2. выделить поддомен для писем, например `mail.example.com` или `mg.example.com`;
3. подключить этот домен или поддомен у провайдера;
4. добавить DNS-записи, которые выдаст провайдер;
5. создать SMTP credentials;
6. прописать их в `backend/.env`;
7. перезапустить backend;
8. проверить регистрацию, подтверждение email и сброс пароля.

---

## 5. Пошаговая настройка от нуля

### Шаг 1. Зарегистрируйте аккаунт у провайдера

Откройте сайт выбранного сервиса и создайте аккаунт:

- Resend: https://resend.com/signup
- Brevo: https://www.brevo.com/
- Postmark: https://postmarkapp.com/
- Mailgun: https://www.mailgun.com/
- Amazon SES: https://aws.amazon.com/ses/

### Шаг 2. Добавьте sending domain

В интерфейсе провайдера найдите раздел вида:

- `Domains`
- `Sending domains`
- `Sender signatures`
- `Verified identities`

Туда нужно добавить ваш домен или поддомен, например:

- `example.com`
- `mail.example.com`
- `mg.example.com`

Если провайдер предлагает выбрать между основным доменом и поддоменом, для приложения обычно удобнее поддомен.

### Шаг 3. Добавьте DNS-записи, которые выдаст провайдер

Провайдер покажет вам DNS-записи. Обычно это:

- SPF;
- DKIM;
- DMARC;
- иногда Return-Path / bounce CNAME;
- иногда tracking CNAME;
- иногда TXT для подтверждения владения доменом.

Правило:

- не придумывайте записи вручную;
- копируйте ровно те значения, которые показывает провайдер;
- если у корневого домена уже есть SPF, не создавайте второй SPF, а объединяйте его по правилам провайдера.

Частая ошибка: дублировать SPF-записи. Это ломает верификацию и ухудшает доставку.

### Шаг 4. Дождитесь верификации домена у провайдера

После добавления DNS провайдер обычно проверяет записи автоматически.

Нормально, если это занимает:

- от нескольких минут;
- до 24-48 часов в зависимости от DNS propagation.

Пока домен не стал `Verified` / `Authenticated`, письма в production запускать не надо.

### Шаг 5. Создайте SMTP credentials

Дальше в интерфейсе провайдера нужно получить SMTP-учётку:

- `SMTP login` / `username`
- `SMTP password` / `SMTP key` / `secret`
- `SMTP host`
- `SMTP port`

Сохраните пароль сразу. У нескольких провайдеров он показывается только один раз.

### Шаг 6. Подготовьте адрес отправителя

Нужен адрес, который будет в `From`.

Обычно используют:

- `noreply@your-domain.com`
- `no-reply@your-domain.com`
- `hello@your-domain.com`
- `support@your-domain.com`

Для production безопаснее использовать что-то вроде:

- `Visiomuson <noreply@your-domain.com>`

### Шаг 7. Пропишите SMTP в `backend/.env`

Файл:

```text
/opt/visiomuson/app/backend/.env
```

Минимальный набор переменных:

```env
NODE_ENV=production
FRONTEND_URL=https://your-domain.com

SMTP_HOST=...
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=...
SMTP_PASS=...
SMTP_FROM=Visiomuson <noreply@your-domain.com>
SMTP_REPLY_TO=support@your-domain.com
SMTP_REQUIRE_TLS=true
SMTP_TLS_REJECT_UNAUTHORIZED=true
```

Дополнительные таймауты уже поддерживаются кодом:

```env
SMTP_CONNECTION_TIMEOUT_MS=10000
SMTP_GREETING_TIMEOUT_MS=10000
SMTP_SOCKET_TIMEOUT_MS=20000
```

### Шаг 8. Перезапустите backend

Пример для `systemd`:

```bash
sudo systemctl restart visiomuson-web@deploy
sudo systemctl restart visiomuson-worker@deploy
```

Если у вас другой unit name, используйте свои сервисы.

### Шаг 9. Проверьте, что backend поднялся

```bash
curl -sS http://127.0.0.1:43119/api/readiness
curl -sS https://your-domain.com/api/readiness
```

### Шаг 10. Проверьте реальную отправку письма

Проверка подтверждения email:

1. зарегистрируйте нового пользователя;
2. frontend после регистрации вызовет `/api/auth/send-verification`;
3. на почту должно прийти письмо со ссылкой вида:
   `https://your-domain.com/?verifyToken=...`
4. перейдите по ссылке;
5. backend должен отметить `emailVerified = true`.

Проверка сброса пароля:

1. откройте форму `Forgot password`;
2. введите email пользователя;
3. письмо должно прийти со ссылкой вида:
   `https://your-domain.com/?resetToken=...`
4. задайте новый пароль;
5. войдите под новым паролем.

---

## 6. Готовые примеры `.env` для популярных провайдеров

Ниже только то, что нужно именно для этого backend.

### Resend

По официальной документации Resend:

- SMTP host: `smtp.resend.com`
- username: `resend`
- password: ваш `API key`
- порты: `465` или `587`
- `465` = SMTPS, `587` = STARTTLS

Для этого backend проще всего использовать `465`.

Пример:

```env
SMTP_HOST=smtp.resend.com
SMTP_PORT=465
SMTP_SECURE=true
SMTP_REQUIRE_TLS=true
SMTP_USER=resend
SMTP_PASS=re_xxxxxxxxx
SMTP_FROM=Visiomuson <noreply@your-domain.com>
SMTP_REPLY_TO=support@your-domain.com
```

Перед этим в Resend нужно:

- создать API key;
- добавить домен;
- скопировать DNS-записи из панели Resend;
- дождаться верификации домена.

### Brevo

По официальной документации Brevo:

- SMTP host: `smtp-relay.brevo.com`
- обычно используют порт `587`
- для `465` нужен SSL/TLS

Пример:

```env
SMTP_HOST=smtp-relay.brevo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USER=your-smtp-login@example.com
SMTP_PASS=your-brevo-smtp-key
SMTP_FROM=Visiomuson <noreply@your-domain.com>
SMTP_REPLY_TO=support@your-domain.com
```

### Postmark

По официальной документации Postmark:

- SMTP host: `smtp.postmarkapp.com`
- порты: `25`, `2525`, `587`
- TLS доступен через STARTTLS

Для этого проекта используйте `SMTP Token`:

- `SMTP_USER` = Access Key
- `SMTP_PASS` = Secret Key

Пример:

```env
SMTP_HOST=smtp.postmarkapp.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USER=postmark-access-key
SMTP_PASS=postmark-secret-key
SMTP_FROM=Visiomuson <noreply@your-domain.com>
SMTP_REPLY_TO=support@your-domain.com
```

### Mailgun

По официальной документации Mailgun:

- SMTP credentials создаются отдельно для каждого домена;
- доступны порты `25`, `465`, `587`, `2525`;
- для EU/US могут отличаться hostname.

Типовой пример:

```env
SMTP_HOST=smtp.mailgun.org
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USER=postmaster@mg.your-domain.com
SMTP_PASS=your-mailgun-smtp-password
SMTP_FROM=Visiomuson <noreply@your-domain.com>
SMTP_REPLY_TO=support@your-domain.com
```

Если ваш домен в EU-регионе Mailgun, используйте хост из панели Mailgun для этого региона.

### Amazon SES

По официальной документации AWS:

- SMTP credentials уникальны для каждого Region;
- нужно отдельно создать SMTP credentials;
- новый SES-аккаунт обычно находится в sandbox;
- для реальной рассылки нужно production access.

Шаблон:

```env
SMTP_HOST=<SES SMTP endpoint for your AWS region>
SMTP_PORT=587
SMTP_SECURE=false
SMTP_REQUIRE_TLS=true
SMTP_USER=<SES SMTP username>
SMTP_PASS=<SES SMTP password>
SMTP_FROM=Visiomuson <noreply@your-domain.com>
SMTP_REPLY_TO=support@your-domain.com
```

Хост и логин/пароль берите только из вашей панели SES для конкретного региона.

---

## 7. Что важно для deliverability

Минимум для нормальной доставки:

- домен должен быть верифицирован у провайдера;
- должны быть настроены SPF и DKIM;
- должен быть DMARC;
- `From` должен использовать ваш подтверждённый домен;
- `FRONTEND_URL` должен быть боевым доменом, иначе ссылки в письмах будут неправильные.

Отдельно важно:

- не использовать `@gmail.com` или другие бесплатные домены как `From` в production;
- не слать такие письма с личного SMTP-ящика “как попало”;
- не использовать порт `25`, если можно использовать `587`;
- хранить SMTP пароль только в env/секрет-хранилище.

---

## 8. Как это работает именно в Visiomuson

### Подтверждение email

Сценарий:

1. пользователь регистрируется;
2. frontend вызывает `POST /api/auth/send-verification`;
3. backend создаёт `verificationToken`;
4. backend отправляет ссылку:
   `FRONTEND_URL/?verifyToken=...`
5. frontend считывает `verifyToken` из URL;
6. frontend вызывает `POST /api/auth/verify-email`;
7. backend помечает email как подтверждённый.

### Сброс пароля

Сценарий:

1. пользователь вызывает `POST /api/auth/forgot-password`;
2. backend создаёт `resetToken`;
3. backend отправляет ссылку:
   `FRONTEND_URL/?resetToken=...`
4. frontend открывает reset flow;
5. backend принимает `POST /api/auth/reset-password`.

---

## 9. Типовые проблемы и как их искать

### Проблема: письмо не приходит вообще

Проверьте:

- backend-логи;
- правильность `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`;
- verified ли домен у провайдера;
- не попало ли письмо в spam;
- не неверный ли `SMTP_FROM`.

### Проблема: `/send-verification` отдаёт `502`

Значит backend не смог отправить письмо через SMTP.

Обычно причина одна из этих:

- неверные SMTP credentials;
- провайдер отклонил неаутентифицированный домен;
- `SMTP_USER` задан, а `SMTP_PASS` нет;
- неправильный порт или TLS-режим;
- outbound SMTP заблокирован сервером или firewall.

### Проблема: домен не проходит verification

Проверьте:

- DNS record name/host скопирован без лишнего домена в конце;
- нет второго SPF;
- нет двух DMARC-записей;
- CNAME не конфликтует с уже существующей записью;
- прошло ли хотя бы несколько часов после правки DNS.

### Проблема: ссылка в письме ведёт не туда

Причина почти всегда в `FRONTEND_URL`.

Для production там должен быть ваш реальный публичный домен, например:

```env
FRONTEND_URL=https://visiomuson.com
```

---

## 10. Быстрый чек-лист запуска

- Есть домен и доступ к DNS.
- Выбран почтовый провайдер.
- Домен или поддомен добавлен у провайдера.
- DNS-записи скопированы из панели провайдера.
- Статус домена у провайдера `Verified` / `Authenticated`.
- Созданы SMTP credentials.
- SMTP переменные записаны в `backend/.env`.
- Backend перезапущен.
- Регистрация отправляет письмо подтверждения.
- Forgot password отправляет письмо сброса.

---

## 11. Официальные источники

Ниже официальные страницы, на которых основан этот runbook.

### Resend

- Signup: https://resend.com/signup
- SMTP: https://resend.com/docs/send-with-smtp
- Production access: https://resend.com/docs/knowledge-base/does-resend-require-production-approval
- Domain verification: https://resend.com/docs/knowledge-base/what-if-my-domain-is-not-verifying

### Brevo

- Domain authentication: https://help.brevo.com/hc/en-us/articles/12163873383186-Authenticate-your-domain-with-Brevo-Brevo-code-DKIM-DMARC
- SMTP setup: https://help.brevo.com/hc/en-us/articles/7924908994450-Send-transactional-emails-using-Brevo-SMTP
- SMTP keys: https://help.brevo.com/hc/en-us/articles/7959631848850-Create-and-manage-your-SMTP-keys
- SMTP ports: https://help.brevo.com/hc/en-us/articles/10905415650322-Which-SMTP-port-should-I-use-Port-587-465-or-2525

### Postmark

- Getting started / sender signatures: https://postmarkapp.com/support/article/1002-getting-started-with-postmark
- SMTP details: https://postmarkapp.com/support/article/811-what-are-the-smtp-details-api-tokens-i-should-be-using
- Sender signatures: https://postmarkapp.com/support/article/adding-sender-signatures
- Domain verification: https://postmarkapp.com/support/article/1046-how-do-i-verify-a-domain

### Mailgun

- Add domain: https://help.mailgun.com/hc/en-us/articles/203637190-How-can-I-add-or-delete-a-domain
- Domain verification: https://help.mailgun.com/hc/en-us/articles/32884702360603-Domain-Verification-Setup-Guide
- SMTP credentials: https://help.mailgun.com/hc/en-us/articles/203380100-Where-can-I-find-my-API-keys-and-SMTP-credentials
- Manage SMTP credentials: https://help.mailgun.com/hc/en-us/articles/203409084-Adding-SMTP-credentials

### Amazon SES

- Verified identities: https://docs.aws.amazon.com/ses/latest/dg/verify-addresses-and-domains.html
- SMTP credentials: https://docs.aws.amazon.com/ses/latest/dg/smtp-credentials.html
- SMTP usage: https://docs.aws.amazon.com/ses/latest/dg/send-email-smtp.html
- Move out of sandbox: https://docs.aws.amazon.com/ses/latest/dg/request-production-access.html
