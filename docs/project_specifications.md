# Firefox Start Page Extension - Project Specifications

## 1. Project Overview
- **Project Name:** TBD (see §10). Don't use "HyperOS" (Xiaomi trademark) in the name or AMO listing — describe it as "home-screen-style folders"; "… for Firefox" is allowed, a name starting with "Firefox" is not.
- **Version:** 
- **Description:** A Firefox new tab page extension that replaces the default Firefox new tab page with a HyperOS-style start page: the user picks Firefox Bookmarks to show as Shortcuts, placed directly on the page or in Folders, on one grid alongside Widgets.
- **Glossary:** See [`CONTEXT.md`](../CONTEXT.md) for the project's terms (Bookmark, Shortcut, Folder, Start Page bookmark folder, Edit mode, Bookmark picker, Widget, Settings panel, Inline mode, Popup mode) and the words to avoid.
- **Decisions:** See [`docs/adr/`](adr/).
- **Target Browser:** Firefox first (Manifest V3); other browsers (Chrome/Edge/Brave) maybe later — browser-specific code is isolated so they stay possible.
- **Minimum Firefox:** current ESR at launch (`strict_min_version`); support current release + current ESR.
- **License:** MPL-2.0

## 2. Core Features

### 2.1 Shortcuts & Folders
Firefox Bookmarks own the pages; the extension owns the layout ([ADR 0001](adr/0001-bookmarks-own-pages-extension-owns-layout.md)).

