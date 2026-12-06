# BORUN QURAN — подключение настоящих аятов

Фронтенд уже умеет показывать аяты, полученные через отдельный серверный модуль. Файл `worker.js` — Cloudflare Worker, который безопасно обращается к Quran Foundation.

## Почему нужен сервер

Quran Foundation Content API использует OAuth2 Client Credentials. Секрет нельзя помещать в HTML, JavaScript браузера, приложение Android или публичный GitHub. Worker хранит его в секретах окружения и отдаёт приложению только данные аятов.

Официальные инструкции:
- https://api-docs.quran.com/docs/quickstart/
- https://api-docs.quran.com/docs/quickstart/manual-authentication/
- https://api-docs.quran.com/docs/content_apis_versioned/4.0.0/verses-by-range/

## Что нужно сделать один раз

1. Создать приложение типа **Backend/server** в Quran Foundation Developer Console: https://quran.com/developers
2. Включить Client Credentials и разрешения чтения Quran content и translations.
3. Сохранить выданные `client_id` и `client_secret`. Никому не отправлять их и не добавлять в GitHub.
4. Создать Cloudflare Worker с именем `borun-quran-api` и вставить содержимое `worker.js`.
5. В настройках Worker → Variables and Secrets добавить:
   - Secret `QF_CLIENT_ID` — выданный Client ID.
   - Secret `QF_CLIENT_SECRET` — выданный Client Secret.
6. Развернуть Worker. Адрес будет похож на `https://borun-quran-api.<твой-аккаунт>.workers.dev`.
7. В `index.html` заменить `https://YOUR-WORKER.workers.dev` в строке `API_BASE` на точный адрес своего Worker.
8. Сохранить изменение в GitHub.

## Проверка

Открой в браузере адрес:

`https://ТВОЙ-WORKER.workers.dev/api/surah/1`

При корректной настройке вернётся JSON с аятами суры Аль-Фатиха:
- `arabic` — арабский текст Uthmani;
- `translation` — русский перевод, если он доступен в каталоге API;
- `transliteration` — ресурс полной транслитерации Quran Foundation (ресурс 57).

Если в каталоге нет русского перевода, Worker сообщит об этом и не подставит случайный текст. Транслитерация ресурса 57 отображается в исходной орфографии поставщика; она не обещает кириллическую запись.

## Важно о полноте данных

Производственная среда Quran Foundation содержит все 114 сур. Предварительная среда содержит только суры 1 и 2. Для реального приложения используй Production credentials и соблюдай условия источника. Проверяй название и автора выбранного русского перевода перед публикацией.
