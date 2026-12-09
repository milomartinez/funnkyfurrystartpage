import { afterEach, describe, expect, it, vi } from 'vitest';
import { nextTick, ref } from 'vue';

import type { DragSource, DropTarget } from '@/core/drag';
import type { GridGeometry } from '@/core/drag-target';
import { addWidget, createFolder, emptyLayout, placeBookmark, setFolderMode, type Layout } from '@/core/layout';
import { createDrag, type DragDeps } from './dragController';

// 4 columns, 100 × 50 px cells, 10 px gaps: cell (row r, col c) starts at (110c, 60r).
const GEO: GridGeometry = { left: 0, top: 0, width: 430, columns: 4, rowHeight: 50, gap: 10 };
const at = (row: number, col: number) => ({ x: col * 110 + 20, y: row * 60 + 20 });

/** a b . .  /  F (Inline, 2×2, at row 1 col 0) */
function sample(): Layout {
  let l = emptyLayout();
  l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 0 } }, 1);
  l = placeBookmark(l, 'b', { kind: 'page', cell: { row: 0, col: 1 } }, 1);
  l = createFolder(l, { id: 'F', name: 'Work', cell: { row: 1, col: 0 }, now: 1 });
  l = setFolderMode(l, 'F', 'inline', 1);
  return { ...l, folders: l.folders.map((f) => ({ ...f, span: { cols: 2, rows: 2 } })) };
}

function setup(layout = sample(), extra: Partial<DragDeps> = {}) {
  const editMode = ref(true);
  const commits: [DragSource, DropTarget][] = [];
  const resizes: [string, { cols: number; rows: number }][] = [];
  const drag = createDrag({
    layout: () => layout,
    columns: () => 4,
    editMode,
    commit: (s, t) => commits.push([s, t]),
    commitResize: (id, span) => resizes.push([id, span]),
    ...extra,
  });
  drag.attachGrid(() => GEO);
  const el = document.createElement('div');
  document.body.append(el);
  return { drag, editMode, commits, resizes, el };
}

const pointer = (type: string, p: { x: number; y: number }, init: PointerEventInit = {}) =>
  new PointerEvent(type, { clientX: p.x, clientY: p.y, pointerId: 1, isPrimary: true, button: 0, bubbles: true, cancelable: true, ...init });

function press(d: ReturnType<typeof setup>, p: { x: number; y: number }, source: DragSource, cell = { row: 0, col: 0 }, span = { cols: 1, rows: 1 }) {
  d.drag.press(pointer('pointerdown', p), source, d.el, cell, span);
}
const move = (p: { x: number; y: number }) => window.dispatchEvent(pointer('pointermove', p));
const up = (p: { x: number; y: number }) => window.dispatchEvent(pointer('pointerup', p));
const A: DragSource = { kind: 'shortcut', bookmarkId: 'a' };
const cellOf = (l: Layout | null, id: string) => l?.shortcuts.find((s) => s.bookmarkId === id)?.cell;

afterEach(() => {
  document.body.innerHTML = '';
  document.documentElement.className = '';
});

