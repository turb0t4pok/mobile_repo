function at(days, hours, minutes = 0) {
  const date = new Date();
  date.setDate(date.getDate() + days);
  date.setHours(hours, minutes, 0, 0);
  return date.toISOString();
}

export const DEMO_TRIPS = [
  {
    id: 901, from: "Мінск", to: "Віцебск", busNumber: "AK 1111-1", busModel: "Mercedes-Benz Sprinter",
    departure: at(1, 8, 40), arrival: at(1, 12, 10), status: "scheduled", price: 31, demo: true
  },
  {
    id: 902, from: "Мінск", to: "Віцебск", busNumber: "AK 4471-3", busModel: "MAZ 251",
    departure: at(1, 14, 20), arrival: at(1, 18, 5), status: "scheduled", price: 27.5, demo: true
  },
  {
    id: 903, from: "Мінск", to: "Брэст", busNumber: "AK 2222-7", busModel: "MAZ 251",
    departure: at(1, 12, 30), arrival: at(1, 16, 55), status: "scheduled", price: 25, demo: true
  },
  {
    id: 904, from: "Мінск", to: "Гродна", busNumber: "AK 3301-5", busModel: "Iveco Crossway",
    departure: at(2, 9, 15), arrival: at(2, 13, 40), status: "scheduled", price: 22.8, demo: true
  }
];

export function demoSeats(tripId) {
  const offset = (Number(tripId) * 7) % 16;
  return Array.from({ length: 16 }, (_, index) => ({
    id: Number(tripId) * 100 + index + 1,
    number: index + 1,
    type: "standard",
    available: ![2, 6, 9].includes((index + offset) % 16)
  }));
}
