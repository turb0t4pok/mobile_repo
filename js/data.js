import * as api from "./api.js";
import { DEMO_TRIPS, demoSeats } from "./demo.js";
import { isLocalToken, mergeLocalTickets, mergeLocalTrips } from "./local.js";
import { cacheGet, cacheSet, isPast, normalizeCity } from "./utils.js";

function matchesParams(trip, { from, to, maxPrice }) {
  const matchFrom = !from || normalizeCity(trip.from).includes(normalizeCity(from));
  const matchTo = !to || normalizeCity(trip.to).includes(normalizeCity(to));
  const matchPrice = !maxPrice || trip.price <= Number(maxPrice);
  return matchFrom && matchTo && matchPrice;
}

function filterDemo(params) {
  return DEMO_TRIPS.filter((trip) => matchesParams(trip, params));
}

function mergeLocalForParams(items, params) {
  return mergeLocalTrips(items).filter((trip) => matchesParams(trip, params));
}

export async function loadTrips(params = {}) {
  try {
    const items = await api.getTrips(params);
    const upcoming = items.filter((trip) => trip.status !== "cancelled" && !isPast(trip.departure));
    if (items.length && !upcoming.length) {
      const demo = mergeLocalForParams(filterDemo(params), params);
      if (demo.length) {
        cacheSet("trips", demo);
        return { items: demo, offline: false, demo: true };
      }
    }
    const merged = mergeLocalForParams(items, params);
    cacheSet("trips", merged);
    return { items: merged, offline: false };
  } catch (error) {
    const cached = cacheGet("trips")?.data;
    const base = cached?.length ? cached : filterDemo(params);
    return { items: mergeLocalForParams(base, params), offline: true, error };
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
  if (isLocalToken(token)) {
    const items = mergeLocalTickets(cacheGet("tickets")?.data ?? []);
    cacheSet("tickets", items);
    return { items, offline: false, savedAt: new Date().toISOString() };
  }
  try {
    const items = mergeLocalTickets(await api.getTickets(token));
    cacheSet("tickets", items);
    return { items, offline: false, savedAt: new Date().toISOString() };
  } catch (error) {
    const cached = cacheGet("tickets");
    const items = mergeLocalTickets(cached?.data ?? []);
    if (items.length) {
      if (!cached?.data) cacheSet("tickets", items);
      return { items, offline: false, cached: true, savedAt: cached?.savedAt ?? new Date().toISOString(), error };
    }
    throw error;
  }
}

export function findTrip(trips, tripId) {
  return trips.find((trip) => Number(trip.id) === Number(tripId)) ?? null;
}