**Picking & adding**
- [ ] Bookmark picker: searchable list of all Bookmarks (in Firefox's folder tree); Bookmarks already on the start page are marked ✓
- [ ] "+" button always visible in a corner of the start page; opens the Bookmark picker as an overlay
- [ ] In Edit mode, each Folder also has a "+"
- [ ] Picking from the corner "+" places the Shortcut directly on the start page (first empty cell); from a Folder's "+", into that Folder
- [ ] "New page" (title + URL) at the top of the Bookmark picker: creates the Bookmark in the Start Page bookmark folder (created on first use) and places it as a Shortcut
- [ ] Pages can only be added from the start page itself (no toolbar button, no right-click "Add to start page")
- [ ] A Bookmark is at most one Shortcut; picking one already on the start page moves it
- [ ] Firefox bookmark folders are never shown as Folders

**Edit mode**
- [ ] "Edit" button / long-press / Alt+E enters Edit mode; outside it the page is use-only
- [ ] In Edit mode the Bookmark picker is docked as a side panel; drag a Bookmark onto an empty cell (directly on the start page) or onto a Folder
- [ ] Move, resize (Widgets, Inline Folders) and remove items on the grid
- [ ] Per-item settings (Folder name/mode/color, Shortcut name/color/icon — the name is the Bookmark's title, so renaming renames it in Firefox too, Widget settings) open by clicking the item in Edit mode

**Drop to create a Folder**
- [ ] Dropping a Shortcut onto another Shortcut (directly on the start page) creates a Folder
- [ ] Requires hovering ~0.5 s over the target, which shows a "merge" highlight
- [ ] The new Folder takes the target's cell; the dragged Shortcut's old cell becomes empty
- [ ] Popup mode, name "New Folder" with the name field opened for editing, no color
- [ ] Contents: target first, then the dragged Shortcut
- [ ] Dropping onto a Shortcut inside a Folder only reorders it — never a Folder inside a Folder
- [ ] A Folder with one or zero Shortcuts left stays (no auto-dissolve)

**Folders**
- [ ] Create / rename / delete Folders (name required, not unique; empty Folders allowed)
- [ ] Set a Folder's mode: Inline or Popup
- [ ] Inline mode: titled N×M block showing the Folder's Shortcuts; overflow shows "+N more", which opens the popup
- [ ] Popup mode: one cell showing name, a mini row of 3–4 icons and a count; clicking opens an overlay with all its Shortcuts
- [ ] Optional Folder color from a preset palette (~8 colors, readable in light and dark)

**Shortcuts**
- [ ] Shortcut card: icon, name (1 line, truncated), domain (1 line, muted); full URL on hover
- [ ] Optional Shortcut color from the same palette (tints the card)
- [ ] Icons, first that loads: custom icon → the icon the site last showed on a tab ([ADR 0004](adr/0004-tab-icons-via-background-script.md)) → site's own `/favicon.ico` loaded as a plain image (no permission) → letter tile. Custom icon (upload, shrunk to 64×64, or image URL) set in Edit mode, or "Find site icon" (one-time access to that site, page read once, best declared icon saved as the custom icon); no third-party favicon services; the Bookmark picker shows letter tiles only ([ADR 0002](adr/0002-no-third-party-favicon-services.md))

**Staying in step with Firefox**
- [ ] Renaming / changing a Bookmark's URL in Firefox updates its Shortcut
- [ ] Deleting a Bookmark in Firefox silently removes its Shortcut
- [ ] Removing a Shortcut never deletes its Bookmark, unless "Also delete the bookmark" is checked
- [ ] Deleting a Folder removes its Shortcuts from the start page; Bookmarks stay unless "Also delete the bookmarks" is checked

**First run**
- [ ] Clock, Search and Weather Widgets placed by default (Weather starts in a "Set your city" state)
- [ ] "Pick some Bookmarks to get started" card below them (opens Edit mode)
- [ ] "Start with my Bookmarks Toolbar" button: places those Bookmarks directly on the start page

**Other**
- [ ] Search/filter Shortcuts
- [ ] Pages sync via Firefox Sync (Bookmarks); layout is device-local for now (move it with export/import, §2.3)

### 2.2 Widget System
**First release**
- [ ] **Clock/Date** — no permissions, no network; settings: 12/24 h, show seconds, other cities (up to 6 time zones from the browser's own list, renamable; the Clock grows a row per 3 cities when there's room); default 2×1, resizable 1×1 to 4×4 (at least 2 wide with other cities; one cell wide shows a short date)
- [ ] **Search** — Firefox `search` API, so it uses the user's own default engine (nothing stored); default 4×1, resizable 2×1 to 8×1
- [ ] **Weather** — Open-Meteo ([ADR 0003](adr/0003-open-meteo-for-weather.md)); default 4×2, resizable 2×2 to 6×3
  - [ ] Current conditions + city; tomorrow's forecast (icon, high/low)
  - [ ] Hourly forecast for today: icon + temperature per hour
  - [ ] Sun arc: sunrise → sunset, sun at its current position
  - [ ] City typed in Widget settings (Open-Meteo geocoding); no `geolocation`
  - [ ] Fetched when the page opens, cached ~30 min; no background script
  - [ ] °C/°F from locale, overridable; Open-Meteo attribution line
- [ ] **Calendar** — Google Calendar through Google sign-in ([ADR 0005](adr/0005-google-calendar-via-oauth.md)); default 4×3, resizable 3×2 to 8×6; not placed on a new start page (added from Edit mode)
  - [ ] "Sign in with Google" (`identity`, read-only scope); the sign-in is per device, never exported; Sign out in its settings
  - [ ] Views: month grid, week, and a day list showing only days with events; ‹ › and Today move through them; the view is saved
  - [ ] Calendars to show picked in settings (those selected in Google Calendar until changed); events in each calendar's colour, opening in Google Calendar
  - [ ] Fetched when the page opens, cached ~10 min; stale copy shown if a fetch fails; no background script

**Next:** Notes/scratchpad, To-do list (local only, no permissions)

**Later or never:** RSS/News feed (network + parsing), Most visited (needs `topSites`; overlaps with picking Shortcuts), Custom HTML/iframe (dropped: security and content-policy concerns), third-party widgets

**General**
- [x] Widget positioning: Grid — one snapping grid shared with Shortcuts and Folders; Widgets take N×M cells (decided)
- [ ] Widget resizing: corner handle or Shift+arrow keys in Edit mode, within each type's limits
- [ ] Widget settings per instance (in Edit mode)
- [ ] Add/remove widgets

### 2.3 Customization
- [ ] Theme: System (default, follows `prefers-color-scheme`) / Light / Dark / Terminal (retro green screen: monospace, glow, scan lines); chosen in ⚙ Settings. Each theme is a JSON file in `src/themes/` with a value for every token (colors including the palette, font, corners, effects), applied as CSS variables. The last one used is remembered on the device so the page draws in it at once. Firefox browser-theme colors are not followed (they could make the palette unreadable)
- [ ] Background: solid color / gradient (presets) / uploaded image (stored locally in IndexedDB), with an optional dim/blur slider; no remote image URLs
- [ ] ~~Layout density~~ — dropped: cells already adapt to window width
- [ ] ~~Custom CSS injection~~ — dropped for now (support burden, AMO review)
- [ ] Export: JSON with Folders, Widgets, theme/background choice, and each Shortcut's bookmark id **plus URL and title**; background images excluded unless a checkbox is ticked (no image backgrounds yet, so no checkbox yet). In ⚙ Settings; downloaded without the `downloads` permission
- [ ] Import: match Shortcuts to this device's Bookmarks **by URL** (a trailing "/" ignored; each Bookmark used once); unmatched URLs → "Create them in the Start Page bookmark folder" or "Skip"; import replaces the layout and theme after a confirmation and an automatic backup export; files that aren't layouts, or are from a newer version, are refused with nothing changed
- [ ] No automatic layout sync (`storage.sync`) for now; URL matching makes it addable later

### 2.4 UI/UX
**Page & layout**
- [ ] Overrides both the new tab page and the home page (`chrome_settings_overrides.homepage`), so the start page also shows when Firefox starts and with the Home button; Firefox asks the user once whether to keep the new home page
- [ ] One page; columns follow the window width (cards ~200 px); the grid grows downward and scrolls
- [ ] "First empty cell" = reading order (left→right, top→bottom); a new row is added when full
- [ ] On narrower windows, items that don't fit wrap to the next free cells in reading order; saved positions are kept, so widening restores the layout
- [ ] Multiple pages: later, maybe (would add a `page` field)

**Settings**
- [ ] ⚙ Settings panel next to "+" and "Edit": theme, background, export/import
- [ ] No separate options page

**Keyboard**
- [ ] Typing anywhere goes to the Search Widget (if present)
- [ ] Tab / Shift+Tab move through items in reading order; arrows move between cells
- [ ] Enter opens a Shortcut; Ctrl/Cmd+Enter in a background tab; Shift+Enter in a new window
- [ ] Enter/Space opens a Popup Folder; Esc closes overlays
- [ ] Alt+E enters Edit mode, Esc leaves it (on Windows/Linux Alt+E opens Firefox's Edit menu — verify; fall back to Alt+Shift+E; avoid Ctrl+Shift+E, which opens the Network Monitor)
- [ ] In Edit mode: Enter picks up an item, arrows move it (live placeholder), Enter drops, Esc cancels; Delete removes (same confirmation as the mouse)
- [ ] Bookmark picker: search box focused on open; ↑/↓ through results, Enter picks, Esc closes

**Accessibility**
- [ ] Accessible names for every item (e.g. "GitHub, github.com", "Social, folder, 5 Shortcuts")
- [ ] Focus always visible; focus trapped in open overlays

**Localization**
- [ ] All visible strings through `browser.i18n` (`_locales/en/messages.json`) from day one; English only at launch
- [ ] Dates, times, numbers and units via `Intl` with the browser locale
- [ ] When a language is added, each glossary term gets one fixed translation

**Other**
- [ ] Context menus for Shortcuts/Folders (in-page)
- [ ] Undo/redo for Folder operations

## 3. Technical Architecture

### 3.1 Manifest Version
- [x] **Manifest V3** (decided). In Firefox, MV3 background scripts are *event pages*, not Service Workers (that's Chrome).
- [x] **Background script: one small event page, for Shortcut icons only** ([ADR 0004](adr/0004-tab-icons-via-background-script.md)). It wakes when a tab's icon changes and caches the icon of Shortcut sites. The new tab page does everything else: reads Bookmarks and the layout on open, listens for Bookmark changes while open, applies the out-of-step rules on load, fetches Weather on open with a cache.

### 3.2 Tech Stack
- **Language:** TypeScript
- **Framework:** Vue 3 (single-file components)
- **Build Tool:** Vite; `web-ext` for running, linting and packaging; able to emit a manifest per browser (Firefox only for now)
- **Styling:** Scoped CSS in components + CSS custom properties for theme and palette
- **State Management:** Plain reactive modules (composables); one module owns the layout and persists it. Add Pinia only if this gets unwieldy
- **Browser APIs:** `browser.*` via `webextension-polyfill`; everything browser-specific (search, permission requests, site icon fetching) behind one adapter module
- **Drag-and-drop:** custom, pointer-event based. CSS Grid places items from `cell`/`span`; one composable resolves the cell/Folder under the pointer, shows a placeholder, and updates layout state on drop. Covers grid↔grid, grid→Folder, Folder→grid, picker→grid/Folder, resizing, touch, and keyboard moves. (Gridstack.js and SortableJS-based libraries rejected: they fight Vue for DOM ownership or break down when dragging between systems.)

### 3.3 Firefox APIs Required
- `bookmarks` - Read Bookmarks, create them in the Start Page bookmark folder, listen for changes
- `storage` - Local storage for the layout and settings (IndexedDB for background images)
- `search` - Search Widget, using the user's default engine
- `i18n` - Localized strings (no permission needed)
- No required host permissions - Shortcut favicons load as plain images; "Find site icon" uses optional host permissions, asked per site and given back after use ([ADR 0002](adr/0002-no-third-party-favicon-services.md))
- Open-Meteo is called directly from the page (CORS); no host permission expected — verify when building
- `identity` - Google sign-in for the Calendar Widget ([ADR 0005](adr/0005-google-calendar-via-oauth.md)); the Calendar API is called directly from the page (CORS)
- `tabs`: read the icon a Shortcut's site shows on its tab ([ADR 0004](adr/0004-tab-icons-via-background-script.md))
- Not needed: `topSites`, `history`, `theme`, `commands`, `alarms`, `geolocation`, `browserAction`/`action` (no toolbar button), `contextMenus` (in-page menus don't need it)

### 3.4 Project Structure
```
src/
├── manifest.json        # MV3; chrome_url_overrides.newtab
├── _locales/
│   └── en/messages.json
├── core/                # Plain TypeScript rules, no Vue: layout, grid placement & wrapping,
│                        # out-of-step rules, drop-to-create-Folder, import URL matching
├── browser/             # Adapter: everything browser-specific
├── newtab/              # New tab page (main UI)
│   ├── index.html
│   ├── main.ts
│   ├── components/
│   ├── composables/     # Layout state, drag-and-drop, keyboard
│   └── styles/
├── widgets/             # Clock, Search, Weather, Calendar
└── shared/              # Shared types
```

## 4. Data Models

All of this is extension storage, device-local, keyed by Firefox bookmark id. Title and URL are never stored here: they are read from the Bookmark.

### 4.1 Grid
```typescript
interface Cell { col: number; row: number }   // Top-left cell of an item
interface Span { cols: number; rows: number } // Size in cells
type PaletteColor = string;                   // One of the ~8 preset palette ids
```

### 4.2 Shortcut
```typescript
interface Shortcut {
  bookmarkId: string;   // Firefox bookmark id; unique — a Bookmark is at most one Shortcut
  cell?: Cell;          // Set only when placed directly on the start page
  color?: PaletteColor;
  customIcon?: string;  // Data URI or image URL set in Edit mode
}
```

### 4.3 Folder
```typescript
interface Folder {
  id: string;
  name: string;         // Required, not unique
  mode: 'inline' | 'popup';
  color?: PaletteColor;
  cell: Cell;
  span?: Span;          // Inline mode only; Popup Folders take one cell
  shortcutIds: string[]; // Bookmark ids, in display order; may be empty
  createdAt: number;
  updatedAt: number;
}
```

### 4.4 Widget Configuration
```typescript
interface WidgetConfig {
  id: string;
  type: string;         // Widget type identifier
  cell: Cell;
  span: Span;
  settings: Record<string, any>;
  enabled: boolean;
}
```

### 4.5 User Settings
```typescript
type BackgroundConfig =
  | { kind: 'color'; color: string }
  | { kind: 'gradient'; preset: string }
  | { kind: 'image'; imageId: string; dim: number; blur: number }; // Image bytes in IndexedDB

interface UserSettings {
  theme: 'system' | 'light' | 'dark' | 'terminal';  // Default 'system'
  background: BackgroundConfig;
  startPageBookmarkFolderId?: string; // Created on first "New page"
  shortcuts: Shortcut[];
  folders: Folder[];
  widgets: WidgetConfig[];
  firstRunDone: boolean;
  // No searchEngine: Search uses Firefox's default engine
}
```

### 4.6 Export File
```typescript
interface LayoutExport {
  format: 'start-page-layout';  // Files without it are refused
  version: number;              // 1; files from a newer version are refused
  exportedAt: string;           // ISO date and time
  settings: Pick<UserSettings, 'theme' | 'background' | 'folders' | 'widgets'>; // Not the device's bookmark folder id or first-run flag
  shortcuts: (Shortcut & { url: string; title: string })[]; // URL used to match on import
  backgroundImage?: string; // Data URI, only if the user ticked "include images" (not yet: no image backgrounds)
}
```

## 5. Permissions (manifest.json)
```json
{
  "manifest_version": 3,
  "chrome_url_overrides": { "newtab": "newtab/index.html" },
  "permissions": [
    "bookmarks",
    "storage",
    "search"
  ],
  "browser_specific_settings": {
    "gecko": { "strict_min_version": "<current ESR>" }
  }
}
```

## 6. User Stories / Acceptance Criteria

### Epic: Shortcuts & Folders
- As a user, I want to pick Bookmarks from the Bookmark picker so only the pages I choose appear on the start page
- As a user, I want a "+" on the start page so I can add a Shortcut without entering Edit mode
- As a user, I want to add a new page from the Bookmark picker so it's bookmarked and on my start page in one step
- As a user, I want to place a Shortcut directly on the start page or in a Folder
- As a user, I want to create a Folder so I can organize related Shortcuts
- As a user, I want to put a Folder in Inline mode so its Shortcuts are clickable directly on the start page
- As a user, I want to put a Folder in Popup mode so clicking it opens an overlay with all its Shortcuts
- As a user, I want to assign a color to a Folder or a Shortcut so I can visually distinguish it
- As a user, I want to drag Shortcuts between Folders in Edit mode so I can reorganize easily
- As a user, I want removing a Shortcut to leave my Bookmark alone unless I say otherwise
- As a user, I want my first start page seeded from my Bookmarks Toolbar if I choose
- As a user, I want my layout to persist across browser restarts

- As a user, I want to drop one Shortcut onto another to create a Folder, like on a phone home screen

### Epic: Widgets
- As a user, I want a Clock Widget so I can see the time
- As a user, I want a Search Widget that uses my Firefox default engine so I can search without leaving the page
- As a user, I want a Weather Widget showing today's hourly forecast, tomorrow, and sunrise/sunset for my city
- As a user, I want Clock, Search and Weather already there the first time I open a new tab
- As a user, I want a Calendar Widget showing my Google Calendar by month, by week, or as a list of the days that have events
- As a user, I want to resize and reposition Widgets so I can customize my layout

### Epic: Customization
- As a user, I want to change the background (color, gradient or my own image) so the page feels personal
- As a user, I want the page to follow my system's dark mode, or force light/dark
- As a user, I want to export my layout and import it on another device, with Shortcuts matched to my Bookmarks there

### Epic: Keyboard & Accessibility
- As a user, I want to start typing to search, and navigate and open Shortcuts with the keyboard
- As a user, I want to rearrange my start page with the keyboard in Edit mode

## 7. Milestones / Roadmap

| Phase | Deliverable | Target Date | Status |
|-------|-------------|-------------|--------|
| 1 | Project setup (Vite + Vue 3 + TS + `web-ext`), MV3 manifest, i18n, browser adapter, basic new tab page | | ☐ Planned |
| 2 | Grid + Bookmark picker + "+" / New page + Shortcut cards + Folders (Inline/Popup) | | ☐ Planned |
| 3 | Edit mode: drag-and-drop, drop-to-create-Folder, resize, docked picker, keyboard, first run | | ☐ Planned |
| 4 | Widgets: Clock, Search, Weather | | ☐ Planned |
| 5 | Settings panel + export/import | | ☐ Planned |
| 6 | Theme + background | | ☐ Planned |
| 7 | Polish, testing, AMO submission | | ☐ Planned |

## 8. Testing Strategy
- [ ] **Unit tests (Vitest), the main effort:** rules in `core/` are plain TypeScript, tested against a fake `browser.bookmarks` / `browser.storage` — out-of-step rules, "a Bookmark is at most one Shortcut", drop-to-create-Folder, grid wrapping with saved positions kept, import URL matching
- [ ] **Component tests (Vue Test Utils + Vitest):** Bookmark picker, drag-and-drop via the keyboard path, Folder overlays
- [ ] **E2E: later**, with Selenium WebDriver + geckodriver (installs a temporary add-on) or `web-ext` against a real profile. Not Playwright: its Firefox can't load extensions
- [ ] **Manual checklist** per release until E2E exists: mouse drag-and-drop, first run, Weather
- [ ] `web-ext lint` on every test run
- [ ] Firefox current release + current ESR

## 9. Distribution
- [ ] Firefox Add-ons (AMO) — public listing
- [ ] Source on GitHub, with a `BUILD.md` (AMO requires source + build instructions for bundled code)
- [ ] Signed XPIs on GitHub Releases — optional
- [ ] ~~Self-hosted / Enterprise distribution~~ — not needed

## 10. Open Questions / Decisions Needed
1. ~~Manifest V2 or V3?~~ **Decided:** V3; one small event page, for Shortcut icons only (§3.1, ADR 0004).
2. ~~Framework preference?~~ **Decided:** Vue 3 + TypeScript + Vite (§3.2).
3. ~~Use `browser.storage.sync` for cross-device sync?~~ **Decided:** no, not for now; export/import instead (§2.3).
4. ~~Support importing/exporting JSON config files?~~ **Decided:** yes, Shortcuts matched by URL (§2.3).
5. ~~Default widget set to ship with?~~ **Decided:** Clock, Search, Weather; placed on first run (§2.2).
6. ~~How to handle Firefox's built-in "New Tab" overrides?~~ **Decided:** override the new tab page and the home page (§2.4). (Was: new tab only, with a "Use as home page" help item; changed because Firefox showed its own home page at startup.)
7. ~~Need an options page separate from new tab?~~ **Decided:** no; ⚙ Settings panel on the start page (§2.4).
8. ~~Localization (i18n) from start or later?~~ **Decided:** `browser.i18n` from day one, English only (§2.4).
9. ~~Where do Shortcuts come from?~~ **Decided:** picked Firefox Bookmarks; new pages go to the Start Page bookmark folder ([ADR 0001](adr/0001-bookmarks-own-pages-extension-owns-layout.md)).
10. ~~Do Folders still get custom colors?~~ **Decided:** yes, optional, from a preset palette; Shortcuts too.
11. ~~Can a Shortcut sit on the start page outside any Folder?~~ **Decided:** yes, directly on the start page.
12. ~~Can Folders be nested, or can a Shortcut belong to more than one Folder?~~ **Decided:** no nesting; a Bookmark is at most one Shortcut.
13. ~~Should the layout ever sync across devices?~~ **Decided:** not yet; export/import with URL matching, automatic sync addable later (§2.3).
14. ~~Multiple swipeable pages, or one page only?~~ **Decided:** one scrolling page; multiple pages maybe later (§2.4).
15. ~~Keyboard navigation of the grid and Bookmark picker?~~ **Decided:** full keyboard map (§2.4).
16. Project name? (No "HyperOS"; "… for Firefox" allowed.)

## 11. Resources & References
- [Firefox Extension Workshop](https://extensionworkshop.com/)
- [Manifest V3 Migration Guide](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/Manifest_V3)
- [Bookmarks API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/bookmarks)
- [Top Sites API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/topSites)
- [Storage API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/storage)
- [Search API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/search)
- [i18n API](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/API/i18n)
- [Open-Meteo](https://open-meteo.com/)
- [webextension-polyfill](https://github.com/mozilla/webextension-polyfill)
- [AMO Submission Guide](https://extensionworkshop.com/documentation/publish/submitting-an-add-on/)

## 12. Notes / Scratchpad
<!-- Use this section for any additional thoughts, ideas, or decisions made during development -->

---
*Document created: 2025-10-15*
*Last updated: 2026-12-09*