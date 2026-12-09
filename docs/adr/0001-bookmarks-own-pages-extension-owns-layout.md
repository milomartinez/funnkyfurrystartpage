# Firefox Bookmarks own the pages; the extension owns the layout

Every Shortcut is a Firefox Bookmark the user has picked, so pages get Firefox Sync, the bookmark star and survival after uninstall for free. Everything about the start page itself — which Bookmarks are picked, Folders, placement, Inline/Popup mode, colors — is stored by the extension, device-local for now. Pages added from the start page are saved as Bookmarks in a dedicated Start Page bookmark folder.

## Considered Options

- **Mirror Firefox's bookmark folder tree as Folders** — rejected: users with many or deeply nested bookmarks would get a cluttered page, and their Firefox organization rarely matches how they want their start page laid out.
- **Extension-only storage, bookmarks for import/export** — rejected: loses Sync and the bookmark star.

## Consequences

- The start page never deletes a Bookmark unless the user explicitly asks to (an opt-in "Also delete the bookmark" when removing a Shortcut or deleting a Folder).
- A Bookmark is at most one Shortcut; picking one that's already on the start page moves it.
- A Shortcut follows its Bookmark: renaming or changing the URL in Firefox shows up on the start page; deleting the Bookmark silently removes the Shortcut.
- Layout metadata is keyed by bookmark id, which differs across devices, so the layout does not follow the user through Sync yet.