describe('drag', () => {
  it('is a click, not a drag, when the pointer barely moves', () => {
    const d = setup();
    press(d, at(0, 0), A);
    move({ x: at(0, 0).x + 3, y: at(0, 0).y + 2 });
    expect(d.drag.active.value).toBe(false);
    up(at(0, 0));
    expect(d.commits).toEqual([]);
    expect(document.querySelector('.drag-ghost')).toBeNull();
  });

  it('does nothing outside Edit mode or for other buttons', () => {
    const d = setup();
    d.editMode.value = false;
    press(d, at(0, 0), A);
    move(at(0, 3));
    expect(d.drag.active.value).toBe(false);
    d.editMode.value = true;
    d.drag.press(pointer('pointerdown', at(0, 0), { button: 2 }), A, d.el, { row: 0, col: 0 }, { cols: 1, rows: 1 });
    move(at(0, 3));
    expect(d.drag.active.value).toBe(false);
  });

  it('previews a move to an empty cell and commits it on release', () => {
    const d = setup();
    press(d, at(0, 0), A);
    move(at(0, 3));
    expect(d.drag.active.value).toBe(true);
    expect(d.drag.dragKey.value).toBe('shortcut:a');
    expect(document.querySelector('.drag-ghost')).not.toBeNull();
    expect(cellOf(d.drag.preview.value, 'a')).toEqual({ row: 0, col: 3 });
    up(at(0, 3));
    expect(d.commits).toEqual([[A, { kind: 'cell', cell: { row: 0, col: 3 } }]]);
    expect(d.drag.active.value).toBe(false);
    expect(d.drag.preview.value).toBeNull();
    expect(document.querySelector('.drag-ghost')).toBeNull();
  });

  it('shows no preview and commits nothing over a refused cell', () => {
    const d = setup();
    press(d, at(0, 0), A);
    move(at(1, 1)); // inside the Inline Folder
    expect(d.drag.active.value).toBe(true);
    expect(d.drag.preview.value).toBeNull();
    up(at(1, 1));
    expect(d.commits).toEqual([]);
  });

  it('commits nothing when dropped back where it started', () => {
    const d = setup();
    press(d, at(0, 0), A);
    move(at(0, 2));
    move(at(0, 0));
    up(at(0, 0));
    expect(d.commits).toEqual([]);
  });

  it('keeps the grabbed cell of a wide item under the pointer', () => {
    const d = setup();
    // Grab the Inline Folder (2×2 at row 1, col 0) by its right column, drop with the pointer at col 3, row 4.
    press(d, at(1, 1), { kind: 'folder', folderId: 'F' }, { row: 1, col: 0 }, { cols: 2, rows: 2 });
    move(at(4, 3));
    up(at(4, 3));
    expect(d.commits).toEqual([[{ kind: 'folder', folderId: 'F' }, { kind: 'cell', cell: { row: 4, col: 2 } }]]);
  });

  it('cancels on Esc without leaving Edit mode, and on leaving Edit mode', async () => {
    const d = setup();
    const outer = vi.fn();
    window.addEventListener('keydown', outer);
    press(d, at(0, 0), A);
    move(at(0, 3));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(outer).not.toHaveBeenCalled();
    expect(d.drag.active.value).toBe(false);
    up(at(0, 3));
    expect(d.commits).toEqual([]);
    window.removeEventListener('keydown', outer);

    press(d, at(0, 0), A);
    move(at(0, 3));
    d.editMode.value = false;
    await nextTick();
    expect(d.drag.active.value).toBe(false);
    expect(document.querySelector('.drag-ghost')).toBeNull();
  });

  it("swallows the click that follows a drag, but not later clicks", async () => {
    const d = setup();
    const onClick = vi.fn();
    d.el.addEventListener('click', onClick);
    press(d, at(0, 0), A);
    move(at(0, 3));
    up(at(0, 3));
    d.el.click();
    expect(onClick).not.toHaveBeenCalled();
    await new Promise((r) => setTimeout(r, 1));
    d.el.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('ignores other pointers during a drag', () => {
    const d = setup();
    press(d, at(0, 0), A);
    move(at(0, 3));
    window.dispatchEvent(pointer('pointerup', at(0, 2), { pointerId: 2 }));
    expect(d.drag.active.value).toBe(true);
    up(at(0, 3));
    expect(d.commits).toHaveLength(1);
  });
});

describe('drop to create a Folder', () => {
  afterEach(() => vi.useRealTimers());
  const B = at(0, 1);
  const nudge = (dx: number) => ({ x: B.x + dx, y: B.y });

  it('merges after holding still over a Shortcut for 500 ms, with a highlight', () => {
    vi.useFakeTimers();
    const d = setup();
    press(d, at(0, 0), A);
    move(B);
    vi.advanceTimersByTime(499);
    expect(d.drag.mergeKey.value).toBeNull();
    vi.advanceTimersByTime(1);
    expect(d.drag.mergeKey.value).toBe('shortcut:b');
    expect(d.drag.preview.value).toBeNull();
    move(nudge(30)); // still over b: stays a merge
    expect(d.drag.mergeKey.value).toBe('shortcut:b');
    up(nudge(30));
    expect(d.commits).toEqual([[A, { kind: 'merge', bookmarkId: 'b' }]]);
  });

  it('swaps, without previewing it, when released before the delay', () => {
    vi.useFakeTimers();
    const d = setup();
    press(d, at(0, 0), A);
    move(B);
    expect(d.drag.preview.value).toBeNull(); // b stays under the pointer
    vi.advanceTimersByTime(300);
    up(B);
    expect(d.commits).toEqual([[A, { kind: 'cell', cell: { row: 0, col: 1 } }]]);
  });

  it('starts the wait again when the pointer moves more than a few pixels', () => {
    vi.useFakeTimers();
    const d = setup();
    press(d, at(0, 0), A);
    move(B);
    vi.advanceTimersByTime(300);
    move(nudge(5)); // small: keeps waiting
    vi.advanceTimersByTime(150);
    move(nudge(20)); // restless: wait again
    vi.advanceTimersByTime(400);
    expect(d.drag.mergeKey.value).toBeNull();
    vi.advanceTimersByTime(100);
    expect(d.drag.mergeKey.value).toBe('shortcut:b');
  });

  it('stops merging when the pointer leaves the Shortcut', () => {
    vi.useFakeTimers();
    const d = setup();
    press(d, at(0, 0), A);
    move(B);
    vi.advanceTimersByTime(500);
    move(at(0, 3));
    expect(d.drag.mergeKey.value).toBeNull();
    expect(cellOf(d.drag.preview.value, 'a')).toEqual({ row: 0, col: 3 });
    vi.advanceTimersByTime(1000);
    expect(d.drag.mergeKey.value).toBeNull();
    up(at(0, 3));
    expect(d.commits).toEqual([[A, { kind: 'cell', cell: { row: 0, col: 3 } }]]);
  });

  it('never merges a Folder', () => {
    vi.useFakeTimers();
    let l = sample();
    l = createFolder(l, { id: 'P', name: 'Popup', cell: { row: 0, col: 3 }, now: 1 });
    const d = setup(l);
    press(d, at(0, 3), { kind: 'folder', folderId: 'P' }, { row: 0, col: 3 });
    move(B);
    vi.advanceTimersByTime(1000);
    expect(d.drag.mergeKey.value).toBeNull();
    expect(cellOf(d.drag.preview.value, 'b')).toEqual({ row: 0, col: 3 }); // previewed swap
  });

  it('cancels a pending merge on Esc', () => {
    vi.useFakeTimers();
    const d = setup();
    press(d, at(0, 0), A);
    move(B);
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    vi.advanceTimersByTime(1000);
    expect(d.drag.mergeKey.value).toBeNull();
    expect(d.commits).toEqual([]);
  });
});

describe('into, out of and within Folders', () => {
  /** a P . .  with P a Popup Folder holding x y z */
  function folderLayout(): Layout {
    let l = emptyLayout();
    l = placeBookmark(l, 'a', { kind: 'page', cell: { row: 0, col: 0 } }, 1);
    l = createFolder(l, { id: 'P', name: 'Popup', cell: { row: 0, col: 1 }, now: 1 });
    for (const id of ['x', 'y', 'z']) l = placeBookmark(l, id, { kind: 'folder', folderId: 'P' }, 1);
    return l;
  }
  const idsOf = (l: Layout | null, folderId: string) => l?.folders.find((f) => f.id === folderId)?.shortcutIds.join('');

  function zone(attrs: Record<string, string>, rect: { left: number; top: number; width: number; height: number }, parent: Element = document.body) {
    const el = document.createElement('div');
    for (const [k, v] of Object.entries(attrs)) el.setAttribute(k, v);
    el.getBoundingClientRect = () =>
      ({ ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height, x: rect.left, y: rect.top }) as DOMRect;
    parent.append(el);
    return el;
  }
  const card = (id: string, left: number, parent?: Element) =>
    zone({ 'data-drop': 'card', 'data-folder-id': 'P', 'data-bookmark-id': id }, { left, top: 0, width: 100, height: 50 }, parent);

  it('drops a Shortcut from the grid into a Popup Folder', () => {
    let under: Element | null = null;
    const d = setup(folderLayout(), { elementAt: () => under });
    under = zone({ 'data-drop': 'folder', 'data-folder-id': 'P' }, { left: 110, top: 0, width: 100, height: 50 });
    press(d, at(0, 0), A);
    move(at(0, 1));
    expect(idsOf(d.drag.preview.value, 'P')).toBe('xyza');
    expect(d.drag.mergeKey.value).toBeNull();
    up(at(0, 1));
    expect(d.commits).toEqual([[A, { kind: 'folder', folderId: 'P' }]]);
  });

  it('reorders within a Folder by which half of a card the pointer is on', () => {
    let under: Element | null = null;
    const d = setup(folderLayout(), { elementAt: () => under });
    const x = card('x', 0);
    const y = card('y', 110);
    d.drag.press(pointer('pointerdown', { x: 20, y: 20 }), { kind: 'shortcut', bookmarkId: 'x' }, x);
    under = y;
    move({ x: 190, y: 20 }); // right half of y
    expect(idsOf(d.drag.preview.value, 'P')).toBe('yxz');
    under = x; // over its own (moved) placeholder: no change
    move({ x: 120, y: 20 });
    expect(idsOf(d.drag.preview.value, 'P')).toBe('yxz');
    under = y;
    move({ x: 115, y: 20 }); // left half of y: back where it was
    expect(d.drag.preview.value).toBeNull();
    move({ x: 195, y: 20 });
    up({ x: 195, y: 20 });
    expect(d.commits).toEqual([[{ kind: 'shortcut', bookmarkId: 'x' }, { kind: 'folder', folderId: 'P', index: 2 }]]);
  });

  it('drags a Shortcut out of a Folder onto an empty cell', () => {
    let under: Element | null = null;
    const d = setup(folderLayout(), { elementAt: () => under });
    const z = card('z', 0);
    under = z;
    d.drag.press(pointer('pointerdown', { x: 20, y: 20 }), { kind: 'shortcut', bookmarkId: 'z' }, z);
    under = null;
    move(at(0, 3));
    expect(idsOf(d.drag.preview.value, 'P')).toBe('xy');
    expect(cellOf(d.drag.preview.value, 'z')).toEqual({ row: 0, col: 3 });
    up(at(0, 3));
    expect(d.commits).toEqual([[{ kind: 'shortcut', bookmarkId: 'z' }, { kind: 'cell', cell: { row: 0, col: 3 } }]]);
  });

  it('never puts a Folder into a Folder', () => {
    let l = folderLayout();
    l = createFolder(l, { id: 'Q', name: 'Other', cell: { row: 0, col: 3 }, now: 1 });
    let under: Element | null = null;
    const d = setup(l, { elementAt: () => under });
    under = zone({ 'data-drop': 'folder', 'data-folder-id': 'P' }, { left: 110, top: 0, width: 100, height: 50 });
    press(d, at(0, 3), { kind: 'folder', folderId: 'Q' }, { row: 0, col: 3 });
    move(at(0, 1));
    up(at(0, 1));
    expect(d.commits).toEqual([[{ kind: 'folder', folderId: 'Q' }, { kind: 'cell', cell: { row: 0, col: 1 } }]]); // a swap
  });

  it('in the overlay, targets only its cards, and leaving it closes it and goes on over the grid', () => {
    let under: Element | null = null;
    const leaveOverlay = vi.fn();
    const d = setup(folderLayout(), { elementAt: () => under, leaveOverlay });
    const overlay = zone({ 'data-drag-overlay': '' }, { left: 1000, top: 0, width: 400, height: 400 });
    const x = card('x', 1000, overlay);
    const y = card('y', 1110, overlay);
    under = x;
    d.drag.press(pointer('pointerdown', { x: 1020, y: 20 }), { kind: 'shortcut', bookmarkId: 'x' }, x);
    under = y;
    move({ x: 1190, y: 20 });
    expect(overlay.querySelector('.drag-ghost')).not.toBeNull(); // in the overlay's top layer
    expect(idsOf(d.drag.preview.value, 'P')).toBe('yxz');
    under = overlay; // inside the overlay, not on a card
    move({ x: 1300, y: 300 });
    expect(d.drag.target.value).toBeNull();
    expect(leaveOverlay).not.toHaveBeenCalled();

    under = null;
    move(at(0, 3));
    expect(leaveOverlay).toHaveBeenCalledTimes(1);
    expect(overlay.querySelector('.drag-ghost')).toBeNull();
    expect(document.body.querySelector(':scope > .drag-ghost')).not.toBeNull();
    move({ x: at(0, 3).x + 2, y: at(0, 3).y });
    expect(cellOf(d.drag.preview.value, 'x')).toEqual({ row: 0, col: 3 });
    up(at(0, 3));
    expect(d.commits).toEqual([[{ kind: 'shortcut', bookmarkId: 'x' }, { kind: 'cell', cell: { row: 0, col: 3 } }]]);
  });
});

describe('resizing an Inline Folder', () => {
  /** a b . .  /  F F . c  /  F F . .   (F Inline 2×2 at row 1, col 0) */
  function resizeLayout(): Layout {
    return placeBookmark(sample(), 'c', { kind: 'page', cell: { row: 1, col: 3 } }, 1);
  }
  const spanOfF = (l: Layout | null) => l?.folders.find((f) => f.id === 'F')?.span;
  const pressHandle = (d: ReturnType<typeof setup>) =>
    d.drag.pressResize(pointer('pointerdown', at(2, 1)), 'folder:F', { row: 1, col: 0 }, { cols: 2, rows: 2 });

  it('previews the new size and commits it on release', () => {
    const d = setup(resizeLayout());
    pressHandle(d);
    move(at(3, 2));
    expect(d.drag.resizing.value).toBe('folder:F');
    expect(d.drag.active.value).toBe(true);
    expect(spanOfF(d.drag.preview.value)).toEqual({ cols: 3, rows: 3 });
    up(at(3, 2));
    expect(d.resizes).toEqual([['folder:F', { cols: 3, rows: 3 }]]);
    expect(d.drag.resizing.value).toBeNull();
    expect(d.drag.preview.value).toBeNull();
  });

  it('keeps the last size that worked when the next one would overlap', () => {
    const d = setup(resizeLayout());
    pressHandle(d);
    move(at(3, 2));
    move(at(3, 3)); // 4 wide would cover c
    expect(spanOfF(d.drag.preview.value)).toEqual({ cols: 3, rows: 3 });
    up(at(3, 3));
    expect(d.resizes).toEqual([['folder:F', { cols: 3, rows: 3 }]]);
  });

  it('commits nothing when it ends at its original size (or smaller than 2×2)', () => {
    const d = setup(resizeLayout());
    pressHandle(d);
    move(at(3, 2));
    move(at(1, 0)); // asks for 1×1, clamped to 2×2: the original size
    expect(d.drag.preview.value).toBeNull();
    up(at(1, 0));
    expect(d.resizes).toEqual([]);
  });

  it('does nothing without moving, and Esc cancels', () => {
    const d = setup(resizeLayout());
    pressHandle(d);
    up(at(2, 1));
    expect(d.resizes).toEqual([]);
    pressHandle(d);
    move(at(3, 2));
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(d.drag.resizing.value).toBeNull();
    up(at(3, 2));
    expect(d.resizes).toEqual([]);
  });

  it('cannot start a move while resizing', () => {
    const d = setup(resizeLayout());
    pressHandle(d);
    press(d, at(0, 0), A);
    move(at(3, 2));
    expect(d.drag.source.value).toBeNull();
    expect(d.drag.resizing.value).toBe('folder:F');
  });
});

describe('dragging a Bookmark from the docked picker', () => {
  const N: DragSource = { kind: 'shortcut', bookmarkId: 'n' }; // not on the start page yet

  it('places it on an empty cell', () => {
    const d = setup();
    d.drag.press(pointer('pointerdown', { x: 900, y: 20 }), N, d.el);
    move(at(0, 2));
    expect(cellOf(d.drag.preview.value, 'n')).toEqual({ row: 0, col: 2 });
    up(at(0, 2));
    expect(d.commits).toEqual([[N, { kind: 'cell', cell: { row: 0, col: 2 } }]]);
  });

  it('has no target while the pointer is over the picker itself', () => {
    const dock = document.createElement('aside');
    dock.setAttribute('data-drop', 'none');
    const row = document.createElement('div');
    dock.append(row);
    document.body.append(dock);
    let under: Element | null = row;
    const d = setup(sample(), { elementAt: () => under });
    d.drag.press(pointer('pointerdown', { x: 900, y: 20 }), N, row);
    move({ x: 900, y: 60 });
    expect(d.drag.active.value).toBe(true);
    expect(d.drag.target.value).toBeNull();
    under = null;
    move(at(0, 3));
    expect(d.drag.target.value).toEqual({ kind: 'cell', cell: { row: 0, col: 3 } });
    under = row;
    move({ x: 900, y: 80 });
    up({ x: 900, y: 80 });
    expect(d.commits).toEqual([]);
  });

  it('merges it with a Shortcut on the grid after the hold', () => {
    vi.useFakeTimers();
    try {
      const d = setup();
      d.drag.press(pointer('pointerdown', { x: 900, y: 20 }), N, d.el);
      move(at(0, 1));
      vi.advanceTimersByTime(500);
      expect(d.drag.mergeKey.value).toBe('shortcut:b');
      up(at(0, 1));
      expect(d.commits).toEqual([[N, { kind: 'merge', bookmarkId: 'b' }]]);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('touch', () => {
  afterEach(() => vi.useRealTimers());
  const touchPress = (d: ReturnType<typeof setup>, p: { x: number; y: number }) =>
    d.drag.press(pointer('pointerdown', p, { pointerType: 'touch' }), A, d.el, { row: 0, col: 0 });
  const touchMove = (p: { x: number; y: number }) => window.dispatchEvent(pointer('pointermove', p, { pointerType: 'touch' }));
  const touchmoveEvent = () => new Event('touchmove', { cancelable: true }) as TouchEvent;

  it('moving before the hold is a scroll: no drag, and the page may scroll', () => {
    vi.useFakeTimers();
    const d = setup();
    touchPress(d, at(0, 0));
    const ev = touchmoveEvent();
    d.drag.onTouchMove(ev);
    expect(ev.defaultPrevented).toBe(false);
    touchMove({ x: at(0, 0).x, y: at(0, 0).y + 25 });
    vi.advanceTimersByTime(1000);
    expect(d.drag.active.value).toBe(false);
    up(at(0, 0));
    expect(d.commits).toEqual([]);
  });

  it('holding lifts the item, then the finger drags it without scrolling the page', () => {
    vi.useFakeTimers();
    const d = setup();
    touchPress(d, at(0, 0));
    touchMove({ x: at(0, 0).x + 4, y: at(0, 0).y }); // a little jitter is fine
    vi.advanceTimersByTime(300);
    expect(d.drag.active.value).toBe(true);
    expect(document.querySelector('.drag-ghost')).not.toBeNull();
    const ev = touchmoveEvent();
    d.drag.onTouchMove(ev);
    expect(ev.defaultPrevented).toBe(true);
    touchMove(at(0, 3));
    window.dispatchEvent(pointer('pointerup', at(0, 3), { pointerType: 'touch' }));
    expect(d.commits).toEqual([[A, { kind: 'cell', cell: { row: 0, col: 3 } }]]);
  });

  it("doesn't let the browser's long-press menu open while pressing", () => {
    vi.useFakeTimers();
    const d = setup();
    touchPress(d, at(0, 0));
    const menu = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    d.el.dispatchEvent(menu);
    expect(menu.defaultPrevented).toBe(true);
    d.drag.cancel();
    const later = new MouseEvent('contextmenu', { cancelable: true, bubbles: true });
    d.el.dispatchEvent(later);
    expect(later.defaultPrevented).toBe(false);
  });
});

describe('long-press into Edit mode', () => {
  afterEach(() => vi.useRealTimers());

  function setupOff() {
    const d = setup(sample(), { enterEditMode: () => (d.editMode.value = true) });
    d.editMode.value = false;
    return d;
  }

  it('enters Edit mode after holding an item still, and the press can go on to drag it', async () => {
    vi.useFakeTimers();
    const d = setupOff();
    const onClick = vi.fn();
    d.el.addEventListener('click', onClick);
    press(d, at(0, 0), A);
    vi.advanceTimersByTime(499);
    expect(d.editMode.value).toBe(false);
    vi.advanceTimersByTime(1);
    expect(d.editMode.value).toBe(true);
    await nextTick();
    move(at(0, 3));
    expect(d.drag.active.value).toBe(true);
    up(at(0, 3));
    expect(d.commits).toEqual([[A, { kind: 'cell', cell: { row: 0, col: 3 } }]]);
    d.el.click();
    expect(onClick).not.toHaveBeenCalled();
  });

  it('on the background, only enters Edit mode, and the release opens nothing', async () => {
    vi.useFakeTimers();
    const d = setupOff();
    const onClick = vi.fn();
    d.el.addEventListener('click', onClick);
    d.drag.press(pointer('pointerdown', at(3, 3)), null, d.el);
    vi.advanceTimersByTime(500);
    await nextTick();
    expect(d.editMode.value).toBe(true);
    move(at(1, 3));
    expect(d.drag.active.value).toBe(false);
    up(at(1, 3));
    d.el.click();
    expect(onClick).not.toHaveBeenCalled();
    expect(d.commits).toEqual([]);
  });

  it('is cancelled by moving or releasing early, and a quick click still clicks', () => {
    vi.useFakeTimers();
    const d = setupOff();
    const onClick = vi.fn();
    d.el.addEventListener('click', onClick);
    press(d, at(0, 0), A);
    move({ x: at(0, 0).x + 15, y: at(0, 0).y });
    vi.advanceTimersByTime(1000);
    expect(d.editMode.value).toBe(false);
    up(at(0, 0));
    press(d, at(0, 0), A);
    vi.advanceTimersByTime(200);
    up(at(0, 0));
    vi.advanceTimersByTime(1000);
    expect(d.editMode.value).toBe(false);
    d.el.click();
    expect(onClick).toHaveBeenCalledTimes(1);
  });

  it('a background press in Edit mode does nothing', () => {
    const d = setup();
    d.drag.press(pointer('pointerdown', at(3, 3)), null, d.el);
    move(at(1, 3));
    expect(d.drag.active.value).toBe(false);
  });
});

describe('auto-scroll', () => {
  function setupScroll(canScroll = true) {
    const frames: (() => void)[] = [];
    const scrolls: number[] = [];
    const d = setup(sample(), {
      frame: (cb) => frames.push(cb),
      cancelFrame: () => frames.splice(0),
      scrollBy: (dy) => (scrolls.push(dy), canScroll),
    });
    const runFrame = () => frames.shift()?.();
    return { d, frames, scrolls, runFrame };
  }
  const bottom = () => ({ x: at(0, 3).x, y: window.innerHeight - 5 });

  it('scrolls while the pointer is near the bottom edge, and stops away from it', () => {
    const { d, frames, scrolls, runFrame } = setupScroll();
    const middle = { x: at(0, 2).x, y: window.innerHeight / 2 };
    press(d, at(0, 0), A);
    move(middle);
    expect(frames).toHaveLength(1);
    runFrame(); // pointer in the middle: nothing
    expect(scrolls).toEqual([]);
    move(bottom());
    runFrame();
    runFrame();
    expect(scrolls).toHaveLength(2);
    expect(scrolls[0]).toBeGreaterThan(0);
    move(middle);
    runFrame();
    expect(scrolls).toHaveLength(2);
    expect(frames).toHaveLength(0);
  });

  it('scrolls up near the top edge, and stops when the page cannot scroll further', () => {
    const { d, frames, scrolls, runFrame } = setupScroll(false);
    press(d, at(0, 0), A);
    move({ x: at(0, 3).x, y: 2 });
    runFrame();
    expect(scrolls[0]).toBeLessThan(0);
    expect(frames).toHaveLength(0);
  });

  it('stops when the drag ends', () => {
    const { d, frames, runFrame } = setupScroll();
    press(d, at(0, 0), A);
    move(bottom());
    up(bottom());
    expect(frames).toHaveLength(0);
    runFrame();
  });
});

describe('keyboard', () => {
  const key = (k: string, init: KeyboardEventInit = {}) => new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init });
  const press_ = (k: string) => {
    const ev = key(k);
    window.dispatchEvent(ev);
    return ev;
  };
  const settle = () => new Promise((r) => setTimeout(r, 0));
  const ONE = { cols: 1, rows: 1 };
  const describe_ = (k: string) => ({ 'shortcut:a': 'Alpha', 'shortcut:b': 'Beta', 'folder:F': 'Work', 'folder:P': 'Popup' })[k] ?? k;

  function item(itemKey: string) {
    const el = document.createElement('button');
    el.setAttribute('data-item-key', itemKey);
    document.body.append(el);
    return el;
  }

  it('picks up with Enter, moves with arrows (announcing each step), drops with Enter, and refocuses', async () => {
    const d = setup(sample(), { describe: describe_ });
    const el = item('shortcut:a');
    const pick = key('Enter');
    expect(d.drag.keyPickUp(pick, A, el, { row: 0, col: 0 }, ONE)).toBe(true);
    expect(pick.defaultPrevented).toBe(true);
    expect(d.drag.active.value).toBe(true);
    expect(d.drag.announcement.value).toBe('kbPickedUp Alpha');
    expect(d.drag.cursor.value).toEqual({ cell: { row: 0, col: 0 }, span: ONE, ok: true });

    expect(press_('ArrowRight').defaultPrevented).toBe(true); // onto b: a choice
    expect(d.drag.highlightKey.value).toBe('shortcut:b');
    expect(d.drag.announcement.value).toBe('kbOverShortcut Beta');
    press_('ArrowRight'); // empty cell
    expect(d.drag.highlightKey.value).toBeNull();
    expect(cellOf(d.drag.preview.value, 'a')).toEqual({ row: 0, col: 2 });
    expect(d.drag.announcement.value).toBe('kbAtCell 1 3');
    press_('ArrowDown');
    expect(d.drag.cursor.value?.cell).toEqual({ row: 1, col: 2 });

    const drop_ = press_('Enter');
    expect(drop_.defaultPrevented).toBe(true);
    const keyup = new KeyboardEvent('keyup', { key: 'Enter', cancelable: true });
    window.dispatchEvent(keyup);
    expect(keyup.defaultPrevented).toBe(true); // doesn't also activate the focused button
    await settle();
    expect(d.commits).toEqual([[A, { kind: 'cell', cell: { row: 1, col: 2 } }]]);
    expect(d.drag.active.value).toBe(false);
    expect(d.drag.cursor.value).toBeNull();
    expect(d.drag.announcement.value).toBe('kbDropped Alpha');
    expect(document.activeElement).toBe(el);
  });

  it('marks places it cannot go, and dropping there moves nothing', async () => {
    const d = setup(sample(), { describe: describe_ });
    d.drag.keyPickUp(key(' '), { kind: 'folder', folderId: 'F' }, item('folder:F'), { row: 1, col: 0 }, { cols: 2, rows: 2 });
    press_('ArrowUp'); // over a and b
    expect(d.drag.cursor.value).toEqual({ cell: { row: 0, col: 0 }, span: { cols: 2, rows: 2 }, ok: false });
    expect(d.drag.announcement.value).toBe('kbCantDrop 1 1');
    press_('Enter');
    await settle();
    expect(d.commits).toEqual([]);
    expect(d.drag.announcement.value).toBe('kbNotMoved Work');
  });

  it('drops a Shortcut into a Folder it is moved onto', async () => {
    let l = sample();
    l = createFolder(l, { id: 'P', name: 'Popup', cell: { row: 0, col: 2 }, now: 1 });
    const d = setup(l, { describe: describe_ });
    const card = item('shortcut:a');
    d.drag.keyPickUp(key('Enter'), A, card, { row: 0, col: 0 }, ONE);
    press_('ArrowRight');
    press_('ArrowRight');
    expect(d.drag.highlightKey.value).toBe('folder:P');
    expect(d.drag.announcement.value).toBe('kbIntoFolder Popup');
    const folderEl = item('folder:P');
    press_('Enter');
    card.remove(); // a Shortcut in a Popup Folder isn't shown on the grid
    await settle();
    expect(d.commits).toEqual([[A, { kind: 'folder', folderId: 'P' }]]);
    expect(document.activeElement).toBe(folderEl); // the Shortcut isn't shown any more
  });

  it.each([
    ['swap', [[A, { kind: 'cell', cell: { row: 0, col: 1 } }]]],
    ['folder', [[A, { kind: 'merge', bookmarkId: 'b' }]]],
    [null, []],
  ] as const)('asks what to do on another Shortcut: %s', async (choice, expected) => {
    const asked: [string, string][] = [];
    const d = setup(sample(), {
      chooseMerge: (dragged, targetKey) => (asked.push([dragged, targetKey]), Promise.resolve(choice)),
    });
    d.drag.keyPickUp(key('Enter'), A, item('shortcut:a'), { row: 0, col: 0 }, ONE);
    press_('ArrowRight');
    press_('Enter');
    await settle();
    expect(asked).toEqual([['shortcut:a', 'shortcut:b']]);
    expect(d.commits).toEqual(expected);
  });

  it('reorders a Shortcut inside a Folder', async () => {
    let l = emptyLayout();
    l = createFolder(l, { id: 'P', name: 'Popup', cell: { row: 0, col: 0 }, now: 1 });
    for (const id of ['x', 'y', 'z']) l = placeBookmark(l, id, { kind: 'folder', folderId: 'P' }, 1);
    const d = setup(l);
    const X: DragSource = { kind: 'shortcut', bookmarkId: 'x' };
    expect(d.drag.keyPickUpInFolder(key('Enter'), 'x', 'P', item('shortcut:x'))).toBe(true);
    press_('ArrowLeft'); // already first
    expect(d.drag.preview.value).toBeNull();
    expect(d.drag.announcement.value).toBe('kbPosition 1 3');
    press_('ArrowRight');
    expect(d.drag.preview.value?.folders[0]?.shortcutIds).toEqual(['y', 'x', 'z']);
    expect(d.drag.announcement.value).toBe('kbPosition 2 3');
    press_('ArrowDown');
    press_('ArrowDown'); // stays last
    expect(d.drag.preview.value?.folders[0]?.shortcutIds).toEqual(['y', 'z', 'x']);
    press_('Enter');
    await settle();
    expect(d.commits).toEqual([[X, { kind: 'folder', folderId: 'P', index: 3 }]]);
  });

  it('cancels with Esc (without leaving Edit mode), Tab, a click, or leaving Edit mode', async () => {
    const d = setup();
    const el = item('shortcut:a');
    const outer = vi.fn();
    window.addEventListener('keydown', outer);
    d.drag.keyPickUp(key('Enter'), A, el, { row: 0, col: 0 }, ONE);
    press_('ArrowRight');
    press_('Escape');
    expect(outer).not.toHaveBeenCalled(); // arrows and Esc belong to the move, not to the page
    window.removeEventListener('keydown', outer);
    expect(d.drag.active.value).toBe(false);
    expect(d.drag.announcement.value).toBe('kbCancelled');

    d.drag.keyPickUp(key('Enter'), A, el, { row: 0, col: 0 }, ONE);
    expect(press_('Tab').defaultPrevented).toBe(false);
    expect(d.drag.active.value).toBe(false);

    d.drag.keyPickUp(key('Enter'), A, el, { row: 0, col: 0 }, ONE);
    window.dispatchEvent(pointer('pointerdown', at(2, 2)));
    expect(d.drag.active.value).toBe(false);

    d.drag.keyPickUp(key('Enter'), A, el, { row: 0, col: 0 }, ONE);
    d.editMode.value = false;
    await nextTick();
    expect(d.drag.active.value).toBe(false);
    expect(d.commits).toEqual([]);
  });

  it('only picks up with Enter or Space, in Edit mode, when nothing else is moving', () => {
    const d = setup();
    const el = item('shortcut:a');
    expect(d.drag.keyPickUp(key('a'), A, el, { row: 0, col: 0 }, ONE)).toBe(false);
    expect(d.drag.keyPickUp(key('Enter', { ctrlKey: true }), A, el, { row: 0, col: 0 }, ONE)).toBe(false);
    press(d, at(0, 0), A);
    move(at(0, 3));
    expect(d.drag.keyPickUp(key('Enter'), A, el, { row: 0, col: 0 }, ONE)).toBe(false);
    d.drag.cancel();
    d.editMode.value = false;
    expect(d.drag.keyPickUp(key('Enter'), A, el, { row: 0, col: 0 }, ONE)).toBe(false);
  });

  it('announces the same message twice so screen readers repeat it', () => {
    const d = setup();
    d.drag.keyPickUp(key('Enter'), A, item('shortcut:a'), { row: 0, col: 0 }, ONE);
    press_('ArrowLeft');
    const first = d.drag.announcement.value;
    press_('ArrowLeft');
    expect(d.drag.announcement.value).not.toBe(first);
    expect(d.drag.announcement.value.trim()).toBe(first.trim());
  });
});

describe('resizing a Widget', () => {
  /** W W . .  /  W W . .  /  . . . c   (Weather 2×2 at the top left) */
  function widgetLayout(): Layout {
    const l = addWidget(emptyLayout(), { id: 'W', type: 'weather', cell: { row: 0, col: 0 }, span: { cols: 2, rows: 2 } });
    return placeBookmark(l, 'c', { kind: 'page', cell: { row: 2, col: 3 } }, 1);
  }
  const keydown = (key: string, init: KeyboardEventInit = { shiftKey: true }) => new KeyboardEvent('keydown', { key, cancelable: true, ...init });

  it('drags its corner handle within its type limits (Weather: at most 3 rows)', () => {
    const d = setup(widgetLayout());
    d.drag.pressResize(pointer('pointerdown', at(1, 1)), 'widget:W', { row: 0, col: 0 }, { cols: 2, rows: 2 });
    move(at(3, 2));
    expect(d.drag.resizing.value).toBe('widget:W');
    expect(d.drag.preview.value?.widgets[0]?.span).toEqual({ cols: 3, rows: 3 });
    move(at(0, 0)); // smaller than 2×2: held at the smallest
    expect(d.drag.preview.value).toBeNull();
    move(at(5, 3)); // would cover "c": keeps the last size that worked
    expect(d.drag.preview.value).toBeNull();
    move(at(2, 2));
    up(at(2, 2));
    expect(d.resizes).toEqual([['widget:W', { cols: 3, rows: 3 }]]);
  });

  it('Shift+arrow keys resize it a cell at a time, and say so', () => {
    const d = setup(widgetLayout(), { text: (key, subs) => [key, ...subs].join(' ') });
    const right = keydown('ArrowRight');
    expect(d.drag.keyResize(right, 'widget:W', { cols: 2, rows: 2 })).toBe(true);
    expect(right.defaultPrevented).toBe(true);
    expect(d.resizes).toEqual([['widget:W', { cols: 3, rows: 2 }]]);
    expect(d.drag.announcement.value).toBe('kbResized widget:W 3 2');

    expect(d.drag.keyResize(keydown('ArrowUp'), 'widget:W', { cols: 2, rows: 2 })).toBe(true); // already its smallest
    expect(d.drag.announcement.value).toBe('kbResizeLimit widget:W');
    expect(d.resizes).toHaveLength(1);

    expect(d.drag.keyResize(keydown('ArrowRight', {}), 'widget:W', { cols: 2, rows: 2 })).toBe(false); // no Shift: a move key
    expect(d.drag.keyResize(keydown('Enter'), 'widget:W', { cols: 2, rows: 2 })).toBe(false);
    d.editMode.value = false;
    expect(d.drag.keyResize(keydown('ArrowRight'), 'widget:W', { cols: 2, rows: 2 })).toBe(false);
  });

  it('Shift+arrow keys also resize Inline Folders, never below 2×2', () => {
    const d = setup(sample(), { text: (key, subs) => [key, ...subs].join(' ') });
    d.drag.keyResize(keydown('ArrowDown'), 'folder:F', { cols: 2, rows: 2 });
    expect(d.resizes).toEqual([['folder:F', { cols: 2, rows: 3 }]]);
    d.drag.keyResize(keydown('ArrowLeft'), 'folder:F', { cols: 2, rows: 2 });
    expect(d.resizes).toHaveLength(1);
    expect(d.drag.announcement.value).toBe('kbResizeLimit folder:F');
  });
});
