import * as api from "./api.js";
import { loadSeats, loadTickets, loadTrips, findTrip } from "./data.js";
import {
  createLocalSession, createLocalTicket, getLocalTickets, isFallbackError, isLocalTicket, isLocalToken, isNetworkError,
  localRefundQuote, mergeLocalTickets, refundLocalTicket
} from "./local.js";
import { AI_PRESETS, clearAiConfig, getAiConfig, isAiEnabled, runAiAssistant, saveAiConfig, suggestAiModel, testAiConnection } from "./ai.js";
import {
  KEYS, addDaysKey, cacheGet, cacheSet, dateKey, escapeHtml, formatDate, formatDateShort,
  formatDuration, formatPrice, formatTime, initials, isPast, plural, readStorage, statusLabel,
  statusTone, todayKey, validateAuth, validateSearch, writeStorage
} from "./utils.js";
import { icon, emptyState, seatMap, statusBanner, ticketRow, tripCard, tripSkeletons, bookingSummary } from "./views.js";
import { parseAssistantMessage, QUICK_PROMPTS, CITY_CATALOG, findCity } from "./assistant.js";

const screen = document.getElementById("screen");
const tabbar = document.getElementById("tabbar");
const toastEl = document.getElementById("toast");
const modalRoot = document.getElementById("modal-root");
const headerTitle = document.getElementById("header-title");
const themeToggle = document.getElementById("theme-toggle");
const profileLink = document.getElementById("profile-link");
const offlineChip = document.getElementById("offline-chip");

const state = {
  auth: readStorage(KEYS.auth, null),
  theme: localStorage.getItem(KEYS.theme) || (window.matchMedia?.("(prefers-color-scheme: dark)")?.matches ? "dark" : "light"),
  route: { path: "/", params: new URLSearchParams() },
  offline: !navigator.onLine,
  catalog: null,
  tickets: null,
  ticketsSavedAt: null,
  currentTrip: null,
  seats: null,
  selectedSeat: null,
  booking: readStorage(KEYS.booking, null),
  pendingOrder: null,
  messages: readStorage(KEYS.chat, []),
  installPrompt: null,
  navId: 0,
  toastTimer: null
};

const TABS = [
  { href: "#/", label: "Поиск", icon: "search", match: "/" },
  { href: "#/tickets", label: "Билеты", icon: "ticket", match: "/tickets" },
  { href: "#/assistant", label: "Помощник", icon: "sparkles", match: "/assistant" },
  { href: "#/profile", label: "Профиль", icon: "user", match: "/profile" }
];

function go(path) {
  const target = path.startsWith("#") ? path : `#${path}`;
  if (location.hash === target) render();
  else location.hash = target;
}

function parseRoute() {
  const raw = location.hash.replace(/^#/, "") || "/";
  const [path, query = ""] = raw.split("?");
  return { path: path || "/", params: new URLSearchParams(query) };
}

function applyTheme() {
  document.documentElement.dataset.theme = state.theme;
  document.documentElement.style.colorScheme = state.theme;
  themeToggle.innerHTML = icon(state.theme === "dark" ? "sun" : "moon", 20);
  themeToggle.setAttribute("aria-label", state.theme === "dark" ? "Включить светлую тему" : "Включить тёмную тему");
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute("content", state.theme === "dark" ? "#070c19" : "#f6f3ea");
}

function toggleTheme() {
  state.theme = state.theme === "dark" ? "light" : "dark";
  writeStorage(KEYS.theme, state.theme);
  applyTheme();
}

function updateChrome() {
  const user = state.auth?.user;
  profileLink.textContent = user ? (initials(user.name) || "K") : "K";
  profileLink.setAttribute("aria-label", user ? `Профиль ${user.name}` : "Войти в аккаунт");
  profileLink.href = user ? "#/profile" : "#/login";
  offlineChip.hidden = !state.offline;
}

function renderTabbar(path) {
  tabbar.innerHTML = TABS.map((tab) => {
    const active = tab.match === "/" ? path === "/" : path.startsWith(tab.match);
    return `<a class="tabbar__item${active ? " is-active" : ""}" href="${tab.href}" ${active ? 'aria-current="page"' : ""}>${icon(tab.icon, 21)}<span>${tab.label}</span></a>`;
  }).join("");
}

function setHeader(title) {
  headerTitle.textContent = title;
}

function setScreen(html) {
  screen.classList.remove("screen--anim");
  void screen.offsetWidth;
  screen.classList.add("screen--anim");
  screen.innerHTML = html;
}

function toast(message, tone = "info") {
  toastEl.textContent = message;
  toastEl.className = `toast toast--${tone} is-visible`;
  clearTimeout(state.toastTimer);
  state.toastTimer = setTimeout(() => toastEl.classList.remove("is-visible"), 3600);
}

function saveAuth(response) {
  state.auth = { token: response.access_token, user: response.user };
  writeStorage(KEYS.auth, state.auth);
  updateChrome();
}

function logout() {
  state.auth = null;
  writeStorage(KEYS.auth, null);
  state.tickets = null;
  updateChrome();
  toast("Вы вышли из аккаунта");
  go("/");
}

function currentYear() {
  return new Date().getFullYear();
}

function futureTrips(items) {
  return items.filter((trip) => trip.status !== "cancelled" && !isPast(trip.departure));
}

function route() {
  state.route = parseRoute();
  state.navId += 1;
  const current = state.navId;
  if (modalRoot.innerHTML) {
    modalRoot.innerHTML = "";
    document.body.classList.remove("locked");
  }
  updateChrome();
  renderTabbar(state.route.path);
  window.scrollTo({ top: 0 });
  const path = state.route.path;
  if (path === "/") return renderHome(current);
  if (path === "/trips") return renderTrips(current);
  if (/^\/trips\/[^/]+$/.test(path)) return renderSeats(current, Number(path.split("/")[2]));
  if (path === "/checkout") return renderCheckout(current);
  if (path === "/tickets") return renderTickets(current);
  if (/^\/tickets\/[^/]+$/.test(path)) return renderTicket(current, path.split("/")[2]);
  if (path === "/login") return renderLogin(current);
  if (path === "/assistant") return renderAssistant(current);
  if (path === "/profile") return renderProfile(current);
  if (path === "/help") return renderHelp(current);
  setHeader("Страница не найдена");
  setScreen(emptyState("search", "Страница не найдена", "Похоже, ссылка устарела.", '<a class="btn btn--primary" href="#/">На главную</a>'));
}

/* ================= HOME ================= */
async function renderHome(navId) {
  setHeader("Билеты на автобус");
  const last = readStorage("kvitok.mobile.lastSearch", null);
  const dates = [todayKey(), addDaysKey(1), addDaysKey(2)];
  setScreen(`
    <section class="home-hero">
      <div class="home-hero__content">
        <span class="eyebrow">${icon("sparkles", 13)} Билеты без очередей</span>
        <h1>Куды <span>едзем?</span></h1>
        <p>Найдите рейс, выберите место и получите QR-билет на телефон. Работает офлайн.</p>
        <div class="home-hero__points">
          <span>${icon("check", 13)} Онлайн-оплата</span>
          <span>${icon("check", 13)} Выбор места</span>
          <span>${icon("check", 13)} Возврат</span>
        </div>
        <form class="search-card" id="search-form" novalidate>
          <div class="search-card__route">
            <div class="field">
              <label for="from-city">Откуда</label>
              <div class="field__control">${icon("pin", 16)}<input id="from-city" name="from" value="${escapeHtml(last?.from || "Мінск")}" list="cities" autocomplete="off" placeholder="Мінск" /></div>
              <span class="field__error" id="from-error"></span>
            </div>
            <button type="button" class="swap" id="swap-btn" aria-label="Поменять города местами">${icon("swap", 17)}</button>
            <div class="field">
              <label for="to-city">Куда</label>
              <div class="field__control">${icon("pin", 16)}<input id="to-city" name="to" value="${escapeHtml(last?.to || "Віцебск")}" list="cities" autocomplete="off" placeholder="Віцебск" /></div>
              <span class="field__error" id="to-error"></span>
            </div>
          </div>
          <div class="search-card__meta">
            <div class="field">
              <label for="trip-date">Дата</label>
              <div class="field__control">${icon("calendar", 16)}<input id="trip-date" name="date" type="date" min="${todayKey()}" value="${last?.date || dates[0]}" /></div>
            </div>
            <div class="field">
              <label for="passengers">Пассажиры</label>
              <div class="field__control">${icon("user", 16)}<select id="passengers" name="passengers"><option value="1">1 пассажир</option><option value="2">2 пассажира</option><option value="3">3 пассажира</option><option value="4">4 пассажира</option></select></div>
            </div>
          </div>
          <button type="submit" class="btn btn--primary">${icon("search", 18)} Найти билеты</button>
        </form>
      </div>
    </section>

    <div class="section-title"><h2>Популярные направления</h2><a href="#/trips">Все ${icon("chevronRight", 12)}</a></div>
    <div class="popular-row">
      ${[["Мінск", "Віцебск", 31], ["Мінск", "Брэст", 25], ["Мінск", "Гродна", 22.8], ["Мінск", "Гомель", 28.5]].map(([from, to, price]) => `
        <a class="popular-card" href="#/trips?from=${encodeURIComponent(from)}&to=${encodeURIComponent(to)}&date=${dates[0]}">
          <strong>${from} ${icon("arrowRight", 12)} ${to}</strong><span>от ${formatPrice(price)}</span>
        </a>`).join("")}
    </div>

    <div class="section-title"><h2>Ближайшие рейсы</h2><a href="#/trips?date=${dates[0]}">Смотреть все ${icon("chevronRight", 12)}</a></div>
    <div id="home-trips">${tripSkeletons(1)}</div>

    <div class="promo-card">
      <span class="promo-card__icon">${icon("qr", 21)}</span>
      <div><strong>Билет в телефоне</strong><p>QR сохраняется и открывается без интернета</p></div>
      ${icon("chevronRight", 18)}
    </div>

    <div class="section-title"><h2>Почему KVITOK</h2></div>
    <div class="features-row">
      <div class="feature-tile"><span class="feature-tile__icon">${icon("shield", 18)}</span><strong>Безопасно</strong><span>Оплата картой или ЕРИП, демо-режим без списаний</span></div>
      <div class="feature-tile"><span class="feature-tile__icon">${icon("seat", 18)}</span><strong>Своё место</strong><span>Схема салона 2+2 и свободные места онлайн</span></div>
      <div class="feature-tile"><span class="feature-tile__icon">${icon("refund", 18)}</span><strong>Возврат</strong><span>Показываем сумму до подтверждения</span></div>
      <div class="feature-tile"><span class="feature-tile__icon">${icon("sparkles", 18)}</span><strong>AI-помощник</strong><span>Подберёт рейс по цене и времени</span></div>
    </div>

    <picture class="home-picture">
      <source type="image/avif" srcset="./images/hero-480.avif 480w" sizes="100vw" />
      <source type="image/webp" srcset="./images/hero-480.webp 480w" sizes="100vw" />
      <img src="./images/hero-480.png" width="480" height="300" loading="lazy" decoding="async" alt="Электронный билет KVITOK и карта маршрута" />
    </picture>

    <datalist id="cities">${CITY_CATALOG.map((city) => `<option value="${city.name}"></option>`).join("")}</datalist>
  `);

  const form = document.getElementById("search-form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const values = {
      from: form.from.value,
      to: form.to.value,
      date: form.date.value,
      passengers: Number(form.passengers.value)
    };
    const errors = validateSearch(values);
    document.getElementById("from-error").textContent = errors.from || "";
    document.getElementById("to-error").textContent = errors.to || "";
    if (Object.keys(errors).length) return;
    writeStorage("kvitok.mobile.lastSearch", values);
    go(`/trips?from=${encodeURIComponent(values.from)}&to=${encodeURIComponent(values.to)}&date=${values.date}&passengers=${values.passengers}`);
  });

  document.getElementById("swap-btn").addEventListener("click", () => {
    const from = form.from.value;
    form.from.value = form.to.value;
    form.to.value = from;
  });

  try {
    const result = await loadTrips({});
    if (navId !== state.navId) return;
    state.offline = result.offline;
    updateChrome();
    const items = futureTrips(result.items).sort((a, b) => new Date(a.departure) - new Date(b.departure)).slice(0, 2);
    document.getElementById("home-trips").innerHTML = result.offline
      ? `${statusBanner("warning", "Офлайн-режим", "Показаны сохранённые рейсы. Проверьте подключение.")}${items.map((trip) => tripCard(trip)).join("")}`
      : items.length
        ? items.map((trip) => tripCard(trip)).join("")
        : emptyState("bus", "Ближайших рейсов нет", "Выберите другую дату в поиске.", '<a class="btn btn--primary" href="#/trips">Все рейсы</a>');
  } catch (error) {
    if (navId !== state.navId) return;
    document.getElementById("home-trips").innerHTML = statusBanner("danger", "Не удалось загрузить", escapeHtml(error.message));
  }
}

