# Site icons without permissions or third-party services

A Shortcut's icon is the site's own `/favicon.ico`, loaded as a plain image straight from the site (no host permission, no prompt), falling back to a letter tile if it fails; the user can always set a custom icon (uploaded image, shrunk to 64×64, or an image URL). Third-party favicon services (e.g. Google's favicon URL) are deliberately not used, even though they would be a one-line change and find more icons, because they would learn every site on the user's start page — a page opened all day.

## Considered Options

- **Per-site host permission, fetch the page once, cache the icon** (the original plan) — finds icons declared only in the page and contacts each site once, but needs a permission prompt for every new site, at the moment of picking. Too much friction for an icon; could return later as an opt-in "Better icons" setting.
- **Third-party favicon service** — rejected, see above.

## Consequences

- Sites that only declare their icon inside the page show a letter tile (or a custom icon).
- Each site can see a request for its favicon whenever Firefox's cache expires, i.e. it can infer it's on the start page. Only sites the user bookmarked are contacted, never a third party. The Bookmark picker uses letter tiles only, so browsing it doesn't contact every bookmarked site.
- No host permissions are needed for icons.
