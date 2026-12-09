import { describe, expect, it } from 'vitest';

import {
  cityLabel,
  cityNow,
  forecastUrl,
  geocodingUrl,
  hoursLeftToday,
  localeUnit,
  parseForecast,
  parseGeocoding,
  resolveUnit,
  sunPosition,
  today,
  tomorrow,
  weatherIcon,
  weatherKind,
  weatherSettings,
  type Forecast,
} from './forecast';
import { BERLIN, FIXTURE_NOW, forecastJson, geocodingJson } from './forecast.fixture';

const forecast = () => parseForecast(forecastJson()) as Forecast;

describe('weather settings', () => {
  it('reads a saved city and units, with defaults for anything missing or broken', () => {
    expect(weatherSettings({})).toEqual({ units: 'auto' });
    expect(weatherSettings({ city: BERLIN, units: 'fahrenheit' })).toEqual({ city: BERLIN, units: 'fahrenheit' });
    expect(weatherSettings({ city: { name: 'X', latitude: 'no' }, units: 'kelvin' })).toEqual({ units: 'auto' });
  });

  it('picks °F for the US and a few others, °C elsewhere, unless chosen', () => {
    expect(localeUnit('en-US')).toBe('fahrenheit');
    expect(localeUnit('en')).toBe('fahrenheit'); // likely region: US
    expect(localeUnit('en-GB')).toBe('celsius');
    expect(localeUnit('de')).toBe('celsius');
    expect(localeUnit('not a locale!')).toBe('celsius');
    expect(resolveUnit('celsius', 'en-US')).toBe('celsius');
    expect(resolveUnit('auto', 'es-ES')).toBe('celsius');
  });

  it('labels cities', () => {
    expect(cityLabel(BERLIN)).toBe('Berlin, Germany');
    expect(cityLabel(BERLIN, true)).toBe('Berlin, Land Berlin, Germany');
  });
});

describe('Open-Meteo requests and answers', () => {
  it('asks for the forecast in the city time zone, in the chosen unit, sending only the location', () => {
    const url = new URL(forecastUrl(BERLIN, 'fahrenheit'));
    expect(url.origin + url.pathname).toBe('https://api.open-meteo.com/v1/forecast');
    expect(url.searchParams.get('latitude')).toBe('52.5244');
    expect(url.searchParams.get('longitude')).toBe('13.4105');
    expect(url.searchParams.get('timezone')).toBe('auto');
    expect(url.searchParams.get('temperature_unit')).toBe('fahrenheit');
    expect(url.searchParams.get('forecast_days')).toBe('2');
  });

  it('looks up cities by name in a language', () => {
    const url = new URL(geocodingUrl('  Berlin ', 'de'));
    expect(url.searchParams.get('name')).toBe('Berlin');
    expect(url.searchParams.get('language')).toBe('de');
  });

  it('reads geocoding results, skipping malformed ones', () => {
    expect(parseGeocoding(geocodingJson()).map((c) => cityLabel(c, true))).toEqual([
      'Berlin, Land Berlin, Germany',
      'Berlin, New Jersey, United States',
    ]);
    expect(parseGeocoding({})).toEqual([]);
  });

  it('reads a forecast, and refuses things that are not one', () => {
    const f = forecast();
    expect(f.current).toEqual({ time: '2026-12-09T14:30', temperature: 21.2, code: 2, isDay: true });
    expect(f.hours).toHaveLength(48);
    expect(f.days[1]).toMatchObject({ date: '2026-12-10', max: 3.6, min: -2.4 });
    expect(parseForecast({ current: {} })).toBeUndefined();
    expect(parseForecast(null)).toBeUndefined();
  });
});

describe('what to show', () => {
  it('works in the city local time', () => {
    expect(cityNow(forecast(), FIXTURE_NOW)).toBe('2026-12-09T14:30');
  });

  it('shows the rest of today, starting with this hour', () => {
    const hours = hoursLeftToday(forecast(), FIXTURE_NOW);
    expect(hours.map((h) => h.time.slice(11, 13))).toEqual(['14', '15', '16', '17', '18', '19', '20', '21', '22', '23']);
  });

  it('finds today and tomorrow', () => {
    expect(today(forecast(), FIXTURE_NOW)?.date).toBe('2026-12-09');
    expect(tomorrow(forecast(), FIXTURE_NOW)?.date).toBe('2026-12-10');
  });

  it('places the sun between sunrise and sunset', () => {
    const day = forecast().days[0]!;
    expect(sunPosition(day, '2026-12-09T08:10')).toEqual({ progress: 0, up: true });
    const p = sunPosition(day, '2026-12-09T14:30');
    expect(p.up).toBe(true);
    expect(p.progress).toBeCloseTo(380 / 470);
    expect(sunPosition(day, '2026-12-09T20:00')).toEqual({ progress: 1, up: false });
    expect(sunPosition(day, '2026-12-09T05:00')).toEqual({ progress: 0, up: false });
  });

  it('groups weather codes into conditions with day and night icons', () => {
    expect(weatherKind(0)).toBe('clear');
    expect(weatherKind(3)).toBe('overcast');
    expect(weatherKind(48)).toBe('fog');
    expect(weatherKind(57)).toBe('freezingRain');
    expect(weatherKind(63)).toBe('rain');
    expect(weatherKind(75)).toBe('snow');
    expect(weatherKind(81)).toBe('showers');
    expect(weatherKind(86)).toBe('snowShowers');
    expect(weatherKind(99)).toBe('thunderstorm');
    expect(weatherKind(42)).toBe('unknown');
    expect(weatherIcon('clear', true)).toBe('☀️');
    expect(weatherIcon('clear', false)).toBe('🌙');
  });
});
