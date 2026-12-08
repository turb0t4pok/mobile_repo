import { escapeHtml, formatDateShort, formatDuration, formatPrice, formatTime, plural, statusLabel, statusTone } from "./utils.js";

const ICONS = {
  search: '<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>',
  ticket: '<path d="M4 8a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v2a2 2 0 0 0 0 4v2a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-2a2 2 0 0 0 0-4z"/><path d="M14 7v10" stroke-dasharray="2 2"/>',
  user: '<circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/>',
  sparkles: '<path d="m12 3 1.8 4.2L18 9l-4.2 1.8L12 15l-1.8-4.2L6 9l4.2-1.8z"/><path d="m19 15 .9 2.1L22 18l-2.1.9L19 21l-.9-2.1L16 18l2.1-.9z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  moon: '<path d="M21 12.8A8.5 8.5 0 1 1 11.2 3 7 7 0 0 0 21 12.8z"/>',
  arrowRight: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  arrowLeft: '<path d="M19 12H5M11 18l-6-6 6-6"/>',
  swap: '<path d="M7 4v13M3 13l4 4 4-4"/><path d="M17 20V7M13 11l4-4 4 4"/>',
  bus: '<rect x="4" y="4" width="16" height="13" rx="3"/><path d="M4 11h16M8 17v3M16 17v3"/><circle cx="8" cy="14" r="1"/><circle cx="16" cy="14" r="1"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  seat: '<path d="M7 4a2 2 0 0 1 2 2v7h6V6a2 2 0 1 1 4 0v9a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3V6a2 2 0 0 1 1-2z"/><path d="M5 21v-3M19 21v-3"/>',
  check: '<path d="m5 13 4 4L19 7"/>',
  shield: '<path d="M12 3 5 6v6c0 4.5 3 7.5 7 9 4-1.5 7-4.5 7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  wifiOff: '<path d="M3 3l18 18"/><path d="M8.5 8.5A11 11 0 0 1 21 9M3 9a11 11 0 0 1 3.5-1.6M6.5 12.5a7 7 0 0 1 3-1.2M10 16a3 3 0 0 1 4 0"/>',
  qr: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><path d="M14 14h3v3h-3zM20 14v2M14 20h2M20 19v2"/>',
  download: '<path d="M12 3v12M7 10l5 5 5-5"/><path d="M4 21h16"/>',
  refund: '<path d="M3 12a9 9 0 1 0 3-6.7"/><path d="M3 4v5h5"/><path d="M12 8v8M9 10h5a1.5 1.5 0 0 1 0 3h-4a1.5 1.5 0 0 0 0 3h5"/>',
  x: '<path d="M6 6l12 12M18 6 6 18"/>',
  pin: '<path d="M12 21s7-5.3 7-11a7 7 0 1 0-14 0c0 5.7 7 11 7 11z"/><circle cx="12" cy="10" r="2.5"/>',
  calendar: '<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M8 3v4M16 3v4M3 10h18"/>',
  filter: '<path d="M4 6h16M7 12h10M10 18h4"/>',
  chevronDown: '<path d="m6 9 6 6 6-6"/>',
  chevronRight: '<path d="m9 6 6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  alert: '<path d="M12 3 2.5 20h19z"/><path d="M12 9v5M12 17h.01"/>',
  refresh: '<path d="M21 12a9 9 0 1 1-2.6-6.4"/><path d="M21 4v5h-5"/>',
  card: '<rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20M6 15h4"/>',
  lock: '<rect x="4" y="10" width="16" height="11" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/>',
  print: '<path d="M6 9V3h12v6M6 18H4a2 2 0 0 1-2-2v-5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2v5a2 2 0 0 1-2 2h-2"/><rect x="6" y="14" width="12" height="7"/>',
  copy: '<rect x="9" y="9" width="12" height="12" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>',
  logout: '<path d="M9 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h4"/><path d="M14 17l5-5-5-5M19 12H9"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.4-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.4l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4 1.7 1.7 0 0 0-1.6 1z"/>',
  external: '<path d="M14 3h7v7M21 3l-9 9"/><path d="M21 14v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h5"/>',
  clockArrow: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2M3 4v5h5"/>'
};

export function icon(name, size = 20, className = "") {
  return `<svg class="icon ${className}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[name] ?? ""}</svg>`;
}

export function tripCard(trip, { compact = false } = {}) {
  const soldOut = false;
  return `
    <a class="trip-card${compact ? " trip-card--compact" : ""}" href="#/trips/${trip.id}">
      <div class="trip-card__top">
        <span class="trip-card__date">${formatDateShort(trip.departure)}</span>
        ${trip.demo ? '<span class="badge badge--warning">демо</span>' : ""}
        <span class="trip-card__price">${formatPrice(trip.price)}</span>
      </div>
      <div class="trip-card__route">
        <div class="trip-card__point"><strong>${formatTime(trip.departure)}</strong><span>${escapeHtml(trip.from)}</span></div>
        <div class="trip-card__track">
          <span class="trip-card__duration">${formatDuration(trip.departure, trip.arrival)}</span>
          <i></i>
          <span class="trip-card__bus">${icon("bus", 13)} ${escapeHtml(trip.busModel)}</span>
        </div>
        <div class="trip-card__point trip-card__point--right"><strong>${formatTime(trip.arrival)}</strong><span>${escapeHtml(trip.to)}</span></div>
      </div>
      <span class="trip-card__cta">${soldOut ? "Мест нет" : "Выбрать место"} ${icon("arrowRight", 15)}</span>
    </a>
  `;
}