/* ================= RESULTS ================= */
async function renderTrips(navId) {
  const from = state.route.params.get("from") || "";
  const to = state.route.params.get("to") || "";
  const date = state.route.params.get("date") || "";
  const passengers = state.route.params.get("passengers") || "1";
  const maxPrice = state.route.params.get("maxPrice") || "";
  setHeader(from && to ? `${from} — ${to}` : "Рейсы");
  setScreen(`
    <a class="back-link" href="#/">${icon("arrowLeft", 15)} Изменить поиск</a>
    <div class="page-title">
      <h1>${from && to ? `${escapeHtml(from)} — ${escapeHtml(to)}` : "Все рейсы"}</h1>
      <p>${date ? formatDate(date) : "Ближайшие даты"} · ${passengers} пасс.</p>
    </div>
    <div id="results-body">${tripSkeletons(3)}</div>
  `);

  const result = await loadTrips({ from, to, maxPrice });
  if (navId !== state.navId) return;
  state.offline = result.offline;
  updateChrome();

  const base = futureTrips(result.items);
  let dateFilter = date;
  let priceFilter = maxPrice;
  let sort = "departure";
  const dates = [...new Set(base.map((trip) => dateKey(trip.departure)))].slice(0, 4);

  const body = document.getElementById("results-body");

  const paint = () => {
    let items = base.filter((trip) => !dateFilter || dateKey(trip.departure) === dateFilter);
    if (priceFilter) items = items.filter((trip) => trip.price <= Number(priceFilter));
    items = [...items].sort((a, b) => {
      if (sort === "price") return a.price - b.price;
      if (sort === "duration") return (new Date(a.arrival) - new Date(a.departure)) - (new Date(b.arrival) - new Date(b.departure));
      return new Date(a.departure) - new Date(b.departure);
    });

    body.innerHTML = `
      ${result.offline ? statusBanner("warning", "Офлайн-режим", "Показаны сохранённые рейсы. Обновите страницу при появлении сети.") : ""}
      <div class="results-toolbar">
        <button type="button" class="chip${!dateFilter ? " is-active" : ""}" data-date="">Все даты</button>
        ${dates.map((key) => `<button type="button" class="chip${dateFilter === key ? " is-active" : ""}" data-date="${key}">${formatDateShort(`${key}T12:00:00`)}</button>`).join("")}
      </div>
      <details class="filter-panel">
        <summary>${icon("filter", 15)} Фильтры и сортировка</summary>
        <div class="filter-panel__body">
          <div class="field"><label for="price-filter">Цена до, BYN</label><input class="input" id="price-filter" type="number" min="1" step="0.5" value="${escapeHtml(priceFilter)}" placeholder="Любая" /></div>
          <div class="field"><label for="sort-filter">Сортировка</label><div class="field__control">${icon("filter", 15)}<select id="sort-filter"><option value="departure"${sort === "departure" ? " selected" : ""}>По времени</option><option value="price"${sort === "price" ? " selected" : ""}>По цене</option><option value="duration"${sort === "duration" ? " selected" : ""}>По длительности</option></select></div></div>
          <button type="button" class="btn btn--ghost btn--sm" id="reset-filters">${icon("refresh", 14)} Сбросить фильтры</button>
        </div>
      </details>
      <div class="results-meta"><strong>${items.length} ${plural(items.length, "рейс", "рейса", "рейсов")}</strong><span>${dateFilter ? formatDate(dateFilter) : "все даты"}</span></div>
      <div>${items.length ? items.map((trip) => tripCard(trip)).join("") : emptyState("bus", "Рейсов нет", "Попробуйте другую дату или снимите фильтр по цене.", '<button type="button" class="btn btn--primary" id="empty-reset">Показать все даты</button>')}</div>
      <div class="promo-card" style="margin-top:12px">
        <span class="promo-card__icon">${icon("sparkles", 20)}</span>
        <div><strong>Не нашли подходящий?</strong><p>Спросите AI-помощника — он подберёт по цене и времени</p></div>
      </div>
    `;

    body.querySelectorAll("[data-date]").forEach((button) => {
      button.addEventListener("click", () => {
        dateFilter = button.dataset.date;
        paint();
      });
    });
    body.querySelector("#price-filter")?.addEventListener("input", (event) => {
      priceFilter = event.target.value;
      paint();
      const input = body.querySelector("#price-filter");
      if (input) {
        input.focus();
        input.setSelectionRange(input.value.length, input.value.length);
      }
    });
    body.querySelector("#sort-filter")?.addEventListener("change", (event) => {
      sort = event.target.value;
      paint();
    });
    body.querySelector("#reset-filters")?.addEventListener("click", () => {
      dateFilter = "";
      priceFilter = "";
      sort = "departure";
      paint();
    });
    body.querySelector("#empty-reset")?.addEventListener("click", () => {
      dateFilter = "";
      paint();
    });
  };

  paint();
}

