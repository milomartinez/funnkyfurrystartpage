<script setup lang="ts">
/**
 * An Inline Folder: a titled N×M block showing its Shortcuts directly on the page.
 * If they don't all fit, the last tile becomes "+N more", which opens the popup.
 */
import { computed } from 'vue';

import type { Folder, Span } from '@/shared/types';
import { useDrag } from '../composables/useDrag';
import { useLayout } from '../composables/useLayout';
import { isSettingsKey, useUi } from '../composables/useUi';
import { t, tCount } from '../i18n';
import ShortcutCard from './ShortcutCard.vue';

const props = defineProps<{ folder: Folder; span: Span }>();

const store = useLayout();
const ui = useUi();
const drag = useDrag();

function onCardDown(e: PointerEvent, bookmarkId: string) {
  drag.press(e, { kind: 'shortcut', bookmarkId }, e.currentTarget as HTMLElement);
}

/** Enter/Space on a card in Edit mode: reorder it within this Folder by keyboard. */
function onCardKeydown(e: KeyboardEvent, bookmarkId: string) {
  drag.keyPickUpInFolder(e, bookmarkId, props.folder.id, e.currentTarget as HTMLElement);
}

function openSettings(e: Event) {
  e.preventDefault();
  ui.openSettings({ kind: 'folder', folderId: props.folder.id });
}

const ids = computed(() => props.folder.shortcutIds.filter((id) => store.bookmark(id)));
const capacity = computed(() => props.span.cols * props.span.rows);
const overflow = computed(() => ids.value.length > capacity.value);
const shown = computed(() => (overflow.value ? ids.value.slice(0, capacity.value - 1) : ids.value));
const hiddenCount = computed(() => ids.value.length - shown.value.length);
const label = computed(() => tCount('folderLabelOne', 'folderLabelOther', ids.value.length, [props.folder.name]));
</script>

<template>
  <section
    class="inline"
    :class="{ editing: ui.editMode.value }"
    :aria-label="label"
    data-drop="folder"
    :data-folder-id="folder.id"
    :style="folder.color ? { background: `var(--pal-${folder.color})` } : undefined"
  >
    <header class="header">
      <button
        v-if="ui.editMode.value"
        type="button"
        class="grip"
        data-drag-handle
        :data-item-key="`folder:${folder.id}`"
        :title="t('dragToMove')"
        :aria-label="t('moveFolderLabel', folder.name)"
        :aria-description="t('kbResizableHint')"
        @keydown="isSettingsKey($event) && openSettings($event)"
        @contextmenu="openSettings"
      >
        ⠿
      </button>
      <button
        v-if="ui.editMode.value"
        type="button"
        class="title title-button"
        @click="ui.openSettings({ kind: 'folder', folderId: folder.id })"
      >
        {{ folder.name }}
      </button>
      <h3 v-else class="title">{{ folder.name }}</h3>
      <button
        v-if="ui.editMode.value"
        type="button"
        class="btn btn-icon add"
        :aria-label="t('addToFolder')"
        :title="t('addToFolder')"
        @click="ui.openPicker({ kind: 'folder', folderId: folder.id })"
      >
        +
      </button>
    </header>
    <div class="cards" :style="{ gridTemplateColumns: `repeat(${span.cols}, minmax(0, 1fr))`, gridTemplateRows: `repeat(${span.rows}, minmax(0, 1fr))` }">
      <ShortcutCard
        v-for="id in shown"
        :key="id"
        :bookmark-id="id"
        :class="{ dragging: drag.dragKey.value === `shortcut:${id}` }"
        data-drop="card"
        :data-folder-id="folder.id"
        :data-bookmark-id="id"
        @pointerdown="onCardDown($event, id)"
        @keydown="onCardKeydown($event, id)"
      />
      <button v-if="overflow" type="button" class="more" @click="ui.openFolderId.value = folder.id">
        {{ t('moreShortcuts', String(hiddenCount)) }}
      </button>
      <p v-if="ids.length === 0" class="empty muted">{{ t('folderEmpty') }}</p>
    </div>
    <span v-if="ui.editMode.value" class="resize" data-resize-handle :title="t('dragToResize')" aria-hidden="true" />
  </section>
</template>

<style scoped>
.inline {
  position: relative;
  display: grid;
  grid-template-rows: auto 1fr;
  gap: var(--space-2);
  min-width: 0;
  height: 100%;
  box-sizing: border-box;
  padding: var(--space-2);
  border: 1px solid var(--border);
  border-radius: calc(var(--radius-card) + 4px);
  background: color-mix(in srgb, var(--surface) 55%, transparent);
}
.header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  min-height: 24px;
  padding: 0 var(--space-1);
}
.title {
  flex: 1;
  margin: 0;
  overflow: hidden;
  font-size: var(--font-size);
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.title-button {
  padding: 0;
  border: 0;
  background: none;
  color: inherit;
  font: inherit;
  font-weight: 600;
  text-align: start;
  text-decoration: underline dotted;
  cursor: pointer;
}
.grip {
  padding: 0 2px;
  border: 0;
  border-radius: var(--radius-small);
  background: none;
  font-family: inherit;
  color: var(--text-muted);
  font-size: 16px;
  line-height: 1;
  cursor: grab;
  touch-action: none;
}
.add {
  width: 24px;
  min-height: 24px;
  font-size: 16px;
}
.cards {
  display: grid;
  gap: var(--space-2);
  min-height: 0;
}
.more {
  border: 1px dashed var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  color: var(--text-muted);
  font: inherit;
  cursor: pointer;
}
.empty {
  grid-column: 1 / -1;
  align-self: center;
  margin: 0;
  text-align: center;
}
.inline.editing {
  border-style: dashed;
}
.dragging {
  opacity: 0.35;
}
.resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 18px;
  height: 18px;
  border-bottom-right-radius: inherit;
  background: linear-gradient(135deg, transparent 50%, var(--text-muted) 50% 58%, transparent 58% 70%, var(--text-muted) 70% 78%, transparent 78%);
  cursor: nwse-resize;
  touch-action: none;
}
</style>
