# Shortcut icons from the tab, via a background script

Shortcuts should show the icon a site really uses, and pick up changes, without a permission prompt per site. After a Shortcut is opened, Firefox already shows that site's correct icon on the tab. A small background script (an MV3 event page, woken only by the event) listens for tab icon changes (`tabs.onUpdated`, filtered to `favIconUrl`). When the tab is on a Shortcut's site (same host, with or without `www.`), it saves that icon in a per-site cache (`startPage:siteIcons` in `storage.local`, apart from the layout). Open start pages update right away. A Shortcut tries its custom icon first, then the cached tab icon, then `/favicon.ico` ([ADR 0002](0002-no-third-party-favicon-services.md)), then the letter tile. Each image that fails moves on to the next.

## Considered Options

- **Fetch each site's page when a Shortcut is added** (with "Find site icon"'s per-site access): rejected as the default, because it means a permission prompt on every add. "Find site icon" stays as a manual action.
- **Watch only tabs opened by a click on the start page**: the start page is gone once the site opens in its tab, so it can't reliably tell the background script which tab to watch. Matching by site is simpler and also covers middle-click, Ctrl-click and redirects.
- **Firefox's own stored favicons for Bookmarks**: there's no extension API for them.

## Consequences

- New install-time permission `tabs` ("Access browser tabs"), and a background script. Both were "not needed" before (spec §3.1); this is the first job that needs them.
- The icon also updates when the site is opened in some other way, not only from a Shortcut. It's the same site and the same icon.
- Kept: http(s) icon addresses (loaded later as plain images, possibly from the site's own CDN) and image `data:` URIs up to 64 KB. Writes happen only when a site's icon changes. Cached icons for sites that no longer have a Shortcut are removed at the next write. Private windows are ignored.
- New Shortcuts show `/favicon.ico` or the letter tile until their site is first opened.
- No third party is contacted, and no request goes to the site that the visit itself didn't make.

## Addendum: Firefox's history icons

Tab icons only come in once a Shortcut's site is opened after the add-on is installed. To show the right icon from the start, each start page also reads the icons Firefox keeps for the user's 100 most visited sites (`topSites` with `includeFavicon`, ADR 0006) and uses them for the matching Shortcuts, after the tab icon and before `/favicon.ico`. They aren't stored, and no site is contacted.
