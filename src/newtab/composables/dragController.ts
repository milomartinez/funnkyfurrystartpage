/**
 * Pointer drag-and-drop in Edit mode (spec §3.2 "Drag-and-drop", Phase 3 plan).
 *
 * idle → pressed (pointerdown on an item) → dragging (moved past the threshold) → drop.
 * Released before the threshold, it was a click (the item's own click handler runs).
 * While dragging, every new target is tried as a dry run of the drop rules; the grid
 * draws that result as a live preview. On release the drop is committed through the
 * store, which checks it again against the layout as it is then. Esc cancels.
 *
 * A Shortcut held still over another Shortcut on the grid for MERGE_DELAY_MS merges
 * with it into a new Folder (the target shows a "merge" highlight). While waiting, the
 * swap isn't previewed, so the Shortcut being aimed at stays under the pointer;
 * releasing before the delay still swaps.
 *
 * Folders and their cards are found under the pointer by data attributes:
 * `data-drop="folder"` + `data-folder-id` (a Folder: drop into it, at the end) and
 * `data-drop="card"` + `data-folder-id` + `data-bookmark-id` (a Shortcut in a Folder:
 * drop before or after it, by which half the pointer is on). `data-drop="none"` (the
 * docked Bookmark picker) is no target at all. Anything else is the grid.
 * A drag that starts inside `[data-drag-overlay]` (the Folder overlay) only targets
 * the overlay's cards; leaving the overlay closes it and the drag goes on over the grid.
 *
 * Resizing an Inline Folder or a Widget (`pressResize`, from its corner handle) works
 * the same way: the span reaches from the item's top-left cell to the cell under the
 * pointer, kept within the item's limits (Inline Folders at least 2×2, Widgets by type),
 * the grid previews it, and release commits it. A size the rules refuse (overlap, too
 * wide) keeps the last size that worked, so the item stops growing at obstacles. With
 * the keyboard, Shift+arrow keys resize the focused item a cell at a time (`keyResize`).
 *
 * Touch: a finger must rest on an item for TOUCH_HOLD_MS before it lifts (moving sooner
 * is a scroll). Once lifted, `onTouchMove` (bound non-passive on the grid, the overlay
 * and the picker list) stops the page from scrolling under the finger.
 *
 * Outside Edit mode, holding still on the start page for LONG_PRESS_MS enters Edit mode
 * (spec §2.1); on an item the same press can then go on to drag it. The click that
 * follows is swallowed, so a long-pressed Shortcut doesn't also open.
 *
 * Near the window's top or bottom edge the page scrolls while dragging or resizing.
 *
 * Keyboard (spec §2.4): in Edit mode Enter or Space picks up the focused item; arrow
 * keys move a cursor over the grid (or, for a Shortcut in a Folder, through the
 * Folder's order) with the same live preview; Enter or Space drops; Esc or Tab cancels.
 * A Shortcut dropped on another Shortcut asks whether to swap or make a Folder
 * (`chooseMerge`). Each step is announced through `announcement` (an aria-live region),
 * and focus goes back to the moved item.
 *
 * Done: grid moves and swaps, merge, into/out of/within Folders, resizing (Inline
 * Folders and Widgets, pointer and keyboard),
 * dragging from the docked picker, touch, long-press, auto-scroll, keyboard.
 *
 * `useDrag` (./useDrag.ts) wires the page's one instance to the store and UI state.
 */
import { computed, nextTick, ref, shallowRef, watch, type Ref } from 'vue';

import { drop, resizeGridItem, sourceKey, stepSpan, type DragSource, type DropTarget } from '@/core/drag';
import {
  autoScrollSpeed,
  cellAt,
  dropCell,
  folderKeyboardIndex,
  grabOffset,
  HOLD_SLOP_PX,
  isArrowKey,
  keyboardAim,
  LONG_PRESS_MS,
  MERGE_DELAY_MS,
  MERGE_STILL_PX,
  folderDropIndex,
  mergeCandidate,
  movedPastThreshold,
  resizeSpan,
  spareRow,
  stepCell,
  TOUCH_HOLD_MS,
  type GridGeometry,
} from '@/core/drag-target';
import type { Layout } from '@/core/layout';
import type { Cell, Span } from '@/shared/types';
import { widgetLimits } from '@/widgets/catalog';

