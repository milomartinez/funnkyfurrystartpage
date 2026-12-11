# Most visited sites through Firefox's topSites

The Most visited Widget lists the user's 5 most visited websites. It reads them with `browser.topSites.get` (`onePerDomain`, `includeFavicon`, not `newtab`), each time a start page opens, so every new tab shows the current list. With no browsing history the list is empty and the Widget says "No visited sites yet".

## Considered Options

- **`browser.topSites`** (chosen): Firefox's own ranking, the one behind its new tab's shortcuts. It ranks by "frecency" (how often and how recently), one entry per site, and comes with the icon Firefox saved. Without `newtab` it has only the user's history: no Mozilla defaults, no sponsored sites. Private windows aren't in history.
- **`browser.history.search` sorted by `visitCount`**: true visit counts, but it would read a large part of the history on every new tab and group pages into sites itself. It needs the broader `history` permission and gives no icons.

## Consequences

- The manifest needs the `topSites` permission. Firefox asks the user to allow "Access browsing history" when the update is installed.
- Only http/https sites are listed.
- Icons: the one Firefox saved (a data URL, no request), else a Shortcut's usual icons (ADR 0002, 0004). No third party is contacted.
- Like Calendar, it isn't placed on a new start page: the user adds it in Edit mode. It has no settings.
- Nothing is stored: the list isn't in the layout or its export.
- The same API also gives Shortcuts the icon Firefox keeps for their site (ADR 0004, addendum).