/* ================= SEATS ================= */
async function renderSeats(navId, tripId) {
  setHeader("Выбор места");
  setScreen(`
    <a class="back-link" href="#/trips">${icon("arrowLeft", 15)} Другие рейсы</a>
    <div id="seat-body">${tripSkeletons(1)}</div>
  `);

  const [catalog, seatResult] = await Promise.all([loadTrips({}), loadSeats(tripId)]);
  if (navId !== state.navId) return;
  const trip = findTrip(catalog.items, tripId);
  const body = document.getElementById("seat-body");

  if (!trip) {
    body.innerHTML = emptyState("bus", "Рейс не найден", "Вернитесь к списку и выберите другой рейс.", '<a class="btn btn--primary" href="#/trips">К рейсам</a>');
    return;
  }

  state.currentTrip = trip;
  state.seats = seatResult.items;
  state.selectedSeat = null;

  const paint = () => {
    const selected = state.selectedSeat;
    const free = state.seats.filter((seat) => seat.available).length;
    body.innerHTML = `
      ${seatResult.offline ? statusBanner("warning", "Демо-схема", "Сервер недоступен: места показаны из кэша.") : ""}
      <div class="seat-trip">
        <div class="seat-trip__head">
          <div><h1>${escapeHtml(trip.from)} — ${escapeHtml(trip.to)}</h1><p>${formatDate(trip.departure)} · ${formatTime(trip.departure)} → ${formatTime(trip.arrival)}</p></div>
          <span class="bus-tag">${icon("bus", 13)} ${escapeHtml(trip.busNumber || trip.busModel)}</span>
        </div>
        <div class="row-between"><span class="muted" style="font-size:.72rem">${escapeHtml(trip.busModel)}</span><strong style="font-size:.95rem">${formatPrice(trip.price)}</strong></div>
      </div>
      <section class="seat-section">
        <div class="seat-section__head"><h2>Выберите место</h2><span>${free} из ${state.seats.length}</span></div>
        <div id="seat-map-wrap">${seatMap(state.seats, selected?.id)}</div>
        <div class="seat-section__foot"><span>${icon("info", 12)} Место закрепляется на 15 минут</span><span>2 + 2 · ${state.seats.length} мест</span></div>
      </section>
      <div class="sticky-cta">
        <div class="sticky-cta__row"><span>${selected ? `Место № ${selected.number}` : "Место не выбрано"}</span><strong>${formatPrice(trip.price)}</strong></div>
        <button type="button" class="btn btn--primary" id="continue-btn" ${selected ? "" : "disabled"}>${state.auth ? "Перейти к оплате" : "Войти и продолжить"} ${icon("arrowRight", 17)}</button>
        ${selected ? "" : '<span class="sticky-cta__hint">Сначала выберите свободное место на схеме</span>'}
      </div>
    `;

    document.querySelectorAll("[data-seat-id]").forEach((button) => {
      button.addEventListener("click", () => {
        const seat = state.seats.find((item) => item.id === Number(button.dataset.seatId));
        if (!seat?.available) return;
        state.selectedSeat = seat;
        paint();
      });
    });

    document.getElementById("continue-btn")?.addEventListener("click", () => {
      if (!state.selectedSeat) return;
      state.booking = {
        trip: {
          id: trip.id, from: trip.from, to: trip.to, departure: trip.departure, arrival: trip.arrival,
          busModel: trip.busModel, busNumber: trip.busNumber, price: trip.price
        },
        seat: state.selectedSeat
      };
      state.pendingOrder = null;
      writeStorage(KEYS.booking, state.booking);
      if (!state.auth) go(`/login?next=${encodeURIComponent("/checkout")}`);
      else go("/checkout");
    });
  };

  paint();
}

/* ================= CHECKOUT ================= */
async function renderCheckout(navId) {
  setHeader("Оплата");
  const booking = state.booking;
  if (!booking) {
    setScreen(emptyState("seat", "Заказ не выбран", "Сначала выберите рейс и место.", '<a class="btn btn--primary" href="#/trips">Выбрать рейс</a>'));
    return;
  }
  if (!state.auth) {
    go(`/login?next=${encodeURIComponent("/checkout")}`);
    return;
  }
  const { trip, seat } = booking;
  const user = state.auth.user;
  setScreen(`
    <a class="back-link" href="#/trips/${trip.id}">${icon("arrowLeft", 15)} Выбор места</a>
    <div class="page-title"><h1>Оформление билета</h1><p>Оплата демонстрационная — деньги не списываются</p></div>
    <div id="checkout-alerts"></div>
    <form id="checkout-form" novalidate>
      <div class="checkout-card card">
        <div class="checkout-card__head"><h2><span class="step-dot">1</span> Пассажир</h2></div>
        <div class="checkout-grid">
          <div class="field"><label for="passenger-name">Имя и фамилия</label><input class="input" id="passenger-name" name="name" value="${escapeHtml(user.name)}" autocomplete="name" /></div>
          <div class="field"><label for="passenger-phone">Телефон</label><input class="input" id="passenger-phone" name="phone" type="tel" value="${escapeHtml(user.phone || "")}" placeholder="+375 (29) 000-00-00" autocomplete="tel" /></div>
          <div class="field"><label for="passenger-email">E-mail</label><input class="input" id="passenger-email" type="email" value="${escapeHtml(user.email)}" readonly /></div>
        </div>
      </div>
      <div class="checkout-card card">
        <div class="checkout-card__head"><h2><span class="step-dot">2</span> Оплата</h2><span class="badge badge--warning">демо</span></div>
        <div class="payment-list">
          ${[["card", "Банковская карта", "Visa · Mastercard · БЕЛКАРТ", "card"], ["erip", "ЕРИП", "По номеру заказа", "ticket"], ["applepay", "Apple / Google Pay", "Быстро на устройстве", "lock"]].map(([value, label, note, iconName], index) => `
            <label class="payment-item${index === 0 ? " is-selected" : ""}">
              <input type="radio" name="payment" value="${value}" ${index === 0 ? "checked" : ""} />
              <span class="payment-item__icon">${icon(iconName, 18)}</span>
              <span class="payment-item__text"><strong>${label}</strong><span>${note}</span></span>
            </label>`).join("")}
        </div>
        <p class="field__hint" style="margin-top:8px">${icon("lock", 12)} Платёжные данные не сохраняются</p>
      </div>
      <div class="checkout-card card">
        <div class="checkout-card__head"><h2><span class="step-dot">3</span> Подтверждение</h2></div>
        <label class="checkbox"><input type="checkbox" id="agreement" /><span>Согласен с <a href="#/help">правилами перевозки и возврата</a> и обработкой данных</span></label>
        <span class="field__error" id="agreement-error"></span>
      </div>
      <div class="checkout-summary card">
        <h2>Ваш билет</h2>
        ${bookingSummary(trip, seat)}
        <button type="submit" class="btn btn--primary btn--block" id="pay-btn">Оплатить ${formatPrice(trip.price)} ${icon("arrowRight", 17)}</button>
        <p class="sticky-cta__hint" style="margin-top:7px">${icon("shield", 12)} Безопасная демо-оплата</p>
      </div>
    </form>
  `);

  const form = document.getElementById("checkout-form");
  form.querySelectorAll(".payment-item").forEach((label) => {
    label.addEventListener("click", () => {
      form.querySelectorAll(".payment-item").forEach((item) => item.classList.remove("is-selected"));
      label.classList.add("is-selected");
    });
  });

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    const alerts = document.getElementById("checkout-alerts");
    const name = form.elements.namedItem("name").value.trim();
    const phone = form.elements.namedItem("phone").value.trim();
    const agreement = document.getElementById("agreement").checked;
    let valid = true;
    document.getElementById("agreement-error").textContent = agreement ? "" : "Подтвердите согласие";
    if (!agreement) valid = false;
    if (name.length < 2) {
      alerts.innerHTML = statusBanner("danger", "Укажите имя пассажира");
      valid = false;
    }
    if (!/^\+?[\d\s()-]{7,20}$/.test(phone)) {
      alerts.innerHTML = statusBanner("danger", "Проверьте телефон");
      valid = false;
    }
    if (!valid) return;

    const method = form.querySelector('input[name="payment"]:checked')?.value || "card";
    const button = document.getElementById("pay-btn");
    button.disabled = true;
    button.textContent = "Обрабатываем…";
    alerts.innerHTML = statusBanner("info", "Создаём заказ", "Закрепляем место и проводим оплату…");

    const finishLocal = (ticket) => {
      const tickets = mergeLocalTickets(cacheGet("tickets")?.data ?? []);
      cacheSet("tickets", tickets);
      state.tickets = tickets;
      state.pendingOrder = null;
      state.booking = null;
      writeStorage(KEYS.booking, null);
      toast("Оплата прошла. Билет сохранён", "success");
      go(`/tickets/${ticket.id}?new=1`);
    };

    try {
      if (isLocalToken(state.auth.token)) {
        const ticket = createLocalTicket({ trip, seat, method, user, passenger: { name, phone } });
        finishLocal(ticket);
        return;
      }
      try {
        if (!state.pendingOrder) {
          state.pendingOrder = await api.createOrder({ userId: user.id, tripId: trip.id, seatId: seat.id }, state.auth.token);
        }
        await api.payOrder(state.pendingOrder.id, method, state.auth.token);
        let tickets = [];
        try {
          tickets = await api.getTickets(state.auth.token);
          cacheSet("tickets", mergeLocalTickets(tickets));
        } catch {
          /* ticket page will retry */
        }
        const found = tickets.find((ticket) => ticket.orderId === state.pendingOrder.id);
        const ticketId = found?.id ?? state.pendingOrder.ticket_id;
        state.pendingOrder = null;
        state.booking = null;
        writeStorage(KEYS.booking, null);
        const merged = mergeLocalTickets(tickets);
        cacheSet("tickets", merged);
        state.tickets = merged;
        toast("Оплата прошла. Билет сохранён", "success");
        go(ticketId ? `/tickets/${ticketId}?new=1` : "/tickets");
        return;
      } catch (error) {
        if (!isFallbackError(error)) throw error;
        const ticket = createLocalTicket({ trip, seat, method, user, passenger: { name, phone } });
        finishLocal(ticket);
      }
    } catch (error) {
      if (error.status === 409) alerts.innerHTML = statusBanner("danger", "Место уже заняли", "Вернитесь и выберите другое место.");
      else if (error.status === 401) alerts.innerHTML = statusBanner("danger", "Сессия истекла", "Войдите снова, чтобы завершить оплату.");
      else if (error.status === 0) alerts.innerHTML = statusBanner("warning", "Связь прервалась", "Заказ мог быть создан. Повторите оплату — новый заказ не создаётся.");
      else alerts.innerHTML = statusBanner("danger", "Оплата не прошла", escapeHtml(error.message));
      button.disabled = false;
      button.innerHTML = `Повторить оплату ${icon("refresh", 16)}`;
    }
  });
}