/** Messages the keyboard drag announces (keys of _locales/en/messages.json). */
export type DragMessage =
  | 'kbPickedUp'
  | 'kbAtCell'
  | 'kbCantDrop'
  | 'kbIntoFolder'
  | 'kbOverShortcut'
  | 'kbPosition'
  | 'kbDropped'
  | 'kbNotMoved'
  | 'kbCancelled'
  | 'kbResized'
  | 'kbResizeLimit';

export type MergeChoice = 'swap' | 'folder' | null;

export interface DragDeps {
  /** The saved layout (dry runs start from it, never from the preview). */
  layout: () => Layout;
  columns: () => number;
  editMode: Ref<boolean>;
  /** Commit a drop; the store re-checks it. */
  commit: (source: DragSource, target: DropTarget) => unknown;
  /** Commit a resize of an Inline Folder or Widget (by item key); the store re-checks it. */
  commitResize?: (key: string, span: Span) => unknown;
  /** Close the Folder overlay (the drag left it). */
  leaveOverlay?: () => void;
  /** Name of a grid item or Shortcut by key (`shortcut:<id>`, `folder:<id>`), for announcements. */
  describe?: (key: string) => string;
  /** Localized announcement text. */
  text?: (key: DragMessage, substitutions: string[]) => string;
  /** Ask whether a Shortcut dropped by keyboard on another should swap with it or make a Folder. */
  chooseMerge?: (draggedKey: string, targetKey: string) => Promise<MergeChoice>;
  /** Turn Edit mode on (long-press). Without it, presses outside Edit mode do nothing. */
  enterEditMode?: () => void;
  /** Topmost element at a point (default `document.elementFromPoint`). */
  elementAt?: (x: number, y: number) => Element | null;
  /** Scroll the page by `dy` px; returns whether it moved (default `window.scrollBy`). */
  scrollBy?: (dy: number) => boolean;
  /** Next animation frame (default `requestAnimationFrame`). */
  frame?: (callback: () => void) => number;
  cancelFrame?: (id: number) => void;
  doc?: Document;
}

/** The part of a pointerdown the drag needs (a PointerEvent in the page). */
export type PressEvent = Pick<PointerEvent, 'clientX' | 'clientY' | 'button' | 'isPrimary' | 'pointerId' | 'pointerType'>;

interface Press {
  /** null: a press on the page's background, which can only long-press into Edit mode. */
  source: DragSource | null;
  el: HTMLElement;
  startX: number;
  startY: number;
  pointerId: number;
  /** Pointer position inside the item, so the ghost doesn't jump. */
  offsetX: number;
  offsetY: number;
  grab: Cell;
  span: Span;
  /** The Folder overlay the drag started in, until the pointer leaves it. */
  overlay: Element | null;
  touch: boolean;
  /** Ready to drag. False while waiting for a hold (touch, or long-press outside Edit mode). */
  armed: boolean;
  holdTimer: number;
  /** The long-press entered Edit mode: the click that follows is swallowed. */
  held: boolean;
  lastX: number;
  lastY: number;
}

interface Sizing {
  /** The item being resized: `folder:<id>` (Inline) or `widget:<id>`. */
  key: string;
  /** Displayed top-left cell and span when the handle was pressed. */
  cell: Cell;
  span: Span;
  startX: number;
  startY: number;
  pointerId: number;
  /** The last size asked for that the rules accepted (what release commits; the store re-checks it). */
  accepted: Span | null;
}

/** A keyboard move: either over the grid's cells or through a Folder's order. */
interface KeyMove {
  source: DragSource;
  el: HTMLElement;
  /** Item key (`shortcut:<id>` / `folder:<id>`), to give focus back after the drop. */
  key: string;
  grid?: { cell: Cell; origin: Cell; span: Span };
  folder?: { folderId: string; position: number };
  /** Over another Shortcut: Enter asks swap or Folder. */
  choose?: { bookmarkId: string; swap: DropTarget };
}

const NO_GEOMETRY = (): GridGeometry | undefined => undefined;
const ONE: Span = { cols: 1, rows: 1 };
/** Dry runs only test whether a drop is allowed; the real drop gets real ids and names. */
const DRY_RUN_CONTEXT = { now: 0, newId: () => 'preview', newFolderName: 'preview' };

