import * as api from "./api.js";
import { DEMO_TRIPS, demoSeats } from "./demo.js";
import { cacheGet, cacheSet, isPast, normalizeCity } from "./utils.js";

function filterDemo({ from, to, maxPrice }) {
  return DEMO_TRIPS.filter((trip) => {
    const matchFrom = !from || normalizeCity(trip.from).includes(normalizeCity(from));
    const matchTo = !to || normalizeCity(trip.to).includes(normalizeCity(to));
    const matchPrice = !maxPrice || trip.price <= Number(maxPrice);
    return matchFrom && matchTo && matchPrice;
  });
}

export async function loadTrips(params = {}) {
  try {
    const items = await api.getTrips(params);
    const upcoming = items.filter((trip) => trip.status !== "cancelled" && !isPast(trip.departure));
    if (items.length && !upcoming.length) {
      const demo = filterDemo(params);
      if (demo.length) {
        cacheSet("trips", demo);
        return { items: demo, offline: false, demo: true };
      }
    }
    cacheSet("trips", items);
    return { items, offline: false };
  } catch (error) {
    const cached = cacheGet("trips")?.data;
    return { items: cached?.length ? cached : filterDemo(params), offline: true, error };
  }
}

export async function loadSeats(tripId) {
  try {
    const items = await api.getSeats(tripId);
    if (!items.length) throw new Error("Места не найдены");
    cacheSet(`seats:${tripId}`, items);
    return { items, offline: false };
  } catch (error) {
    const cached = cacheGet(`seats:${tripId}`)?.data;
    return { items: cached?.length ? cached : demoSeats(tripId), offline: true, error };
  }
}

export async function loadTickets(token) {
  try {
    const items = await api.getTickets(token);
    cacheSet("tickets", items);
    return { items, offline: false, savedAt: new Date().toISOString() };
  } catch (error) {
    const cached = cacheGet("tickets");
    if (cached?.data) return { items: cached.data, offline: false, cached: true, savedAt: cached.savedAt, error };
    throw error;
  }
}

export function findTrip(trips, tripId) {
  return trips.find((trip) => Number(trip.id) === Number(tripId)) ?? null;
}