/* ================= TICKETS LIST ================= */
async function renderTickets(navId) {
  setHeader("Мои билеты");
  if (!state.auth) {
    setScreen(emptyState("ticket", "Билеты в одном месте", "Войдите по e-mail, чтобы видеть билеты, открыть QR и оформить возврат.", '<a class="btn btn--primary" href="#/login?next=%2Ftickets">Войти по e-mail</a>'));
    return;
  }
  setScreen(`<div class="page-title"><h1>Мои билеты</h1><p>Загружаем поездки…</p></div>${tripSkeletons(2)}`);

  try {
    const [result, catalog] = await Promise.all([loadTickets(state.auth.token), loadTrips({})]);
    if (navId !== state.navId) return;
    state.tickets = result.items;
    state.ticketsSavedAt = result.savedAt;
    state.catalog = catalog.items;
    paintTickets(result);
  } catch (error) {
    if (navId !== state.navId) return;
    setScreen(`${emptyState("ticket", "Не удалось загрузить", escapeHtml(error.message), '<button class="btn btn--primary" id="retry">Повторить</button>')}`);
    document.getElementById("retry")?.addEventListener("click", () => renderTickets(++state.navId));
  }
}

function paintTickets(result = {}) {
  let tab = "active";
  const paint = () => {
    const tickets = state.tickets ?? [];
    const active = tickets.filter((ticket) => ["active", "valid"].includes(String(ticket.status).toLowerCase()));
    const archive = tickets.filter((ticket) => !["active", "valid"].includes(String(ticket.status).toLowerCase()));
    const shown = tab === "active" ? active : archive;
    setScreen(`
      <div class="page-title"><h1>Мои билеты</h1><p>${active.length ? `${active.length} ${plural(active.length, "предстоящая поездка", "предстоящие поездки", "предстоящих поездок")}` : "Предстоящих поездок нет"}</p></div>
      ${result.offline ? statusBanner("warning", "Офлайн-режим", "Показаны сохранённые билеты. Оплата и возврат недоступны.") : ""}
      <div class="segmented">
        <button type="button" data-tab="active" class="${tab === "active" ? "is-active" : ""}">Предстоящие · ${active.length}</button>
        <button type="button" data-tab="archive" class="${tab === "archive" ? "is-active" : ""}">Архив · ${archive.length}</button>
      </div>
      <div id="tickets-list">
        ${shown.length ? shown.map((ticket) => ticketRow(ticket, findTrip(state.catalog ?? [], ticket.tripId))).join("") : emptyState("ticket", tab === "active" ? "Пока нет поездок" : "Архив пуст", tab === "active" ? "Купите билет — он появится здесь сразу после оплаты." : "Возвращённые и использованные билеты хранятся здесь.", '<a class="btn btn--primary" href="#/">Найти рейс</a>')}
      </div>
      <div class="row-between" style="margin-top:14px;padding-top:12px;border-top:1px solid var(--line);font-size:.68rem;color:var(--muted)">
        <span>${result.savedAt ? `Обновлено ${formatDate(result.savedAt)} в ${formatTime(result.savedAt)}` : "Данные с сервера KVITOK"}</span>
        <button type="button" class="btn btn--ghost btn--sm" id="refresh-tickets">${icon("refresh", 13)} Обновить</button>
      </div>
    `);
    document.querySelectorAll("[data-tab]").forEach((button) => {
      button.addEventListener("click", () => {
        tab = button.dataset.tab;
        paint();
      });
    });
    document.getElementById("refresh-tickets")?.addEventListener("click", async (event) => {
      event.currentTarget.disabled = true;
      try {
        const fresh = await loadTickets(state.auth.token);
        state.tickets = fresh.items;
        state.ticketsSavedAt = fresh.savedAt;
        toast("Билеты обновлены", "success");
        paintTickets(fresh);
      } catch (error) {
        toast(error.message, "danger");
        event.currentTarget.disabled = false;
      }
    });
  };
  paint();
}

