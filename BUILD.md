# Building from source

These steps reproduce the add-on package submitted to addons.mozilla.org (AMO).

## Requirements

- Node.js 22.12 or newer (developed with 22.22)
- npm 9 or newer
- Linux, macOS or Windows

## Steps

```sh
npm ci          # install the exact dependency versions from package-lock.json
npm run build   # type-check, then build the add-on into dist/
```

`dist/` is the unpacked add-on. To produce the `.zip` that is uploaded to AMO:

```sh
npm run package # writes web-ext-artifacts/<name>-<version>.zip
```

## Development

```sh
npm run dev     # rebuilds on change and opens Firefox with the add-on loaded
npm run preview # the page on http://localhost:5173/newtab/ in any browser, instant updates, fake browser APIs
npm test        # unit and component tests (Vitest)
npm run lint    # web-ext lint on dist/ (run after a build)
```

`npm run dev` uses a throwaway Firefox profile in `dev-profile/` (git-ignored) so test bookmarks persist between runs; delete the folder at any time to start fresh.

## Install in your own Firefox

Regular Firefox only keeps add-ons signed by Mozilla (an add-on loaded from
`about:debugging` is temporary and gone after a restart). `npm run install-firefox`
signs each version as **unlisted** (signed, not published) and opens it in Firefox:

1. Once: create API credentials at https://addons.mozilla.org/developers/addon/api/key/
   and put them in `.amo-keys.env` in the project folder (git-ignored):

   ```
   WEB_EXT_API_KEY=user:12345:678
   WEB_EXT_API_SECRET=your-secret
   ```

2. `npm run install-firefox`: runs the tests, raises the patch version in
   `package.json`, `package-lock.json` and `src/manifest.json` (Mozilla signs each
   version once), builds, signs with the source code attached, and opens the signed
   `.xpi` from `web-ext-artifacts/` in Firefox. Click **Add**. Options: `--skip-tests`,
   `--no-open`.
3. The first time, if Firefox asks whether to keep the extension's new tab page,
   choose **Keep Changes**. Remove any temporary copy from `about:debugging` first.
4. Home page (optional): new tab → ⚙ → **Use as home page** → **Copy**, then Firefox
   **Settings → Home → Homepage and new windows → Custom URLs…** and paste.

Updating the same way keeps your layout and settings (same add-on id).

## Google Calendar sign-in (Calendar Widget)

The Calendar Widget signs in with Google ([ADR 0005](docs/adr/0005-google-calendar-via-oauth.md)).
It needs an OAuth client id from your own Google Cloud project. Until one is set,
**Sign in with Google** says the build isn't set up. Everything else works without it.

1. Go to https://console.cloud.google.com/ and create a project (any name, e.g. "Start Page").
2. **APIs & Services → Library**: find **Google Calendar API** and click **Enable**.
3. **Google Auth Platform → Branding** (or **OAuth consent screen**): app name, your support
   email and developer contact. User type **External**.
4. **Data Access → Add or remove scopes**: add
   `https://www.googleapis.com/auth/calendar.readonly`.
5. **Audience**: leave the publishing status as **Testing** and, under **Test users**, add the
   Google account(s) that will sign in (up to 100). Only they can sign in while it's in Testing.
6. **Clients → Create client**: application type **Web application**. Under
   **Authorized redirect URIs** add exactly:

   ```
   https://c1f8a7a781a9bb02df56bbc8eaf582e0e5704e34.extensions.allizom.org/
   ```

   This is Firefox's identity redirect URL for this add-on's id
   (`{3fb3bc8c-3faa-4bc4-8112-1cd4e1bed120}`): the SHA-1 of the id. To check it, open
   `about:debugging` → This Firefox → the add-on → **Inspect**, and run
   `browser.identity.getRedirectURL()` in the console. No JavaScript origins are needed.
7. Copy the **Client ID** (`…apps.googleusercontent.com`; the client secret is not used) into
   `GOOGLE_CLIENT_ID` in `src/widgets/calendar/googleCalendar.ts`. It's public by nature, so it
   can be committed. Then rebuild.

To try it: Edit mode → **Add Widget → Calendar** → leave Edit mode → **Sign in with Google**.
Google warns that the app isn't verified. Continue, since it's your own project.

Publishing on AMO for everyone needs Google's verification of the sensitive
`calendar.readonly` scope (privacy policy, homepage, possibly a review). In Testing mode it
works only for the test users above.
