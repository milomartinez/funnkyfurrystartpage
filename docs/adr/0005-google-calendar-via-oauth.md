# Google Calendar through Google sign-in (OAuth token flow)

The Calendar Widget reads the user's Google Calendar after they sign in with Google. It does not use the secret iCal address, because that has to be found and pasted, covers only one calendar, and gives anyone who sees it read access forever. Sign-in uses `browser.identity.launchWebAuthFlow` with OAuth's token ("implicit") flow, `calendar.readonly` scope, and the redirect URL from `browser.identity.getRedirectURL()`. That URL stays the same because the add-on's gecko id is fixed. Firefox has no `identity.getAuthToken`. The code flow can't be used: with a "Web application" client, Google requires a client secret for the token exchange, and anything bundled in an extension is public. So no refresh token is ever issued. When the hour-long access token runs out, the same flow runs again without a window (`interactive: false`, `prompt=none`). If that fails (for example, signed out of Google in Firefox, or several Google accounts), the Widget shows "Sign in with Google" again.

The Calendar API allows cross-origin requests, so the start page calls it directly with the token on open, caches results for about 10 minutes, and has no background script (like Weather, ADR 0003). The token is kept in `storage.local` under its own key. It belongs to this device and is shared by every start page and Calendar Widget, but it is never in the layout or its export. Signing out removes it, asks Google to revoke it, and clears the cached events.

## Consequences

- The manifest needs the `identity` permission.
- The add-on needs an OAuth client id from a Google Cloud project. It's public, so it's kept in the source (`GOOGLE_CLIENT_ID` in `src/widgets/calendar/googleCalendar.ts`; BUILD.md has the setup). With no id, sign-in says the build isn't set up.
- `calendar.readonly` is a "sensitive" scope. While the Google project's consent screen is in Testing mode, only its listed test users (up to 100) can sign in. A public release on AMO needs Google's verification first: a privacy policy and a homepage, and possibly a review. Google may also end the token flow one day. Then this ADR needs revisiting, for example with a small token-exchange server.
- Only Google is contacted, and only for the calendars and days shown. The Widget is not placed on a new start page, because it is useless until the user signs in.