/* ================= TICKET DETAIL ================= */
async function renderTicket(navId, ticketId) {
  setHeader("Билет");
  if (!state.auth) {
    go(`/login?next=${encodeURIComponent(`/tickets/${ticketId}`)}`);
    return;
  }
  if (!state.tickets || !state.catalog) {
    setScreen(tripSkeletons(1));
    try {
      const [result, catalog] = await Promise.all([loadTickets(state.auth.token), loadTrips({})]);
      if (navId !== state.navId) return;
      state.tickets = result.items;
      state.ticketsSavedAt = result.savedAt;
      state.catalog = catalog.items;
    } catch (error) {
      setScreen(emptyState("ticket", "Билет не найден", escapeHtml(error.message), '<a class="btn btn--primary" href="#/tickets">Все билеты</a>'));
      return;
    }
  }
  const ticket = state.tickets.find((item) => String(item.id) === String(ticketId)) ?? (ticketId === "latest" ? state.tickets[0] : null);
  if (!ticket) {
    setScreen(emptyState("ticket", "Билет не найден", "Возможно, он был возвращён или ссылка устарела.", '<a class="btn btn--primary" href="#/tickets">Все билеты</a>'));
    return;
  }
  const trip = findTrip(state.catalog ?? [], ticket.tripId) ?? ticket.trip ?? null;
  const active = ["active", "valid"].includes(String(ticket.status).toLowerCase());
  const isNew = state.route.params.get("new") === "1";
  const tone = statusTone(ticket.status);

  setScreen(`
    <a class="back-link" href="#/tickets">${icon("arrowLeft", 15)} Все билеты</a>
    ${isNew && active ? statusBanner("success", "Билет оформлен", "Покажите QR при посадке. Билет доступен офлайн.") : ""}
    ${!active ? statusBanner("info", `Статус: ${statusLabel(ticket.status)}`, "QR-код недействителен.") : ""}
    <article class="ticket-card">
      <div class="ticket-card__head">
        <div class="ticket-card__brand"><strong>KVITOK</strong><span class="badge badge--${tone}">${statusLabel(ticket.status)}</span></div>
        ${active ? '<div class="ticket-card__qr" id="ticket-qr"></div>' : `<div class="ticket-card__qr">${icon("qr", 54)}</div>`}
        <code class="ticket-card__code">${escapeHtml(ticket.qr)}</code>
      </div>
      <div class="ticket-card__body">
        <div>
          <span class="eyebrow">Электронный билет</span>
          <h1 style="font-size:1.3rem;margin-top:3px">${escapeHtml(trip?.from ?? "Маршрут")} — ${escapeHtml(trip?.to ?? "")}</h1>
        </div>
        <div class="ticket-card__route">
          <div><span>${trip ? formatTime(trip.departure) : "—"}</span><strong>${escapeHtml(trip?.from ?? "—")}</strong><small>${trip ? formatDate(trip.departure) : ""}</small></div>
          <div class="ticket-card__route-mid">${icon("bus", 16)}<small>${trip ? formatDuration(trip.departure, trip.arrival) : ""}</small></div>
          <div class="ticket-card__route-end"><span>${trip ? formatTime(trip.arrival) : "—"}</span><strong>${escapeHtml(trip?.to ?? "—")}</strong><small>${trip ? formatDate(trip.arrival) : ""}</small></div>
        </div>
        <dl class="ticket-card__meta">
          <div><dt>Место</dt><dd>№ ${ticket.seatNumber ?? "—"}</dd></div>
          <div><dt>Автобус</dt><dd>${escapeHtml(trip?.busModel ?? "—")}</dd></div>
          <div><dt>Билет</dt><dd>#${ticket.id}</dd></div>
          <div><dt>Заказ</dt><dd>#${ticket.orderId ?? "—"}</dd></div>
          <div><dt>Номер</dt><dd>${escapeHtml(trip?.busNumber ?? "—")}</dd></div>
          <div><dt>Цена</dt><dd>${formatPrice(trip?.price)}</dd></div>
        </dl>
        <p class="ticket-card__note">${icon("shield", 12)} Действителен только на указанные рейс, дату и место.</p>
      </div>
    </article>
    <div class="ticket-actions">
      <button type="button" class="btn btn--dark" id="print-ticket">${icon("print", 16)} Печать</button>
      <button type="button" class="btn btn--ghost" id="copy-ticket">${icon("copy", 16)} Копировать</button>
      ${active ? `<button type="button" class="btn btn--ghost btn--wide" id="refund-ticket" style="color:var(--danger)">${icon("refund", 16)} Вернуть билет</button>` : ""}
    </div>
    <p class="field__hint" style="text-align:center;margin-top:10px">${icon("wifiOff", 12)} Открывается офлайн из сохранённого билета</p>
  `);

  if (active && window.QRCode) {
    const holder = document.getElementById("ticket-qr");
    if (holder) {
      holder.innerHTML = "";
      new window.QRCode(holder, {
        text: ticket.qr,
        width: 140,
        height: 140,
        colorDark: "#0b1020",
        colorLight: "#ffffff",
        correctLevel: window.QRCode.CorrectLevel.M
      });
    }
  }

  document.getElementById("print-ticket")?.addEventListener("click", () => window.print());
  document.getElementById("copy-ticket")?.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(ticket.qr);
      toast("Код билета скопирован", "success");
    } catch {
      toast("Не удалось скопировать", "danger");
    }
  });
  document.getElementById("refund-ticket")?.addEventListener("click", () => openRefundSheet(ticket, trip));
}

function openRefundSheet(ticket, trip) {
  modalRoot.innerHTML = `
    <div class="sheet-backdrop">
      <div class="sheet" role="dialog" aria-modal="true" aria-labelledby="refund-title">
        <div class="sheet__head"><h2 id="refund-title">Возврат билета #${ticket.id}</h2><button type="button" class="sheet__close" data-close>${icon("x", 18)}</button></div>
        <div id="refund-body">${statusBanner("info", "Считаем возврат", "Получаем сумму с сервера…")}</div>
      </div>
    </div>`;
  document.body.classList.add("locked");
  const close = () => {
    modalRoot.innerHTML = "";
    document.body.classList.remove("locked");
  };
  modalRoot.querySelector("[data-close]").addEventListener("click", close);
  modalRoot.querySelector(".sheet-backdrop").addEventListener("click", (event) => {
    if (event.target.classList.contains("sheet-backdrop")) close();
  });

  Promise.resolve()
    .then(() => (isLocalTicket(ticket) ? localRefundQuote(ticket) : api.getRefundQuote(ticket.id, state.auth.token)))
    .then((quote) => {
      const body = document.getElementById("refund-body");
      if (!body) return;
      body.innerHTML = `
        <p style="font-size:.8rem;margin-bottom:10px">${quote.refund_percent === 100 ? "До отправления более 24 часов — возврат" : quote.refund_percent === 50 ? "До отправления от 3 до 24 часов — возврат" : "До отправления менее 3 часов — возврат"} <strong>${quote.refund_percent}%</strong> стоимости.</p>
        <dl class="summary-list">
          <div><dt>Стоимость билета</dt><dd>${formatPrice(trip?.price)}</dd></div>
          <div><dt>Процент</dt><dd>${quote.refund_percent}%</dd></div>
          <div><dt>Удержание</dt><dd>${formatPrice(quote.commission)}</dd></div>
          <div><dt>К возврату</dt><dd><strong>${formatPrice(quote.refund_amount)}</strong></dd></div>
        </dl>
        <p class="field__hint">После подтверждения билет аннулируется. Деньги вернутся на способ оплаты до 5 рабочих дней.</p>
        <button type="button" class="btn btn--danger btn--block" id="confirm-refund">Подтвердить возврат</button>
        <button type="button" class="btn btn--ghost btn--block" data-close>Отмена</button>
      `;
      body.querySelectorAll("[data-close]").forEach((button) => button.addEventListener("click", close));
      document.getElementById("confirm-refund").addEventListener("click", async (event) => {
        event.currentTarget.disabled = true;
        event.currentTarget.textContent = "Оформляем…";
        try {
          if (isLocalTicket(ticket)) refundLocalTicket(ticket.id);
          else await api.refundTicket(ticket.id, state.auth.token);
          state.tickets = state.tickets.map((item) => item.id === ticket.id ? { ...item, status: "refunded" } : item);
          cacheSet("tickets", state.tickets);
          close();
          toast("Возврат оформлен", "success");
          renderTicket(++state.navId, ticket.id);
        } catch (error) {
          toast(error.message, "danger");
          event.currentTarget.disabled = false;
          event.currentTarget.textContent = "Подтвердить возврат";
        }
      });
    })
    .catch((error) => {
      const body = document.getElementById("refund-body");
      if (body) body.innerHTML = statusBanner("danger", "Возврат недоступен", escapeHtml(error.message));
    });
}