/** Measure a CSS grid element for `cellAt`. */
export function readGeometry(el: HTMLElement, columns: number): GridGeometry {
  const rect = el.getBoundingClientRect();
  const style = getComputedStyle(el);
  const px = (v: string) => parseFloat(v) || 0;
  return {
    left: rect.left + el.clientLeft,
    top: rect.top + el.clientTop,
    width: el.clientWidth,
    columns,
    rowHeight: px(style.gridAutoRows),
    gap: px(style.columnGap),
  };
}

export function createDrag(deps: DragDeps) {
  const doc = deps.doc ?? document;
  const win = doc.defaultView ?? window;
  const elementAt = deps.elementAt ?? ((x: number, y: number) => doc.elementFromPoint?.(x, y) ?? null);
  const scrollBy =
    deps.scrollBy ??
    ((dy: number) => {
      const before = win.scrollY;
      win.scrollBy(0, dy);
      return win.scrollY !== before;
    });
  const frame = deps.frame ?? ((cb: () => void) => win.requestAnimationFrame(cb));
  const cancelFrame = deps.cancelFrame ?? ((id: number) => win.cancelAnimationFrame(id));

  /** The item being dragged, once past the threshold. */
  const source = shallowRef<DragSource | null>(null);
  /** The layout the grid should draw while dragging; null shows the saved layout. */
  const preview = shallowRef<Layout | null>(null);
  const target = shallowRef<DropTarget | null>(null);
  /** Id of the Inline Folder being resized, once past the threshold. */
  const resizing = shallowRef<string | null>(null);
  const active = computed(() => source.value !== null || resizing.value !== null);
  const dragKey = computed(() => (source.value ? sourceKey(source.value) : null));
  /** Grid key of the Shortcut that will merge with the dragged one on release. */
  const mergeKey = computed(() => (target.value?.kind === 'merge' ? `shortcut:${target.value.bookmarkId}` : null));
  /** Keyboard: the cell the lifted item would land on, and whether it can. */
  const cursor = shallowRef<{ cell: Cell; span: Span; ok: boolean } | null>(null);
  /** Keyboard: the Shortcut a lifted Shortcut is on (Enter asks swap or Folder). */
  const chooseKey = shallowRef<string | null>(null);
  /** Grid key to highlight as the drop target: a merge, a choice, or a Folder to drop into. */
  const highlightKey = computed(() => {
    if (chooseKey.value) return chooseKey.value;
    const t = target.value;
    if (t?.kind === 'merge') return `shortcut:${t.bookmarkId}`;
    if (t?.kind === 'folder' && t.index === undefined) return `folder:${t.folderId}`;
    return null;
  });
  /** Text for an aria-live region. */
  const announcement = ref('');

  let geometry = NO_GEOMETRY;
  let press: Press | null = null;
  let sizing: Sizing | null = null;
  let kb: KeyMove | null = null;
  let scrollFrame = 0;
  /** Last pointer position during a drag or resize (auto-scroll re-aims there). */
  const pointer = { x: 0, y: 0 };
  let ghost: HTMLElement | null = null;
  let lastKey = '';
  let canDrop = false;
  /** Waiting to merge with `id`, since the pointer was still at (x, y). */
  let hover: { id: string; x: number; y: number; timer: number } | null = null;

  function makeGhost(p: Press) {
    const rect = p.el.getBoundingClientRect();
    const wrap = doc.createElement('div');
    wrap.className = 'drag-ghost';
    wrap.setAttribute('aria-hidden', 'true');
    wrap.style.width = `${rect.width}px`;
    wrap.style.height = `${rect.height}px`;
    const clone = p.el.cloneNode(true) as HTMLElement;
    clone.removeAttribute('id');
    wrap.append(clone);
    // The overlay is a modal <dialog> in the top layer: a ghost outside it would be hidden.
    (p.overlay ?? doc.body).append(wrap);
    ghost = wrap;
  }

  function moveGhost(x: number, y: number) {
    if (!ghost || !press) return;
    ghost.style.left = `${x - press.offsetX}px`;
    ghost.style.top = `${y - press.offsetY}px`;
  }

  function tryTarget(next: DropTarget, showPreview: boolean) {
    if (!source.value) return;
    const result = drop(deps.layout(), source.value, next, { ...DRY_RUN_CONTEXT, columns: deps.columns() });
    target.value = next;
    canDrop = result.ok;
    preview.value = showPreview && result.ok ? result.layout : null;
  }

  function clearHover() {
    if (hover) win.clearTimeout(hover.timer);
    hover = null;
  }

  function waitToMerge(id: string, x: number, y: number) {
    clearHover();
    const timer = win.setTimeout(() => {
      if (hover?.id !== id) return;
      lastKey = `merge:${id}`;
      tryTarget({ kind: 'merge', bookmarkId: id }, false);
    }, MERGE_DELAY_MS);
    hover = { id, x, y, timer };
  }

  function setKey(key: string): boolean {
    if (key === lastKey) return false;
    lastKey = key;
    return true;
  }

  function noTarget() {
    clearHover();
    if (!setKey('none')) return;
    target.value = null;
    canDrop = false;
    preview.value = null;
  }

  const inside = (el: Element, x: number, y: number) => {
    const r = el.getBoundingClientRect();
    return x >= r.left && x < r.right && y >= r.top && y < r.bottom;
  };

  /**
   * A Shortcut over a Folder or one of its cards. Returns false if the pointer isn't
   * over one (the caller then aims at the grid).
   */
  function aimAtFolder(src: DragSource, zone: Element | null, x: number): boolean {
    const folderId = zone?.getAttribute('data-folder-id');
    if (src.kind !== 'shortcut' || !zone || !folderId) return false;
    clearHover();
    if (zone.getAttribute('data-drop') === 'card') {
      const hoveredId = zone.getAttribute('data-bookmark-id') ?? '';
      if (hoveredId === src.bookmarkId) return true; // over its own placeholder: keep the target
      const folder = deps.layout().folders.find((f) => f.id === folderId);
      const r = zone.getBoundingClientRect();
      const index = folder ? folderDropIndex(folder.shortcutIds, src.bookmarkId, hoveredId, x > r.left + r.width / 2) : undefined;
      if (index !== undefined) {
        if (setKey(`card:${folderId}:${index}`)) tryTarget({ kind: 'folder', folderId, index }, true);
        return true;
      }
    }
    if (setKey(`folder:${folderId}`)) tryTarget({ kind: 'folder', folderId }, true);
    return true;
  }

  function aim(x: number, y: number) {
    const p = press;
    const geo = geometry();
    if (!p || !source.value) return;
    const zone = elementAt(x, y)?.closest('[data-drop]') ?? null;

    if (p.overlay) {
      if (inside(p.overlay, x, y)) {
        if (!(zone && p.overlay.contains(zone) && aimAtFolder(source.value, zone, x))) noTarget();
        return;
      }
      // Left the overlay: close it and go on over the grid.
      p.overlay = null;
      if (ghost) doc.body.append(ghost);
      deps.leaveOverlay?.();
      return noTarget();
    }

    if (zone?.getAttribute('data-drop') === 'none') return noTarget();
    if (aimAtFolder(source.value, zone, x)) return;
    if (!geo) return noTarget();
    const columns = deps.columns();
    const pointerCell = cellAt(geo, x, y);
    const cell = dropCell(pointerCell, p.grab, p.span, columns);
    const over = mergeCandidate(deps.layout(), source.value, pointerCell, columns);

    if (over) {
      const merging = lastKey === `merge:${over}`;
      const restless = hover !== null && movedPastThreshold(x - hover.x, y - hover.y, MERGE_STILL_PX);
      if (!merging && (hover?.id !== over || restless)) waitToMerge(over, x, y);
      if (merging) return; // stays a merge until the pointer leaves that Shortcut
      if (setKey(`wait:${over}`)) tryTarget({ kind: 'cell', cell }, false); // a swap, not previewed while waiting
      return;
    }

    clearHover();
    if (setKey(`cell:${cell.row},${cell.col}`)) tryTarget({ kind: 'cell', cell }, true);
  }

  function start(p: Press, x: number, y: number) {
    if (!p.source) return;
    source.value = p.source;
    makeGhost(p);
    moveGhost(x, y);
    doc.documentElement.classList.add('drag-active');
    aim(x, y);
  }

  /** An Inline Folder's or Widget's saved span in `layout`. */
  function spanIn(layout: Layout, key: string): Span | undefined {
    const id = key.slice(key.indexOf(':') + 1);
    if (key.startsWith('folder:')) return layout.folders.find((f) => f.id === id)?.span;
    if (key.startsWith('widget:')) return layout.widgets.find((w) => w.id === id)?.span;
    return undefined;
  }

  function resizeTo(s: Sizing, x: number, y: number) {
    const geo = geometry();
    if (!geo) return;
    const span = resizeSpan(s.cell, cellAt(geo, x, y));
    if (!setKey(`span:${span.cols}x${span.rows}`)) return;
    const result = resizeGridItem(deps.layout(), s.key, span, { columns: deps.columns(), now: 0, widgetLimits });
    if (!result.ok) return; // keep the last size that worked
    const next = spanIn(result.layout, s.key) ?? span;
    const before = spanIn(deps.layout(), s.key);
    const unchanged = next.cols === before?.cols && next.rows === before.rows;
    s.accepted = unchanged ? null : span;
    preview.value = unchanged ? null : result.layout;
  }

  /** Scroll while the pointer is near the window's top or bottom edge. */
  function autoScroll() {
    if (scrollFrame) return;
    const step = () => {
      scrollFrame = 0;
      if (!active.value || press?.overlay) return;
      const dy = autoScrollSpeed(pointer.y, win.innerHeight);
      if (!dy || !scrollBy(dy)) return; // away from the edges, or the page can't scroll further
      // The grid moved under a still pointer: aim again.
      if (sizing && resizing.value) resizeTo(sizing, pointer.x, pointer.y);
      else aim(pointer.x, pointer.y);
      scrollFrame = frame(step);
    };
    scrollFrame = frame(step);
  }

  /** The hold finished: Edit mode (long-press) and/or lift the item (touch). */
  function onHold(p: Press) {
    if (press !== p) return;
    p.holdTimer = 0;
    if (!deps.editMode.value) {
      deps.enterEditMode?.();
      p.held = true;
    }
    p.armed = true;
    if (p.touch) start(p, p.lastX, p.lastY);
  }

  function onMove(e: PointerEvent) {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    const s = sizing;
    if (s && e.pointerId === s.pointerId) {
      if (!resizing.value) {
        if (!movedPastThreshold(e.clientX - s.startX, e.clientY - s.startY)) return;
        resizing.value = s.key;
        doc.documentElement.classList.add('resize-active');
      }
      e.preventDefault();
      resizeTo(s, e.clientX, e.clientY);
      autoScroll();
      return;
    }
    const p = press;
    if (!p || e.pointerId !== p.pointerId) return;
    if (!source.value) {
      const dx = e.clientX - p.startX;
      const dy = e.clientY - p.startY;
      if (!p.armed) {
        // Waiting for a hold: moving now is a scroll (touch) or not a long-press.
        if (movedPastThreshold(dx, dy, HOLD_SLOP_PX)) end();
        else {
          p.lastX = e.clientX;
          p.lastY = e.clientY;
        }
        return;
      }
      if (!p.source || !movedPastThreshold(dx, dy)) return;
      start(p, e.clientX, e.clientY);
    }
    e.preventDefault();
    moveGhost(e.clientX, e.clientY);
    aim(e.clientX, e.clientY);
    autoScroll();
  }

  /** Once a touch drag has lifted, the finger mustn't scroll the page. */
  function onTouchMove(e: TouchEvent) {
    const lifted = source.value !== null || resizing.value !== null || (press?.touch && press.armed);
    if (lifted && e.cancelable) e.preventDefault();
  }

  /** No browser menu (a long-press on a link opens one on touch) while pressing. */
  function onContextMenu(e: Event) {
    e.preventDefault();
  }

  /** The click that follows a drag's pointerup must not open the item's settings. */
  function swallowNextClick() {
    const stop = (e: Event) => {
      e.preventDefault();
      e.stopPropagation();
    };
    win.addEventListener('click', stop, { capture: true, once: true });
    win.setTimeout(() => win.removeEventListener('click', stop, { capture: true }), 0);
  }

  function onUp(e: PointerEvent) {
    const s = sizing;
    if (s && e.pointerId === s.pointerId) {
      if (resizing.value && s.accepted) deps.commitResize?.(s.key, s.accepted);
      if (resizing.value) swallowNextClick();
      return end();
    }
    if (!press || e.pointerId !== press.pointerId) return;
    const dragged = source.value;
    const t = target.value;
    if (dragged && t && canDrop) deps.commit(dragged, t);
    if (dragged || press.held) swallowNextClick();
    end();
  }

  function onKeydown(e: KeyboardEvent) {
    if (e.key !== 'Escape' || (!press && !sizing)) return;
    // Captured on window: Esc cancels the drag and doesn't also leave Edit mode.
    e.preventDefault();
    e.stopPropagation();
    if (source.value || resizing.value) swallowNextClick();
    end();
  }

  function onCancel() {
    end();
  }

  function listen(on: boolean) {
    const method = on ? 'addEventListener' : 'removeEventListener';
    win[method]('pointermove', onMove as EventListener);
    win[method]('pointerup', onUp as EventListener);
    win[method]('pointercancel', onCancel);
    win[method]('blur', onCancel);
    win[method]('keydown', onKeydown as EventListener, { capture: true });
    win[method]('contextmenu', onContextMenu, { capture: true });
  }

  /** Stop the drag (if any) without dropping. */
  function end() {
    listen(false);
    ghost?.remove();
    ghost = null;
    if (press?.holdTimer) win.clearTimeout(press.holdTimer);
    press = null;
    kb = null;
    listenKeys(false);
    cursor.value = null;
    chooseKey.value = null;
    if (scrollFrame) cancelFrame(scrollFrame);
    scrollFrame = 0;
    sizing = null;
    resizing.value = null;
    clearHover();
    lastKey = '';
    canDrop = false;
    source.value = null;
    preview.value = null;
    target.value = null;
    doc.documentElement.classList.remove('drag-active', 'resize-active');
  }

  // ── Keyboard ──

  const name = (key: string) => deps.describe?.(key) ?? key;
  const fallbackText = (key: DragMessage, subs: string[]) => [key, ...subs].join(' ');

  function say(key: DragMessage, subs: (string | number)[] = []) {
    const msg = (deps.text ?? fallbackText)(key, subs.map(String));
    // The same text twice wouldn't be announced again: make it differ invisibly.
    announcement.value = msg === announcement.value ? `${msg}\u00a0` : msg;
  }

  function clearTarget() {
    target.value = null;
    canDrop = false;
    preview.value = null;
  }

  function aimKeyGrid(k: KeyMove) {
    const g = k.grid;
    if (!g) return;
    k.choose = undefined;
    chooseKey.value = null;
    const at = [g.cell.row + 1, g.cell.col + 1];
    if (g.cell.row === g.origin.row && g.cell.col === g.origin.col) {
      clearTarget();
      cursor.value = { cell: g.cell, span: g.span, ok: true };
      return say('kbAtCell', at);
    }
    const aimed = keyboardAim(deps.layout(), k.source, g.cell, deps.columns());
    if (aimed.kind === 'choose') {
      clearTarget();
      k.choose = { bookmarkId: aimed.bookmarkId, swap: aimed.swap };
      chooseKey.value = `shortcut:${aimed.bookmarkId}`;
      cursor.value = { cell: g.cell, span: g.span, ok: true };
      return say('kbOverShortcut', [name(chooseKey.value)]);
    }
    tryTarget(aimed.target, true);
    cursor.value = { cell: g.cell, span: g.span, ok: canDrop };
    if (!canDrop) say('kbCantDrop', at);
    else if (aimed.target.kind === 'folder') say('kbIntoFolder', [name(`folder:${aimed.target.folderId}`)]);
    else say('kbAtCell', at);
  }

  function aimKeyFolder(k: KeyMove) {
    const f = k.folder;
    if (!f || k.source.kind !== 'shortcut') return;
    const ids = deps.layout().folders.find((x) => x.id === f.folderId)?.shortcutIds ?? [];
    const index = folderKeyboardIndex(ids, k.source.bookmarkId, f.position);
    if (index === undefined) clearTarget();
    else tryTarget({ kind: 'folder', folderId: f.folderId, index }, true);
    say('kbPosition', [f.position + 1, ids.length]);
  }

  async function refocus(keys: string[]) {
    await nextTick();
    for (const key of keys) {
      const el = doc.querySelector<HTMLElement>(`[data-item-key="${key.replace(/["\\]/g, '\\$&')}"]`);
      if (el) return el.focus();
    }
  }

  /** The keyup after a keyboard drop mustn't activate the focused button (Space activates on keyup). */
  function suppressNextKeyup() {
    const stop = (e: KeyboardEvent) => {
      if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
    };
    win.addEventListener('keyup', stop, { capture: true, once: true });
  }

  async function dropByKey() {
    const k = kb;
    if (!k) return;
    const t = target.value;
    const ok = canDrop;
    const choose = k.choose;
    end();
    if (choose) {
      const choice = (await deps.chooseMerge?.(k.key, `shortcut:${choose.bookmarkId}`)) ?? null;
      if (choice === 'folder') return void (await deps.commit(k.source, { kind: 'merge', bookmarkId: choose.bookmarkId }));
      if (choice === 'swap') {
        await deps.commit(k.source, choose.swap);
        say('kbDropped', [name(k.key)]);
      } else say('kbNotMoved', [name(k.key)]);
      return refocus([k.key]);
    }
    if (t && ok) {
      await deps.commit(k.source, t);
      say('kbDropped', [name(k.key)]);
    } else say('kbNotMoved', [name(k.key)]);
    // Into a Popup Folder, the Shortcut isn't shown any more: focus the Folder.
    return refocus(t?.kind === 'folder' ? [k.key, `folder:${t.folderId}`] : [k.key]);
  }

  function cancelByKey() {
    const k = kb;
    end();
    say('kbCancelled');
    if (k) void refocus([k.key]);
  }

  function onKeyMoveKeydown(e: KeyboardEvent) {
    const k = kb;
    if (!k) return;
    if (isArrowKey(e.key) && !e.altKey && !e.ctrlKey && !e.metaKey) {
      e.preventDefault();
      e.stopPropagation();
      if (k.grid) {
        const columns = deps.columns();
        k.grid.cell = stepCell(k.grid.cell, e.key, k.grid.span, columns, spareRow(deps.layout(), columns));
        aimKeyGrid(k);
      } else if (k.folder) {
        const count = deps.layout().folders.find((f) => f.id === k.folder?.folderId)?.shortcutIds.length ?? 1;
        const step = e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 1;
        k.folder.position = Math.max(0, Math.min(count - 1, k.folder.position + step));
        aimKeyFolder(k);
      }
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      e.stopPropagation();
      suppressNextKeyup();
      void dropByKey();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      e.stopPropagation();
      cancelByKey();
    } else if (e.key === 'Tab') {
      cancelByKey(); // focus moves on as usual
    }
  }

  function onKeyMoveKeyup(e: KeyboardEvent) {
    if (e.key === 'Enter' || e.key === ' ') e.preventDefault();
  }

  function onKeyMovePointerDown() {
    if (kb) cancelByKey();
  }

  function listenKeys(on: boolean) {
    const method = on ? 'addEventListener' : 'removeEventListener';
    win[method]('keydown', onKeyMoveKeydown as EventListener, { capture: true });
    win[method]('keyup', onKeyMoveKeyup as EventListener, { capture: true });
    win[method]('pointerdown', onKeyMovePointerDown, { capture: true });
  }

  /** Common checks for a keyboard pick-up; true if it may start. */
  function canPickUp(e: KeyboardEvent): boolean {
    if (!deps.editMode.value || press || sizing || kb || source.value) return false;
    if ((e.key !== 'Enter' && e.key !== ' ') || e.altKey || e.ctrlKey || e.metaKey || e.repeat) return false;
    e.preventDefault();
    return true;
  }

  function lift(k: KeyMove) {
    kb = k;
    source.value = k.source;
    listenKeys(true);
    say('kbPickedUp', [name(k.key)]);
  }

  watch(deps.editMode, (on) => {
    if (!on) end();
  });

  return {
    source,
    preview,
    target,
    active,
    dragKey,
    mergeKey,
    highlightKey,
    resizing,
    cursor,
    announcement,

    /**
     * Enter/Space on a focused grid item in Edit mode: pick it up for keyboard moving.
     * `itemCell`/`span` are where it's displayed now. Returns whether it was picked up.
     */
    keyPickUp(e: KeyboardEvent, src: DragSource, el: HTMLElement, itemCell: Cell, span: Span): boolean {
      if (!canPickUp(e)) return false;
      const cell = { ...itemCell };
      lift({ source: src, el, key: sourceKey(src), grid: { cell, origin: { ...cell }, span } });
      cursor.value = { cell, span, ok: true };
      return true;
    },

    /** Enter/Space on a focused Shortcut inside a Folder: pick it up to reorder it there. */
    keyPickUpInFolder(e: KeyboardEvent, bookmarkId: string, folderId: string, el: HTMLElement): boolean {
      const ids = deps.layout().folders.find((f) => f.id === folderId)?.shortcutIds ?? [];
      const position = ids.indexOf(bookmarkId);
      if (position < 0 || !canPickUp(e)) return false;
      const src: DragSource = { kind: 'shortcut', bookmarkId };
      lift({ source: src, el, key: sourceKey(src), folder: { folderId, position } });
      return true;
    },

    /** StartGrid tells the drag how to measure it. */
    attachGrid(measure: () => GridGeometry | undefined) {
      geometry = measure;
      return () => {
        if (geometry === measure) geometry = NO_GEOMETRY;
      };
    },

    /**
     * pointerdown on something draggable (`src`), or on the page's background (`null`:
     * long-press into Edit mode only). For a grid item, `itemCell`/`span` are where it is
     * displayed now; a Shortcut in a Folder or the picker has neither.
     * Ignored for non-primary buttons, during another drag, and outside Edit mode unless
     * long-press can enter it.
     */
    press(e: PressEvent, src: DragSource | null, el: HTMLElement, itemCell?: Cell, span: Span = ONE) {
      if (e.button !== 0 || !e.isPrimary || press || sizing) return;
      const editing = deps.editMode.value;
      if (editing ? !src : !deps.enterEditMode) return;
      const geo = geometry();
      if (itemCell && !geo) return;
      const rect = el.getBoundingClientRect();
      const touch = e.pointerType === 'touch';
      const p: Press = {
        source: src,
        el,
        startX: e.clientX,
        startY: e.clientY,
        pointerId: e.pointerId,
        offsetX: e.clientX - rect.left,
        offsetY: e.clientY - rect.top,
        grab: itemCell && geo ? grabOffset(cellAt(geo, e.clientX, e.clientY), itemCell, span) : { col: 0, row: 0 },
        span,
        overlay: el.closest('[data-drag-overlay]'),
        touch,
        armed: editing && !touch,
        holdTimer: 0,
        held: false,
        lastX: e.clientX,
        lastY: e.clientY,
      };
      press = p;
      if (!p.armed) p.holdTimer = win.setTimeout(() => onHold(p), editing ? TOUCH_HOLD_MS : LONG_PRESS_MS);
      listen(true);
    },

    onTouchMove,

    /** pointerdown on an Inline Folder's resize handle; `cell`/`span` as displayed now. */
    /** pointerdown on the corner handle of an Inline Folder or Widget (`key`), shown at `cell`/`span`. */
    pressResize(e: PressEvent, key: string, cell: Cell, span: Span) {
      if (!deps.editMode.value || e.button !== 0 || !e.isPrimary || press || sizing || !geometry()) return;
      sizing = { key, cell, span, startX: e.clientX, startY: e.clientY, pointerId: e.pointerId, accepted: null };
      listen(true);
    },

    /**
     * Shift+arrow on a focused Inline Folder or Widget in Edit mode: one cell wider (→),
     * narrower (←), taller (↓) or shorter (↑), committed at once and announced. `span`
     * is its displayed size. Returns whether the key was handled.
     */
    keyResize(e: KeyboardEvent, key: string, span: Span): boolean {
      if (!deps.editMode.value || press || sizing || kb || source.value) return false;
      if (!e.shiftKey || e.altKey || e.ctrlKey || e.metaKey) return false;
      const next = stepSpan(span, e.key);
      if (!next) return false;
      e.preventDefault();
      const result = resizeGridItem(deps.layout(), key, next, { columns: deps.columns(), now: 0, widgetLimits });
      const got = result.ok ? spanIn(result.layout, key) : undefined;
      const before = spanIn(deps.layout(), key);
      if (!got || (got.cols === before?.cols && got.rows === before.rows)) {
        say('kbResizeLimit', [name(key)]);
        return true;
      }
      deps.commitResize?.(key, next); // the request: the store re-checks it the same way
      say('kbResized', [name(key), got.cols, got.rows]);
      return true;
    },

    cancel: end,
  };
}

export type Drag = ReturnType<typeof createDrag>;
