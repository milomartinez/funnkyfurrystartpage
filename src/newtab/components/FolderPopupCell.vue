<script setup lang="ts">
/** A Popup Folder on the grid: one cell with name, mini icons and a count (Question 13). */
import { computed } from 'vue';

import type { Folder } from '@/shared/types';
import { useLayout } from '../composables/useLayout';
import { isSettingsKey, useUi } from '../composables/useUi';
import { t, tCount } from '../i18n';
import ShortcutIcon from './ShortcutIcon.vue';

const props = defineProps<{ folder: Folder }>();

const store = useLayout();
const ui = useUi();

const previews = computed(() =>
  props.folder.shortcutIds
    .map((id) => store.bookmark(id))
    .filter((b) => b !== undefined)
    .slice(0, 4)
    .map((b) => ({ ...b, customIcon: store.layout.value.shortcuts.find((s) => s.bookmarkId === b.id)?.customIcon })),
);
const label = computed(() =>
  tCount('folderLabelOne', 'folderLabelOther', props.folder.shortcutIds.length, [props.folder.name]),
);

function onClick() {
  if (ui.editMode.value) ui.openSettings({ kind: 'folder', folderId: props.folder.id });
  else ui.openFolderId.value = props.folder.id;
}

/** Edit mode: F2 / Shift+F10 / the context-menu key open its settings (Enter and Space move it). */
function openSettings(e: Event) {
  if (!ui.editMode.value) return;
  e.preventDefault();
  ui.openSettings({ kind: 'folder', folderId: props.folder.id });
}
</script>

<template>
  <button
    type="button"
    class="folder"
    :class="{ editing: ui.editMode.value }"
    :aria-label="label"
    :aria-description="ui.editMode.value ? t('kbItemHint') : undefined"
    :title="folder.name"
    :data-item-key="`folder:${folder.id}`"
    data-drop="folder"
    :data-folder-id="folder.id"
    :style="folder.color ? { background: `var(--pal-${folder.color})` } : undefined"
    @click="onClick"
    @keydown="isSettingsKey($event) && openSettings($event)"
    @contextmenu="openSettings"
  >
    <span class="name">{{ folder.name }}</span>
    <span class="meta">
      <span class="minis">
        <ShortcutIcon v-for="b in previews" :key="b.id" :title="b.title" :url="b.url" :custom-icon="b.customIcon" mini />
      </span>
      <span class="count">{{ folder.shortcutIds.length }}</span>
    </span>
  </button>
</template>

<style scoped>
.folder {
  display: grid;
  align-content: center;
  gap: var(--space-1);
  min-width: 0;
  height: 100%;
  box-sizing: border-box;
  padding: 0 var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-card);
  color: var(--text);
  font: inherit;
  text-align: start;
  cursor: pointer;
}
.folder:hover {
  filter: brightness(0.98);
}
.name {
  overflow: hidden;
  font-weight: 600;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
}
.minis {
  display: flex;
  gap: 3px;
  min-height: 18px;
}
.count {
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.folder.editing {
  border-style: dashed;
  animation: wiggle 0.5s ease-in-out infinite alternate;
}
@keyframes wiggle {
  from {
    transform: rotate(-0.6deg);
  }
  to {
    transform: rotate(0.6deg);
  }
}
</style>
