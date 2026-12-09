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
