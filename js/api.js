const API_BASE = "https://hci-10-backend-api-group-2.onrender.com";

export class ApiError extends Error {
  constructor(message, status = 0, details = null) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.details = details;
  }
}

function errorMessage(payload, status) {
  if (payload && typeof payload === "object") {
    if (typeof payload.detail === "string") return payload.detail;
    if (Array.isArray(payload.detail) && payload.detail.length) {
      return payload.detail.map((item) => item.msg || item.message || "Некорректное значение").join("; ");
    }
  }
  if (status === 401) return "Нужно войти в аккаунт";
  if (status === 403) return "Недостаточно прав";
  if (status === 404) return "Не найдено";
  if (status === 409) return "Данные уже изменились";
  if (status >= 500) return "Сервер временно недоступен";
  return `Ошибка запроса (${status})`;
}

async function request(path, { method = "GET", body, token, timeout = 16000 } = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (token) headers.Authorization = `Bearer ${token}`;

  try {
    const response = await fetch(`${API_BASE}${path}`, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal
    });
    const contentType = response.headers.get("content-type") || "";
    const payload = contentType.includes("application/json")
      ? await response.json().catch(() => null)
      : await response.text().catch(() => "");
    if (!response.ok) throw new ApiError(errorMessage(payload, response.status), response.status, payload);
    return payload;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    if (error.name === "AbortError") throw new ApiError("Сервер долго не отвечает", 0, null);
    throw new ApiError("Нет связи с сервером", 0, error);
  } finally {
    clearTimeout(timer);
  }
}

function normalizeTrip(raw) {
  const price = Number(raw.price);
  return {
    id: Number(raw.id),
    from: raw.origin_point ?? raw.from ?? raw.from_city ?? "",
    to: raw.destination_point ?? raw.to ?? raw.to_city ?? "",
    busNumber: raw.bus_number ?? raw.busNumber ?? "",
    busModel: raw.bus_model ?? raw.busModel ?? raw.bus ?? "Автобус",
    departure: raw.departure_time ?? raw.departure ?? "",
    arrival: raw.arrival_time ?? raw.arrival ?? "",
    status: raw.status ?? "scheduled",
    price: Number.isFinite(price) ? price : 0
  };
}

function normalizeSeat(raw) {
  return {
    id: Number(raw.id),
    number: Number(raw.seat_number ?? raw.number ?? raw.id),
    type: raw.seat_type ?? raw.type ?? "standard",
    available: raw.is_available ?? raw.available ?? raw.status === "free"
  };
}

function normalizeTicket(raw) {
  return {
    id: Number(raw.id),
    orderId: raw.order_id ?? raw.orderId ?? null,
    tripId: Number(raw.trip_id ?? raw.tripId),
    seatNumber: raw.seat_number ?? raw.seatNumber ?? null,
    qr: raw.qr_code ?? raw.qr ?? "",
    status: raw.status ?? "active"
  };
}

export async function getTrips({ from, to, maxPrice } = {}) {
  const params = new URLSearchParams();
  if (from?.trim()) params.set("from", from.trim());
  if (to?.trim()) params.set("to", to.trim());
  if (maxPrice !== undefined && maxPrice !== null && String(maxPrice).trim() !== "") params.set("maxPrice", maxPrice);
  const query = params.toString();
  const data = await request(`/trips${query ? `?${query}` : ""}`);
  return (Array.isArray(data) ? data : data?.items ?? []).map(normalizeTrip);
}

export async function getSeats(tripId) {
  const data = await request(`/trips/${tripId}/seats`);
  return (Array.isArray(data) ? data : []).map(normalizeSeat);
}

export async function login(email) {
  return request("/login", { method: "POST", body: { email } });
}

export async function register(payload) {
  return request("/registration", { method: "POST", body: payload });
}

export async function getTickets(token) {
  const data = await request("/tickets", { token });
  return (Array.isArray(data) ? data : data ? [data] : []).map(normalizeTicket);
}

export async function createOrder({ userId, tripId, seatId }, token) {
  return request("/orders", { method: "POST", token, body: { user_id: userId, trip_id: tripId, seat_id: seatId } });
}

export async function payOrder(orderId, method, token) {
  return request(`/orders/${orderId}/payment`, { method: "POST", token, body: { method } });
}

export async function getRefundQuote(ticketId, token) {
  return request(`/tickets/${ticketId}/refund`, { token });
}

export async function refundTicket(ticketId, token) {
  return request(`/tickets/${ticketId}/refund`, { method: "POST", token });
}

export { API_BASE, request, normalizeTrip };
