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

