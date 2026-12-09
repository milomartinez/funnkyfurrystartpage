# Open-Meteo for the Weather Widget

The Weather Widget uses Open-Meteo (hourly forecast for today, next-day forecast, sunrise/sunset) because it needs no API key — any key bundled in an extension is public — and allows cross-origin requests, so the start page fetches it directly on open and caches the result (~30 min) with no background script. Location is a city the user types, resolved with Open-Meteo's geocoding API, instead of the `geolocation` permission: no prompt, works without location services, and never sends a precise position.

## Consequences

- This is the first external service the start page contacts; only the chosen city's coordinates are sent.
- Open-Meteo's free tier is for non-commercial use and its data requires attribution: the Widget shows an attribution line, and the terms must be re-checked before release and if the add-on ever becomes commercial.
