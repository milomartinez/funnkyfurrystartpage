# Site icons without permissions or third-party services

A Shortcut's icon is the site's own `/favicon.ico`, loaded as a plain image straight from the site (no host permission, no prompt), falling back to a letter tile if it fails; the user can always set a custom icon (uploaded image, shrunk to 64×64, or an image URL). Third-party favicon services (e.g. Google's favicon URL) are deliberately not used, even though they would be a one-line change and find more icons, because they would learn every site on the user's start page — a page opened all day.

## Considered Options

- **Per-site host permission, fetch the page once, cache the icon** (the original plan) — finds icons declared only in the page and contacts each site once, but needs a permission prompt for every new site, at the moment of picking. Too much friction as the default; it is now offered as an opt-in per Shortcut instead (see "Find site icon" below). A page-wide "Better icons" setting was considered and dropped: it would still prompt once per site, so it adds a setting without removing the friction.
- **Third-party favicon service** — rejected, see above.

## Consequences

- Sites that only declare their icon inside the page show a letter tile (or a custom icon).
- Each site can see a request for its favicon whenever Firefox's cache expires, i.e. it can infer it's on the start page. Only sites the user bookmarked are contacted, never a third party. The Bookmark picker uses letter tiles only, so browsing it doesn't contact every bookmarked site.
- No host permissions are needed for icons by default.
- Since [ADR 0004](0004-tab-icons-via-background-script.md), a Shortcut also shows the icon its site last showed on a tab, ahead of `/favicon.ico`.

## Find site icon (opt-in, per Shortcut)

In a Shortcut's settings, "Find site icon" asks Firefox for access to that one site (its host with and without `www.`, from the optional `http://*/*` / `https://*/*` host permissions; nothing is granted at install). If the user allows it, the page is fetched once without cookies or referrer, its `<link rel="icon">` / `apple-touch-icon` entries are ranked (SVG, then largest; icons for one color scheme last; `/favicon.ico` as the last resort), and the best one that works is saved as the Shortcut's custom icon: a 64×64 PNG data URI, or, for an icon on another host the extension can't read (such as the site's CDN), its address. The access is then given back unless it was already held. So the icon is cached with the layout, travels with export/import, and "Site icon" goes back to the default. Still no third party is contacted.
