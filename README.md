# KVITOK Mobile (PWA)

Мобильное приложение на HTML5/CSS3/ES-модулях. Устанавливается как PWA,
работает офлайн, показывает QR-билет из локального кэша.

## Запуск

```bash
python -m http.server 5174
# http://127.0.0.1:5174
```

Или любой статический сервер. Service worker регистрируется автоматически.

## Экраны

| Маршрут | Экран |
|---|---|
| `#/` | Поиск, популярные направления, ближайшие рейсы |
| `#/trips?...` | Результаты, чипы дат, фильтр цены, сортировка |
| `#/trips/:id` | Схема мест, выбор, sticky CTA |
| `#/checkout` | Пассажир, оплата, подтверждение |
| `#/tickets` | Предстоящие/архив, офлайн-кэш |
| `#/tickets/:id` | QR (qrcodejs), печать, возврат |
| `#/login` | Вход/регистрация |
| `#/assistant` | AI-помощник и быстрые запросы |
| `#/profile` | Аккаунт, тема, установка, кэш |
| `#/help` | Правила возврата, FAQ, Swagger |

## Особенности

- Нижняя фиксированная навигация и safe-area-inset.
- Тач-цели ≥ 44×44, активные состояния, отсутствие горизонтального скролла с 320 px.
- Схема салона 2+2 с `aria-pressed` и недоступными местами.
- Билет и QR сохраняются в `localStorage` и service worker. Если сервер недоступен
  или демо-рейс отсутствует в API, демо-оплата сохраняет локальный билет
  (`kvitok.mobile.localTickets`), а вход создаёт локальную демо-сессию (`local-…`).
- AI-помощник подключается к OpenAI-совместимой LLM (function calling по рейсам,
  местам, билетам и возврату); URL, модель и ключ задаются в чате выше и хранятся
  только на устройстве (`kvitok.mobile.aiConfig`). Есть пресеты провайдеров
  (DeepSeek, OpenAI, OpenRouter, Ollama) и кнопка «Проверить подключение». Для
  DeepSeek: URL `https://api.deepseek.com`, модель `deepseek-chat`. Без ключа или
  при ошибке LLM отвечает встроенный движок на правилах.
- Service worker версионирует кэш, отдаёт статику network-first с офлайн-фолбэком
  и обновляет старые открытые вкладки при выходе новой версии.
- Тёмная тема, `prefers-reduced-motion`, автономная работа.
- QR генерируется локально (`vendor/qrcode.min.js`), без внешнего сервиса.

## Тесты

```bash
npm run lint   # node --check + node --test
npm test       # 12 тестов
```

Lighthouse mobile: Performance 92, Accessibility 100, Best Practices 100, SEO 100.

## Структура

```
index.html
js/app.js        контроллер экранов и роутинг
js/api.js        REST-клиент
js/data.js       загрузка + кэш + fallback
js/utils.js      форматирование, валидация, storage
js/views.js      HTML-шаблоны и SVG-иконки
js/assistant.js  разбор запросов AI-помощника (правила)
js/ai.js         LLM-режим помощника: настройки, tools, function calling
js/local.js      локальные демо-билеты и офлайн-сессия
styles/          tokens/base/components/screens
vendor/          qrcode.min.js
sw.js            service worker
manifest.webmanifest
tests/
```

Скриншоты: `../docs/screenshots/mobile-*.png`.
