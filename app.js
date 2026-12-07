function swapCities(fromValue, toValue) {
  return { from: toValue, to: fromValue };
}

function buildSearchSummary(fromCity, toCity, date, passengers) {
  return `${fromCity.trim()} → ${toCity.trim()} · ${date || "ближайшая дата"} · пасс.: ${passengers}`;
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

  form?.addEventListener("submit", (event) => {
    event.preventDefault();
    const summary = buildSearchSummary(
      fromInput.value,
      toInput.value,
      dateInput.value,
      passengersSelect.value
    );
    resultsEl.innerHTML = `
      <div class="trip-item">
        <div>
          <strong>${summary}</strong>
          <div style="font-size: 13px; color: #64748b;">Готово к запросу GET /trips</div>
        </div>
        <span class="trip-price">31.00 BYN</span>
      </div>
    `;
  });
}

if (typeof module !== "undefined") {
  module.exports = { swapCities, buildSearchSummary };
}