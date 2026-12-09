/**
 * Test data: an Open-Meteo forecast answer for Berlin on 2026-12-09 (UTC+1), as asked for
 * by `forecastUrl`. Hourly values for that day and the next; 21° at 14:00 local time.
 */
export const FIXTURE_NOW = Date.parse('2026-12-09T13:30:00Z'); // 14:30 in Berlin

export function forecastJson() {
  const hours = [...Array(48).keys()].map((i) => {
    const day = i < 24 ? '2026-12-09' : '2026-12-10';
    return `${day}T${String(i % 24).padStart(2, '0')}:00`;
  });
  return {
    latitude: 52.52,
    longitude: 13.41,
    utc_offset_seconds: 3600,
    timezone: 'Europe/Berlin',
    current: { time: '2026-12-09T14:30', temperature_2m: 21.2, weather_code: 2, is_day: 1 },
    hourly: {
      time: hours,
      temperature_2m: hours.map((_, i) => 10 + (i % 24)),
      weather_code: hours.map((_, i) => (i % 24 < 12 ? 0 : 61)),
      is_day: hours.map((_, i) => (i % 24 >= 8 && i % 24 < 16 ? 1 : 0)),
    },
    daily: {
      time: ['2026-12-09', '2026-12-10'],
      weather_code: [2, 71],
      temperature_2m_max: [22.4, 3.6],
      temperature_2m_min: [9.5, -2.4],
      sunrise: ['2026-12-09T08:10', '2026-12-10T08:11'],
      sunset: ['2026-12-09T16:00', '2026-12-10T16:00'],
    },
  };
}

export const BERLIN = { name: 'Berlin', admin1: 'Land Berlin', country: 'Germany', latitude: 52.52437, longitude: 13.41053 };

export function geocodingJson() {
  return {
    results: [
      { id: 2950159, ...BERLIN, timezone: 'Europe/Berlin' },
      { id: 4500771, name: 'Berlin', admin1: 'New Jersey', country: 'United States', latitude: 39.79, longitude: -74.93 },
      { id: 1, name: '', latitude: 0, longitude: 0 },
    ],
  };
}
