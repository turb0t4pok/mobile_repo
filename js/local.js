import { KEYS, readStorage, writeStorage } from "./utils.js";

const LOCAL_TICKET_BASE = 9000000;

export function isLocalToken(token) {
  return typeof token === "string" && token.startsWith("local-");
}

export function isNetworkError(error) {
  return !error?.status || error.status >= 500;
}

export function isFallbackError(error) {
  return !error?.status || error.status === 404 || error.status === 422 || error.status >= 500;
}

export function isLocalTicket(ticket) {
  return Boolean(ticket?.local) || Number(ticket?.id) >= LOCAL_TICKET_BASE;
}

export function getLocalTickets() {
  const list = readStorage(KEYS.localTickets, []);
  return Array.isArray(list) ? list : [];
}

function saveLocalTickets(tickets) {
  writeStorage(KEYS.localTickets, tickets);
}

function randomHex(length = 10) {
  let result = "";
  const alphabet = "0123456789ABCDEF";
  for (let index = 0; index < length; index += 1) {
    result += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return result;
}

export function createLocalTicket({ trip, seat, method = "card", user, passenger = {} }) {
  const tickets = getLocalTickets();
  const nextId = tickets.reduce(
    (max, ticket) => Math.max(max, Number(ticket.id) || LOCAL_TICKET_BASE),
    LOCAL_TICKET_BASE
  ) + 1;
  const ticket = {
    id: nextId,
    orderId: nextId,
    tripId: Number(trip.id),
    seatNumber: Number(seat.number),
    qr: `QR-DEMO-${randomHex(10)}`,
    status: "active",
    local: true,
    createdAt: new Date().toISOString(),
    method,
    price: Number(trip.price) || 0,
    passengerName: passenger.name ?? user?.name ?? "",
    passengerPhone: passenger.phone ?? user?.phone ?? "",
    trip: { ...trip }
  };
  saveLocalTickets([...tickets, ticket]);
  return ticket;
}

export function mergeLocalTickets(serverTickets = []) {
  const serverIds = new Set(serverTickets.map((ticket) => String(ticket.id)));
  const local = getLocalTickets().filter((ticket) => !serverIds.has(String(ticket.id)));
  return [...local, ...serverTickets];
}

export function mergeLocalTrips(trips = []) {
  const known = new Set(trips.map((trip) => String(trip.id)));
  const local = getLocalTickets().map((ticket) => ticket.trip).filter(Boolean);
  return [...trips, ...local.filter((trip) => !known.has(String(trip.id)))];
}

export function localRefundQuote(ticket) {
  if (ticket.status !== "active") {
    throw new Error("Билет уже использован или возвращён");
  }
  const price = Number(ticket.price ?? ticket.trip?.price ?? 0);
  const departure = ticket.trip?.departure ? new Date(ticket.trip.departure).getTime() : 0;
  const hours = departure ? (departure - Date.now()) / 3600000 : 24;
  if (departure && hours < 0) {
    throw new Error("Рейс уже отправился");
  }
  const percent = hours >= 24 ? 100 : hours >= 3 ? 50 : 0;
  const refund = Number(((price * percent) / 100).toFixed(2));
  const commission = Number((price - refund).toFixed(2));
  return {
    ticket_id: ticket.id,
    refund_percent: percent,
    refund_amount: refund.toFixed(2),
    commission: commission.toFixed(2)
  };
}

export function refundLocalTicket(ticketId) {
  const tickets = getLocalTickets();
  const next = tickets.map((ticket) => (
    String(ticket.id) === String(ticketId) ? { ...ticket, status: "refunded" } : ticket
  ));
  saveLocalTickets(next);
  return next.find((ticket) => String(ticket.id) === String(ticketId)) ?? null;
}

export function createLocalSession({ email, name, phone, role = "passenger" }) {
  const normalized = String(email || "").trim().toLowerCase();
  const fallbackName = normalized.split("@")[0] || "Пассажир";
  return {
    access_token: `local-${randomHex(8).toLowerCase()}`,
    token_type: "bearer",
    user: {
      id: 0,
      name: name?.trim() || fallbackName,
      phone: phone?.trim() || null,
      email: normalized,
      role
    }
  };
}
