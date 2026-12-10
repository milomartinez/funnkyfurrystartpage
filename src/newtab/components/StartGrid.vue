<script setup lang="ts">
/**
 * The start page grid (spec §2.4 "Page & layout"): as many columns as the window
 * allows, items at their saved cells where they fit, wrapping where they don't.
 * In Edit mode items can be dragged; while dragging, the grid draws the drop's
 * preview (and one spare row to drop into).
 */
import { computed, nextTick, onBeforeUnmount, onMounted, useTemplateRef, watch } from 'vue';

import type { DragSource } from '@/core/drag';
import { arrange, columnsFor } from '@/core/grid';
import { gridItems } from '@/core/layout';
import type { Folder, WidgetConfig } from '@/shared/types';
import { widgetView } from '@/widgets/registry';
import { readGeometry, useDrag } from '../composables/useDrag';
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { removeWidgetWithUndo } from '../composables/widgetActions';
import { t } from '../i18n';
import FolderInline from './FolderInline.vue';
import FolderPopupCell from './FolderPopupCell.vue';
import ShortcutCard from './ShortcutCard.vue';
import WelcomeCard from './WelcomeCard.vue';
import WidgetFrame from './WidgetFrame.vue';

const store = useLayout();
const ui = useUi();
const drag = useDrag();
const grid = useTemplateRef<HTMLElement>('grid');

/** What the grid shows: the drop preview while dragging, otherwise the saved layout. */
const shown = computed(() => drag.preview.value ?? store.layout.value);
const arrangement = computed(() => arrange(gridItems(shown.value), ui.columns.value));

type Item =
  | { key: string; kind: 'shortcut'; bookmarkId: string }
  | { key: string; kind: 'folder'; folder: Folder }
  | { key: string; kind: 'widget'; widget: WidgetConfig };

const items = computed<Item[]>(() => {
  const list: Item[] = [];
  for (const s of shown.value.shortcuts) {
    if (s.cell && store.bookmark(s.bookmarkId)) list.push({ key: `shortcut:${s.bookmarkId}`, kind: 'shortcut', bookmarkId: s.bookmarkId });
  }
  for (const f of shown.value.folders) list.push({ key: `folder:${f.id}`, kind: 'folder', folder: f });
  // Widgets of a type this version doesn't know (or turned off) aren't drawn.
  for (const w of shown.value.widgets) {
    if (w.enabled && widgetView(w.type)) list.push({ key: `widget:${w.id}`, kind: 'widget', widget: w });
  }
  return list;
});

/** First run: nothing picked yet (no Shortcuts, no Folders), outside Edit mode. */
const showWelcome = computed(
  () =>
    store.ready.value &&
    !ui.editMode.value &&
    store.layout.value.shortcuts.length === 0 &&
    store.layout.value.folders.length === 0,
);

function place(key: string) {
  const cell = arrangement.value.cells.get(key);
  const span = arrangement.value.spans.get(key);
  if (!cell || !span) return { display: 'none' };
  return {
    gridColumn: `${cell.col + 1} / span ${span.cols}`,
    gridRow: `${cell.row + 1} / span ${span.rows}`,
  };
}

function spanOf(key: string) {
  return arrangement.value.spans.get(key) ?? { cols: 1, rows: 1 };
}

/** Inline Folders and Widgets can be resized (Popup Folders and Shortcuts are one cell). */
const resizable = (item: Item) => item.kind === 'widget' || (item.kind === 'folder' && item.folder.mode === 'inline');

/**
 * Keys on a focused grid item in Edit mode: Shift+arrows resize it (if it can be), Enter
 * or Space pick it up for keyboard moving. Only the item itself counts
 * (`data-item-key`), not controls inside it: an Inline Folder moves by its grip, and its
 * cards handle their own keys.
 */
