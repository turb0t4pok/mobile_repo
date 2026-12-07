const API_BASE_URL = "https://hci-10-backend-api-group-2.onrender.com";

function swapCities(fromValue, toValue) {
  return { from: toValue, to: fromValue };
}

function buildSearchSummary(fromCity, toCity, date, passengers) {
  return `${fromCity.trim()} → ${toCity.trim()} · ${date || "ближайшая дата"} · пасс.: ${passengers}`;
}

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&")
    .replaceAll("<", "<")
    .replaceAll(">", ">")
    .replaceAll('"', '"');
}

function formatTripItem(trip, fallbackSummary) {
  const fromCity = trip.from ?? trip.from_city ?? trip.origin ?? "";
  const toCity = trip.to ?? trip.to_city ?? trip.destination ?? "";
  const routeTitle =
    fromCity || toCity ? `${fromCity} → ${toCity}` : fallbackSummary;

  const busInfo = trip.bus ?? trip.bus_model ?? trip.transport ?? "";
  const departureInfo = trip.departure_time ?? trip.departure ?? "";
  const metaParts = [busInfo, departureInfo].filter(Boolean);

  const numericPrice = Number(trip.price);
  const priceText = Number.isFinite(numericPrice)
    ? `${numericPrice.toFixed(2)} BYN`
    : "";

  return `
    <div class="trip-item">
      <div>
        <strong>${escapeHtml(routeTitle)}</strong>
        ${
          metaParts.length > 0
            ? `<div style="font-size: 13px; color: #64748b;">${escapeHtml(metaParts.join(" · "))}</div>`
            : ""
        }
      </div>
      ${priceText ? `<span class="trip-price">${escapeHtml(priceText)}</span>` : ""}
    </div>
  `;
}

async function fetchTrips({ from, to, date, passengers }) {
  const params = new URLSearchParams();
  if (from) params.set("from", from.trim());
  if (to) params.set("to", to.trim());
  if (date) params.set("date", date);
  if (passengers) params.set("passengers", String(passengers));

  const query = params.toString();
  const url = `${API_BASE_URL}/trips${query ? `?${query}` : ""}`;
  const response = await fetch(url);

  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }

  const data = await response.json();
  return Array.isArray(data) ? data : data.items || data.trips || [];
}

if (typeof document !== "undefined") {
  const form = document.getElementById("search-form");
  const swapBtn = document.getElementById("swap-btn");
  const fromInput = document.getElementById("from-city");
  const toInput = document.getElementById("to-city");
  const dateInput = document.getElementById("trip-date");
  const passengersSelect = document.getElementById("passengers");
  const resultsEl = document.getElementById("results");

  swapBtn?.addEventListener("click", () => {
    const swapped = swapCities(fromInput.value, toInput.value);
    fromInput.value = swapped.from;
    toInput.value = swapped.to;
  });

  form?.addEventListener("submit", async (event) => {
    event.preventDefault();

    const fromValue = fromInput.value;
    const toValue = toInput.value;
    const dateValue = dateInput.value;
    const passengersValue = passengersSelect.value;
    const summary = buildSearchSummary(fromValue, toValue, dateValue, passengersValue);

    resultsEl.innerHTML = `
      <div class="trip-item">
        <div>
          <strong>${escapeHtml(summary)}</strong>
          <div style="font-size: 13px; color: #64748b;">Запрос GET /trips...</div>
        </div>
      </div>
    `;

    try {
      const trips = await fetchTrips({
        from: fromValue,
        to: toValue,
        date: dateValue,
        passengers: passengersValue,
      });

      if (trips.length === 0) {
        resultsEl.innerHTML = `
          <div class="trip-item">
            <div>
              <strong>${escapeHtml(summary)}</strong>
              <div style="font-size: 13px; color: #64748b;">Рейсы не найдены</div>
            </div>
          </div>
        `;
        return;
      }

      resultsEl.innerHTML = trips
        .map((trip) => formatTripItem(trip, summary))
        .join("");
    } catch (error) {
      resultsEl.innerHTML = `
        <div class="trip-item">
          <div>
            <strong>${escapeHtml(summary)}</strong>
            <div style="font-size: 13px; color: #dc2626;">Ошибка запроса к API (${escapeHtml(error.message)})</div>
          </div>
        </div>
      `;
    }
  });
}

if (typeof module !== "undefined") {
  module.exports = { swapCities, buildSearchSummary, fetchTrips };
}