/* ================= LOGIN ================= */
function renderLogin(navId) {
  setHeader("Вход");
  const next = state.route.params.get("next") || "/tickets";
  if (state.auth) {
    setScreen(`
      <div class="auth-head"><span class="auth-head__icon">${icon("user", 26)}</span><h1>Вы уже вошли</h1><p>${escapeHtml(state.auth.user.name)} · ${escapeHtml(state.auth.user.email)}</p></div>
      <div class="auth-card card">
        <a class="btn btn--primary btn--block" href="#/tickets">Мои билеты</a>
        <button type="button" class="btn btn--ghost btn--block" id="logout-btn" style="margin-top:8px">Выйти</button>
      </div>
    `);
    document.getElementById("logout-btn").addEventListener("click", logout);
    return;
  }

  let mode = "login";
  const paint = () => {
    setScreen(`
      <div class="auth-head">
        <span class="auth-head__icon">${icon("shield", 26)}</span>
        <h1>Билеты под рукой</h1>
        <p>Войдите по e-mail, чтобы покупать билеты, хранить их офлайн и оформлять возврат.</p>
      </div>
      <div class="segmented" role="tablist">
        <button type="button" data-mode="login" class="${mode === "login" ? "is-active" : ""}" role="tab" aria-selected="${mode === "login"}">Вход</button>
        <button type="button" data-mode="register" class="${mode === "register" ? "is-active" : ""}" role="tab" aria-selected="${mode === "register"}">Регистрация</button>
      </div>
      <div class="auth-card card">
        <div id="auth-alert"></div>
        <form id="auth-form" novalidate>
          ${mode === "register" ? '<div class="field" style="margin-bottom:8px"><label for="auth-name">Имя и фамилия</label><input class="input" id="auth-name" name="name" autocomplete="name" placeholder="Иван Иванов" /></div><span class="field__error" id="name-error"></span>' : ""}
          <div class="field"><label for="auth-email">E-mail</label><input class="input" id="auth-email" name="email" type="email" inputmode="email" autocomplete="email" placeholder="you@example.com" /></div>
          <span class="field__error" id="email-error"></span>
          <button type="submit" class="btn btn--primary btn--block" id="auth-submit" style="margin-top:10px">${mode === "login" ? "Войти" : "Создать аккаунт"} ${icon("arrowRight", 16)}</button>
        </form>
        ${mode === "login" ? '<button type="button" class="auth-demo" id="demo-login">' + icon("sparkles", 15) + '<span>Демо-вход: <code>test.user@example.com</code></span></button>' : ""}
        <p class="auth-terms">Пароль не нужен: учебный API идентифицирует по e-mail. Продолжая, вы принимаете <a href="#/help">правила сервиса</a>.</p>
      </div>
    `);

    document.querySelectorAll("[data-mode]").forEach((button) => {
      button.addEventListener("click", () => {
        mode = button.dataset.mode;
        paint();
      });
    });
    document.getElementById("demo-login")?.addEventListener("click", () => {
      document.getElementById("auth-email").value = "test.user@example.com";
    });

    document.getElementById("auth-form").addEventListener("submit", async (event) => {
      event.preventDefault();
      const form = event.currentTarget;
      const values = {
        name: form.elements.namedItem("name")?.value ?? "",
        email: form.elements.namedItem("email").value
      };
      const errors = validateAuth(values, mode);
      document.getElementById("email-error").textContent = errors.email || "";
      if (document.getElementById("name-error")) document.getElementById("name-error").textContent = errors.name || "";
      if (Object.keys(errors).length) return;

      const submit = document.getElementById("auth-submit");
      submit.disabled = true;
      submit.textContent = "Подождите…";
      const alert = document.getElementById("auth-alert");
      try {
        let response;
        try {
          if (mode === "login") {
            response = await api.login(values.email.trim());
          } else {
            await api.register({ name: values.name.trim(), email: values.email.trim(), phone: null, role: "passenger" });
            response = await api.login(values.email.trim());
          }
        } catch (error) {
          if (!isNetworkError(error)) throw error;
          response = createLocalSession({
            email: values.email.trim(),
            name: mode === "register" ? values.name.trim() : undefined
          });
        }
        saveAuth(response);
        toast(mode === "login" ? "Добро пожаловать!" : "Аккаунт создан", "success");
        go(next.startsWith("/") ? next : "/tickets");
      } catch (error) {
        if (error.status === 404 && mode === "login") {
          alert.innerHTML = statusBanner("danger", "Аккаунт не найден", 'Зарегистрируйтесь или используйте демо-вход.');
        } else if (error.status === 400 || error.status === 409) {
          alert.innerHTML = statusBanner("danger", "E-mail уже занят", "Попробуйте войти.");
        } else {
          alert.innerHTML = statusBanner("danger", "Ошибка", escapeHtml(error.message));
        }
        submit.disabled = false;
        submit.innerHTML = `${mode === "login" ? "Войти" : "Создать аккаунт"} ${icon("arrowRight", 16)}`;
      }
    });
  };
  paint();
}

/* ================= ASSISTANT ================= */
async function renderAssistant(navId) {
  setHeader("AI-помощник");
  if (!state.messages.length) {
    state.messages = [{ id: Date.now(), role: "bot", text: "Привет! Я AI-помощник KVITOK. Найду рейс, покажу свободные места, рассчитаю возврат и открою ваши билеты. С чего начнём?" }];
  }
  const ai = getAiConfig();
  const aiEnabled = isAiEnabled(ai);
  setScreen(`
    <div class="chat-screen">
      <div class="chat-top">
        <span class="chat-top__avatar">${icon("sparkles", 18)}</span>
        <div><strong>KVITOK Assistant</strong><span><i class="online-dot"></i> ${aiEnabled ? `LLM · ${escapeHtml(ai.model)}` : "демо-режим · правила и API"}</span></div>
        <span class="badge badge--muted">${aiEnabled ? "AI" : "demo"}</span>
      </div>
      <details class="ai-config">
        <summary>${icon("settings", 14)} ${aiEnabled ? "Настройки AI" : "Подключить AI-модель"}</summary>
        <form id="ai-config-form" class="ai-config__form">
          <div class="ai-presets" role="group" aria-label="Быстрый выбор провайдера">
            ${AI_PRESETS.map((preset) => `<button type="button" class="chip${ai.apiUrl === preset.apiUrl && ai.model === preset.model ? " is-active" : ""}" data-ai-preset data-url="${escapeHtml(preset.apiUrl)}" data-model="${escapeHtml(preset.model)}">${escapeHtml(preset.label)}</button>`).join("")}
          </div>
          <div class="field"><label for="ai-url">API URL (OpenAI-совместимый)</label><input class="input" id="ai-url" autocomplete="off" value="${escapeHtml(ai.apiUrl)}" placeholder="https://api.deepseek.com" /></div>
          <div class="field"><label for="ai-model">Модель</label><input class="input" id="ai-model" autocomplete="off" value="${escapeHtml(ai.model)}" placeholder="deepseek-chat" /></div>
          <div class="field"><label for="ai-key">API-ключ</label><input class="input" id="ai-key" type="password" autocomplete="off" value="${escapeHtml(ai.apiKey)}" placeholder="sk-..." /></div>
          <p class="field__hint">DeepSeek: URL <code>https://api.deepseek.com</code>, модель <code>deepseek-chat</code> (reasoner не поддерживает функции). Также подойдут OpenAI, OpenRouter, Ollama и другие совместимые endpoint. Ключ хранится только на устройстве.</p>
          <p class="ai-config__status" id="ai-status" role="status" hidden></p>
          <div class="actions">
            <button type="submit" class="btn btn--primary btn--sm">Сохранить</button>
            <button type="button" class="btn btn--ghost btn--sm" id="ai-test">Проверить подключение</button>
            ${aiEnabled ? `<button type="button" class="btn btn--ghost btn--sm" id="ai-clear">Отключить AI</button>` : ""}
          </div>
        </form>
      </details>
      <div class="chat-messages" id="chat-messages"></div>
      <div class="chat-quick">${QUICK_PROMPTS.map((prompt) => `<button type="button" class="chip" data-prompt="${escapeHtml(prompt)}">${escapeHtml(prompt)}</button>`).join("")}</div>
      <form class="chat-form" id="chat-form">
        <label class="sr-only" for="chat-input">Сообщение помощнику</label>
        <input id="chat-input" autocomplete="off" placeholder="Мінск — Віцебск на завтра" />
        <button type="submit" class="btn btn--primary" aria-label="Отправить">${icon("arrowRight", 18)}</button>
      </form>
      <p class="chat-disclaimer">${aiEnabled ? "Ответы генерирует подключённая LLM через function calling; данные о рейсах, местах и билетах берутся из API." : "Демо-режим: помощник работает на встроенных правилах и API. Подключите LLM в настройках выше."}</p>
    </div>
  `);
  paintChat();

  const form = document.getElementById("chat-form");
  form.addEventListener("submit", (event) => {
    event.preventDefault();
    const input = document.getElementById("chat-input");
    sendChat(input.value);
    input.value = "";
  });
  document.querySelectorAll("[data-prompt]").forEach((button) => {
    button.addEventListener("click", () => sendChat(button.dataset.prompt));
  });
  document.getElementById("ai-config-form")?.addEventListener("submit", (event) => {
    event.preventDefault();
    const cfg = saveAiConfig({
      apiUrl: document.getElementById("ai-url")?.value ?? "",
      model: document.getElementById("ai-model")?.value ?? "",
      apiKey: document.getElementById("ai-key")?.value ?? ""
    });
    const enabled = isAiEnabled(cfg);
    toast(enabled ? `AI подключён: ${cfg.model}` : "Укажите API URL модели", enabled ? "success" : "warning");
    renderAssistant(navId);
  });
  const aiStatusEl = document.getElementById("ai-status");
  const showAiStatus = (tone, text) => {
    if (!aiStatusEl) return;
    aiStatusEl.hidden = !text;
    aiStatusEl.textContent = text || "";
    aiStatusEl.className = `ai-config__status${text ? ` ai-config__status--${tone}` : ""}`;
  };
  const aiUrlInput = document.getElementById("ai-url");
  const aiModelInput = document.getElementById("ai-model");
  document.querySelectorAll("[data-ai-preset]").forEach((button) => {
    button.addEventListener("click", () => {
      if (aiUrlInput) aiUrlInput.value = button.dataset.url ?? "";
      if (aiModelInput) aiModelInput.value = button.dataset.model ?? "";
      document.querySelectorAll("[data-ai-preset]").forEach((node) => node.classList.remove("is-active"));
      button.classList.add("is-active");
      showAiStatus("", "");
    });
  });
  aiUrlInput?.addEventListener("change", () => {
    if (!aiModelInput) return;
    const suggested = suggestAiModel(aiUrlInput.value, aiModelInput.value);
    if (suggested !== aiModelInput.value) aiModelInput.value = suggested;
  });
  aiModelInput?.addEventListener("change", () => {
    const suggested = suggestAiModel(aiUrlInput?.value ?? "", aiModelInput.value);
    if (suggested !== aiModelInput.value) aiModelInput.value = suggested;
  });
  document.getElementById("ai-test")?.addEventListener("click", async (event) => {
    const button = event.currentTarget;
    button.disabled = true;
    const label = button.textContent;
    button.textContent = "Проверяю…";
    showAiStatus("testing", "Проверяю подключение…");
    try {
      const result = await testAiConnection({
        apiUrl: aiUrlInput?.value ?? "",
        model: aiModelInput?.value ?? "",
        apiKey: document.getElementById("ai-key")?.value ?? ""
      });
      if (result.config) {
        if (aiUrlInput) aiUrlInput.value = result.config.apiUrl;
        if (aiModelInput) aiModelInput.value = result.config.model;
        const keyInput = document.getElementById("ai-key");
        if (keyInput) keyInput.value = result.config.apiKey;
      }
      showAiStatus("ok", `Подключение работает: ${result.model}${result.reply ? ` · ответ модели: ${result.reply}` : ""}`);
    } catch (error) {
      showAiStatus("error", `Ошибка подключения: ${error.message}`);
    } finally {
      button.disabled = false;
      button.textContent = label;
    }
  });
  document.getElementById("ai-clear")?.addEventListener("click", () => {
    clearAiConfig();
    toast("AI отключён — работает встроенный помощник");
    renderAssistant(navId);
  });
}