function onCellKeydown(e: KeyboardEvent, item: Item) {
  const t = e.target instanceof HTMLElement ? e.target : null;
  if (!t || t.closest('[data-item-key]')?.getAttribute('data-item-key') !== item.key) return;
  if (resizable(item) && drag.keyResize(e, item.key, spanOf(item.key))) return;
  if (item.kind === 'widget' && ui.editMode.value && !drag.active.value && (e.key === 'Delete' || e.key === 'Backspace')) {
    if (e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
    e.preventDefault();
    void removeWidgetWithUndo(item.widget.id);
    return;
  }
  const cell = arrangement.value.cells.get(item.key);
  if (cell) drag.keyPickUp(e, sourceOf(item), t, cell, spanOf(item.key));
}

/** The keyboard cursor: where the lifted item would land. */
const cursorEl = useTemplateRef<HTMLElement>('cursorEl');
const cursorStyle = computed(() => {
  const c = drag.cursor.value;
  if (!c) return undefined;
  return {
    gridColumn: `${c.cell.col + 1} / span ${c.span.cols}`,
    gridRow: `${c.cell.row + 1} / span ${c.span.rows}`,
  };
});
watch(
  () => drag.cursor.value,
  async () => {
    await nextTick();
    cursorEl.value?.scrollIntoView?.({ block: 'nearest' });
  },
);

/** A press on the grid's empty background: long-press enters Edit mode. */
function onBackgroundDown(e: PointerEvent) {
  const t = e.target as Element | null;
  if (t === e.currentTarget || t?.classList.contains('spare-row')) drag.press(e, null, e.currentTarget as HTMLElement);
}

function sourceOf(item: Item): DragSource {
  if (item.kind === 'shortcut') return { kind: 'shortcut', bookmarkId: item.bookmarkId };
  if (item.kind === 'folder') return { kind: 'folder', folderId: item.folder.id };
  return { kind: 'widget', widgetId: item.widget.id };
}

/**
 * Start a (possible) drag, or a resize from an Inline Folder's or Widget's corner handle.
 * Items with a drag handle only drag by it (their body holds other controls).
 */
function onPointerDown(e: PointerEvent, item: Item) {
  const el = e.currentTarget as HTMLElement;
  if (resizable(item) && e.target instanceof Element && e.target.closest('[data-resize-handle]')) {
    const cell = arrangement.value.cells.get(item.key);
    if (cell) drag.pressResize(e, item.key, cell, spanOf(item.key));
    return;
  }
  // Outside Edit mode an Inline Folder's body only long-presses into Edit mode (it
  // drags by its grip, which only shows in Edit mode); its cards handle their own presses.
  if (!ui.editMode.value && item.kind === 'folder' && item.folder.mode === 'inline') {
    drag.press(e, null, el);
    return;
  }
  // A Widget in use: its own controls (search box, buttons, links) work as usual;
  // elsewhere on it, a long-press enters Edit mode.
  if (!ui.editMode.value && item.kind === 'widget') {
    if (!(e.target instanceof Element && e.target.closest('input, button, a, select, textarea'))) drag.press(e, null, el);
    return;
  }
  const handle = el.querySelector('[data-drag-handle]');
  if (handle && !(e.target instanceof Element && handle.contains(e.target))) return;
  const cell = arrangement.value.cells.get(item.key);
  if (!cell) return;
  drag.press(e, sourceOf(item), el, cell, spanOf(item.key));
}

let observer: ResizeObserver | undefined;
let detachGrid: (() => void) | undefined;
function measure() {
  const el = grid.value;
  if (!el) return;
  const style = getComputedStyle(el);
  const px = (name: string) => parseFloat(style.getPropertyValue(name)) || 0;
  ui.columns.value = columnsFor(el.clientWidth, px('--cell-width'), px('--gap'));
}
onMounted(() => {
  measure();
  observer = new ResizeObserver(measure);
  if (grid.value) observer.observe(grid.value);
  detachGrid = drag.attachGrid(() => (grid.value ? readGeometry(grid.value, ui.columns.value) : undefined));
});
onBeforeUnmount(() => {
  observer?.disconnect();
  detachGrid?.();
  drag.cancel();
});
</script>

<template>
  <section
    ref="grid"
    class="grid"
    :style="{ gridTemplateColumns: `repeat(${ui.columns.value}, minmax(0, 1fr))` }"
    @pointerdown="onBackgroundDown"
    @touchmove="drag.onTouchMove"
  >
    <template v-for="item in items" :key="item.key">
      <div
        class="cell"
        :class="{
          dragging: drag.dragKey.value === item.key,
          'drop-target': drag.highlightKey.value === item.key,
          resizing: drag.resizing.value === item.key,
        }"
        :style="place(item.key)"
        @pointerdown="onPointerDown($event, item)"
        @keydown="onCellKeydown($event, item)"
      >
        <ShortcutCard v-if="item.kind === 'shortcut'" :bookmark-id="item.bookmarkId" />
        <FolderInline v-else-if="item.kind === 'folder' && item.folder.mode === 'inline'" :folder="item.folder" :span="spanOf(item.key)" />
        <FolderPopupCell v-else-if="item.kind === 'folder'" :folder="item.folder" />
        <WidgetFrame v-else :widget="item.widget" />
      </div>
    </template>
    <div
      v-if="drag.cursor.value"
      ref="cursorEl"
      class="kb-cursor"
      :class="{ refused: !drag.cursor.value.ok }"
      :style="cursorStyle"
      aria-hidden="true"
    />
    <div v-if="drag.active.value" class="spare-row" :style="{ gridRow: arrangement.rows + 1 }" aria-hidden="true" />
    <WelcomeCard v-if="showWelcome" class="welcome-cell" :style="{ gridRow: `${arrangement.rows + 1} / span 2` }" />
  </section>
</template>

<style scoped>
.grid {
  display: grid;
  user-select: none;
  grid-auto-rows: var(--cell-height);
  gap: var(--gap);
  max-width: var(--page-max-width);
  margin: 0 auto;
}
.cell {
  min-width: 0;
}
.cell.dragging {
  opacity: 0.35;
}
.cell.resizing {
  outline: 2px dashed var(--accent);
  outline-offset: 2px;
  border-radius: var(--radius-card);
}
.kb-cursor {
  z-index: 1;
  border: 2px dashed var(--accent);
  border-radius: var(--radius-card);
  pointer-events: none;
}
.kb-cursor.refused {
  border-color: var(--danger);
}
.cell.drop-target {
  border-radius: var(--radius-card);
  outline: 3px solid var(--accent);
  outline-offset: 3px;
  transform: scale(1.06);
  transition: transform 120ms ease;
}
.spare-row {
  grid-column: 1 / -1;
}
.welcome-cell {
  grid-column: 1 / -1;
}
</style>