export function statusBanner(tone, title, text = "", action = "") {
  const icons = { success: "check", warning: "alert", danger: "alert", info: "info" };
  return `
    <div class="banner banner--${tone}" role="${tone === "danger" ? "alert" : "status"}">
      <span class="banner__icon">${icon(icons[tone] ?? "info", 17)}</span>
      <div><strong>${escapeHtml(title)}</strong>${text ? `<p>${text}</p>` : ""}</div>
      ${action}
    </div>
  `;
}

export function emptyState(iconName, title, text, action = "") {
  return `
    <div class="empty">
      <span class="empty__icon">${icon(iconName, 28)}</span>
      <h2>${escapeHtml(title)}</h2>
      <p>${text}</p>
      ${action}
    </div>
  `;
}

export function tripSkeletons(count = 3) {
  return Array.from({ length: count }, () => `
    <div class="skeleton-card">
      <span class="skeleton skeleton--sm"></span>
      <span class="skeleton skeleton--route"></span>
      <span class="skeleton skeleton--line"></span>
    </div>
  `).join("");
}

export function seatMap(seats, selectedId) {
  const rows = [];
  const sorted = [...seats].sort((a, b) => a.number - b.number);
  for (let index = 0; index < sorted.length; index += 4) rows.push(sorted.slice(index, index + 4));
  return `
    <div class="seat-map">
      <div class="seat-map__front"><span>${icon("bus", 15)} Водитель</span><span>Вход</span></div>
      <div class="seat-map__cabin">
        ${rows.map((row) => {
          const cell = (seat) => `
            <button type="button" class="seat${selectedId === seat.id ? " is-selected" : ""}${seat.available ? "" : " is-taken"}"
              data-seat-id="${seat.id}" ${seat.available ? "" : "disabled"} aria-pressed="${selectedId === seat.id}" aria-label="Место ${seat.number}, ${seat.available ? "свободно" : "занято"}">
              ${icon("seat", 15)}<span>${seat.number}</span>
            </button>`;
          return `<div class="seat-map__row"><div class="seat-map__side">${row.slice(0, 2).map(cell).join("")}</div><div class="seat-map__aisle"></div><div class="seat-map__side">${row.slice(2).map(cell).join("")}</div></div>`;
        }).join("")}
      </div>
      <div class="seat-map__legend"><span><i class="dot dot--free"></i>свободно</span><span><i class="dot dot--selected"></i>выбрано</span><span><i class="dot dot--taken"></i>занято</span></div>
    </div>
  `;
}

export function bookingSummary(trip, seat) {
  return `
    <div class="summary-route">
      <div><span>${formatTime(trip.departure)}</span><strong>${escapeHtml(trip.from)}</strong></div>
      <span class="summary-route__icon">${icon("bus", 15)}</span>
      <div class="summary-route__right"><span>${formatTime(trip.arrival)}</span><strong>${escapeHtml(trip.to)}</strong></div>
    </div>
    <dl class="summary-list">
      <div><dt>Дата</dt><dd>${formatDateShort(trip.departure)}</dd></div>
      <div><dt>В пути</dt><dd>${formatDuration(trip.departure, trip.arrival)}</dd></div>
      <div><dt>Автобус</dt><dd>${escapeHtml(trip.busModel)}</dd></div>
      <div><dt>Место</dt><dd>${seat ? `№ ${seat.number}` : "не выбрано"}</dd></div>
    </dl>
    <div class="summary-total"><span>Итого</span><strong>${formatPrice(trip.price)}</strong></div>
  `;
}

export function ticketRow(ticket, trip) {
  const tone = statusTone(ticket.status);
  return `
    <a class="ticket-row" href="#/tickets/${ticket.id}">
      <div class="ticket-row__date"><strong>${trip ? formatDateShort(trip.departure).split(" ")[1] : "—"}</strong><span>${trip ? formatDateShort(trip.departure).split(" ").slice(2).join(" ") : ""}</span></div>
      <div class="ticket-row__main">
        <div class="ticket-row__top"><strong>${escapeHtml(trip?.from ?? "Маршрут")} → ${escapeHtml(trip?.to ?? "")}</strong><span class="badge badge--${tone}">${statusLabel(ticket.status)}</span></div>
        <p>${trip ? `${formatTime(trip.departure)} → ${formatTime(trip.arrival)} · место ${ticket.seatNumber ?? "—"}` : "Детали недоступны"}</p>
        <span class="ticket-row__qr">${icon("qr", 14)} ${escapeHtml(ticket.qr)}</span>
      </div>
      <span class="ticket-row__arrow">${icon("chevronRight", 17)}</span>
    </a>
  `;
}

export function seatsSummary(seats) {
  const free = seats.filter((seat) => seat.available).length;
  return `${free} ${plural(free, "свободное место", "свободных места", "свободных мест")} из ${seats.length}`;
}