function paintChat() {
  const box = document.getElementById("chat-messages");
  if (!box) return;
  box.innerHTML = state.messages.map((message) => `
    <div class="msg msg--${message.role}">
      ${message.role === "bot" ? `<span class="msg__avatar">${icon("sparkles", 13)}</span>` : ""}
      <div class="msg__bubble">
        <p>${escapeHtml(message.text)}</p>
        ${message.offline ? `<span class="msg__note">Часть данных из офлайн-кэша.</span>` : ""}
        ${message.note ? `<span class="msg__note">${escapeHtml(message.note)}</span>` : ""}
        ${message.trips?.length ? `<div>${message.trips.map((trip) => tripCard(trip, { compact: true })).join("")}</div>` : ""}
        ${message.link ? `<a class="btn btn--sm btn--dark" href="${message.link.href}">${escapeHtml(message.link.label)} ${icon("arrowRight", 13)}</a>` : ""}
      </div>
    </div>
  `).join("") + (state.chatBusy ? `
    <div class="msg msg--bot"><span class="msg__avatar">${icon("sparkles", 13)}</span><div class="msg__bubble"><div class="typing" aria-label="Помощник печатает"><span></span><span></span><span></span></div></div></div>
  ` : "");
  box.scrollTop = box.scrollHeight;
}

async function answerWithRules(parsed) {
  let reply = { text: "" };
  try {
    if (parsed.intent === "greeting") {
      reply.text = `Здравствуйте${state.auth?.user ? `, ${state.auth.user.name.split(" ")[0]}` : ""}! Напишите направление и дату — например, «Мінск — Віцебск завтра».`;
    } else if (parsed.intent === "help" || parsed.intent === "empty") {
      reply.text = "Я умею искать рейсы, показывать места, открывать билеты и считать возврат. Попробуйте: «Мінск — Брэст до 30 BYN».";
    } else if (parsed.intent === "refund-policy") {
      reply.text = "Возврат: 100% за 24 часа и более, 50% за 3–24 часа, 0% менее чем за 3 часа. Сумма показывается до подтверждения.";
    } else if (parsed.intent === "tickets") {
      if (!state.auth) {
        reply = { text: "Билеты привязаны к аккаунту. Войдите по e-mail — и я покажу поездки.", link: { href: "#/login?next=%2Ftickets", label: "Войти" } };
      } else {
        const result = await loadTickets(state.auth.token);
        reply = result.items.length
          ? { text: `У вас ${result.items.length} ${plural(result.items.length, "билет", "билета", "билетов")}.`, link: { href: "#/tickets", label: "Открыть билеты" } }
          : { text: "Билетов пока нет. Могу найти рейс — напишите направление." };
      }
    } else if (parsed.intent === "seats") {
      const result = await loadSeats(parsed.tripId);
      const trip = findTrip(state.catalog ?? [], parsed.tripId);
      const free = result.items.filter((seat) => seat.available);
      reply = {
        text: trip
          ? `Рейс №${trip.id} (${trip.from} — ${trip.to}, ${formatDate(trip.departure)}): свободно ${free.length} мест (${free.slice(0, 8).map((seat) => "№" + seat.number).join(", ")}${free.length > 8 ? "…" : ""}).`
          : `Схема мест рейса №${parsed.tripId}: свободно ${free.length}.`,
        link: { href: `#/trips/${parsed.tripId}`, label: "Открыть схему" }
      };
    } else if (parsed.intent === "refund-quote") {
      if (!state.auth) {
        reply = { text: "Для расчёта возврата войдите в аккаунт.", link: { href: "#/login?next=%2Ftickets", label: "Войти" } };
      } else {
        const localTicket = (state.tickets ?? []).find((ticket) => String(ticket.id) === String(parsed.ticketId))
          ?? getLocalTickets().find((ticket) => String(ticket.id) === String(parsed.ticketId));
        const quote = localTicket && isLocalTicket(localTicket)
          ? localRefundQuote(localTicket)
          : await api.getRefundQuote(parsed.ticketId, state.auth.token);
        reply = { text: `По билету #${parsed.ticketId} вернут ${quote.refund_percent}% — ${formatPrice(quote.refund_amount)}, удержание ${formatPrice(quote.commission)}.`, link: { href: `#/tickets/${parsed.ticketId}`, label: "Открыть билет" } };
      }
    } else if (parsed.intent === "search") {
      if (!parsed.from || !parsed.to) {
        reply.text = "Уточните направление: например, «Мінск — Брэст на завтра до 30 BYN».";
      } else {
        const result = await loadTrips({ from: parsed.from, to: parsed.to, maxPrice: parsed.maxPrice });
        let found = futureTrips(result.items);
        if (parsed.date) found = found.filter((trip) => dateKey(trip.departure) === parsed.date);
        found = found.sort((a, b) => new Date(a.departure) - new Date(b.departure)).slice(0, 3);
        reply = found.length
          ? { text: `Нашёл ${found.length} ${plural(found.length, "рейс", "рейса", "рейсов")} ${parsed.from} — ${parsed.to}. Выберите подходящий:`, trips: found }
          : { text: `По маршруту ${parsed.from} — ${parsed.to} ничего не нашлось. Попробуйте другую дату или цену.` };
      }
    } else {
      reply.text = "Не понял запрос. Напишите направление и дату — например, «Мінск — Віцебск завтра».";
    }
  } catch (error) {
    reply = { text: `Не получилось: ${error.message}. Попробуйте ещё раз.` };
  }
  return reply;
}

async function sendChat(rawText) {
  const text = String(rawText || "").trim();
  if (!text || state.chatBusy) return;
  const history = state.messages
    .filter((message) => (message.role === "user" || message.role === "bot") && message.text)
    .slice(-8)
    .map((message) => ({ role: message.role === "user" ? "user" : "assistant", content: message.text }));
  state.messages.push({ id: Date.now(), role: "user", text });
  state.chatBusy = true;
  writeStorage(KEYS.chat, state.messages.slice(-40));
  paintChat();

  const parsed = parseAssistantMessage(text);
  const ai = getAiConfig();
  let reply;
  if (isAiEnabled(ai)) {
    try {
      const result = await runAiAssistant({
        text,
        history,
        token: state.auth?.token ?? null,
        isAuthenticated: Boolean(state.auth),
        user: state.auth?.user ?? null,
        config: ai
      });
      const calls = result.toolCalls ?? [];
      const link = calls.includes("get_my_tickets") || calls.includes("get_refund_quote")
        ? { href: "#/tickets", label: "Открыть билеты" }
        : undefined;
      reply = {
        text: result.text,
        trips: result.trips?.length ? result.trips : undefined,
        offline: result.offline || undefined,
        link
      };
    } catch (error) {
      reply = await answerWithRules(parsed);
      reply.note = `AI-модель недоступна (${error.message}). Ответил встроенный помощник.`;
    }
  } else {
    reply = await answerWithRules(parsed);
  }

  state.chatBusy = false;
  state.messages.push({ id: Date.now() + 1, role: "bot", ...reply });
  writeStorage(KEYS.chat, state.messages.slice(-40));
  paintChat();
}

/* ================= PROFILE ================= */
function renderProfile() {
  setHeader("Профиль");
  const user = state.auth?.user;
  const cache = cacheGet("tickets");
  setScreen(`
    <div class="page-title"><h1>Профиль</h1><p>Аккаунт, тема и офлайн-доступ</p></div>
    ${user ? `
      <div class="profile-head">
        <span class="avatar">${escapeHtml(initials(user.name) || "K")}</span>
        <div class="profile-head__info"><strong>${escapeHtml(user.name)}</strong><span>${escapeHtml(user.email)}</span><span class="badge badge--success" style="justify-self:start;margin-top:3px">Пассажир</span></div>
      </div>
      <div class="actions" style="margin-bottom:10px"><a class="btn btn--primary btn--sm" href="#/tickets">${icon("ticket", 15)} Билеты</a><button class="btn btn--ghost btn--sm" id="logout">${icon("logout", 15)} Выйти</button></div>
    ` : `
      <div class="profile-head">
        <span class="avatar">K</span>
        <div class="profile-head__info"><strong>Вы не вошли</strong><span>Войдите, чтобы видеть билеты и возвраты</span></div>
      </div>
      <div class="actions" style="margin-bottom:10px"><a class="btn btn--primary btn--sm" href="#/login">Войти</a><a class="btn btn--ghost btn--sm" href="#/login?mode=register">Регистрация</a></div>
    `}

    <section class="settings card">
      <h2>${icon("settings", 17)} Настройки</h2>
      <div class="setting-row">
        <div class="setting-row__text"><strong>Тема</strong><span>${state.theme === "dark" ? "Тёмная" : "Светлая"} · учитывается системная настройка</span></div>
        <button type="button" class="icon-btn" id="theme-row" aria-label="Переключить тему">${icon(state.theme === "dark" ? "sun" : "moon", 18)}</button>
      </div>
      <div class="setting-row">
        <div class="setting-row__text"><strong>Установить приложение</strong><span>${state.installPrompt ? "Добавьте KVITOK на главный экран" : "Через меню браузера → «Установить приложение»"}</span></div>
        <button type="button" class="btn btn--ghost btn--sm" id="install-btn">${icon("download", 14)} Установить</button>
      </div>
      <div class="setting-row">
        <div class="setting-row__text"><strong>Офлайн-билеты</strong><span>${cache?.data?.length ? `${cache.data.length} сохранено · ${formatDate(cache.savedAt)}` : "Сохраняются после открытия билета"}</span></div>
        <span class="badge badge--muted">кэш</span>
      </div>
    </section>

    <section class="settings card">
      <h2>${icon("external", 17)} Сервис</h2>
      <a class="setting-link" href="#/help">Правила возврата и FAQ ${icon("chevronRight", 15)}</a>
      <a class="setting-link" href="#/assistant">AI-помощник ${icon("chevronRight", 15)}</a>
      <a class="setting-link" href="https://hci-10-backend-api-group-2.onrender.com/docs" target="_blank" rel="noreferrer">Swagger API ${icon("external", 14)}</a>
      <a class="setting-link" href="https://www.figma.com/design/yMolrYqoi307B60FnS3Yfe/Kvitok" target="_blank" rel="noreferrer">Макеты Figma ${icon("external", 14)}</a>
    </section>
    <p class="field__hint" style="text-align:center">KVITOK Mobile 0.2.0 · PWA · HTML/CSS/JS</p>
  `);

  document.getElementById("logout")?.addEventListener("click", logout);
  document.getElementById("theme-row")?.addEventListener("click", () => {
    toggleTheme();
    renderProfile();
  });
  document.getElementById("install-btn")?.addEventListener("click", installApp);
}

async function installApp() {
  if (!state.installPrompt) {
    toast("Откройте меню браузера → «Установить приложение»");
    return;
  }
  state.installPrompt.prompt();
  const result = await state.installPrompt.userChoice;
  if (result.outcome === "accepted") toast("KVITOK установлен", "success");
  state.installPrompt = null;
}

/* ================= HELP ================= */
function renderHelp() {
  setHeader("Помощь");
  setScreen(`
    <a class="back-link" href="#/profile">${icon("arrowLeft", 15)} Профиль</a>
    <div class="page-title"><h1>Помощь и возврат</h1><p>Правила, ответы и состояние сервиса</p></div>

    <section class="help-card card">
      <h2>${icon("refund", 18)} Правила возврата</h2>
      <p>Процент зависит от времени до отправления. Сумма показывается до подтверждения.</p>
      <div class="refund-table">
        <div class="refund-row refund-row--head"><span>Когда</span><span>Возврат</span><span>Для 31 BYN</span></div>
        <div class="refund-row"><span>24 часа и более</span><strong>100%</strong><span>31,00 BYN</span></div>
        <div class="refund-row"><span>3–24 часа</span><strong>50%</strong><span>15,50 BYN</span></div>
        <div class="refund-row"><span>Менее 3 часов</span><strong>0%</strong><span>недоступен</span></div>
      </div>
    </section>

    <section class="help-card card">
      <h2>${icon("chat", 18)} Частые вопросы</h2>
      <div class="faq-list">
        ${[
          ["Нужен ли пароль?", "В учебном API вход по e-mail: сервер возвращает демо-токен. В продуктивной версии был бы одноразовый код."],
          ["Билет работает офлайн?", "Да. QR и данные поездки сохраняются на устройстве и в service worker."],
          ["Что если место заняли?", "Сервер проверяет место при создании заказа. При конфликте покажем ошибку и предложим выбрать другое."],
          ["Как вернуть билет?", "Откройте билет → «Вернуть билет» → проверьте сумму → подтвердите."]
        ].map(([q, a]) => `<details><summary>${q} ${icon("chevronDown", 15)}</summary><p>${a}</p></details>`).join("")}
      </div>
    </section>

    <section class="help-card card">
      <h2>${icon("info", 18)} Сервис</h2>
      <a class="setting-link" href="https://hci-10-backend-api-group-2.onrender.com/docs" target="_blank" rel="noreferrer">Swagger UI ${icon("external", 14)}</a>
      <a class="setting-link" href="https://github.com/fpmi-hci-2026/hci-10-project-group-2" target="_blank" rel="noreferrer">Backend и MCP ${icon("external", 14)}</a>
      <p class="field__hint" style="margin-top:8px">Оплата демонстрационная: реальные деньги не списываются.</p>
    </section>
  `);
}

/* ================= INIT ================= */
function init() {
  applyTheme();
  updateChrome();
  renderTabbar("/");
  themeToggle.addEventListener("click", toggleTheme);
  window.addEventListener("hashchange", route);
  window.addEventListener("online", () => {
    state.offline = false;
    updateChrome();
    toast("Соединение восстановлено", "success");
    route();
  });
  window.addEventListener("offline", () => {
    state.offline = true;
    updateChrome();
    toast("Нет сети: доступны сохранённые данные");
  });
  window.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    state.installPrompt = event;
  });
  window.addEventListener("appinstalled", () => {
    state.installPrompt = null;
    toast("KVITOK установлен", "success");
  });

  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js")
        .then((registration) => registration.update?.())
        .catch(() => {});
    });
  }

  route();
}

init();
