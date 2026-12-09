<script setup lang="ts">
/**
 * A Folder opened as an overlay: all its Shortcuts (Popup mode, or "+N more"). In Edit
 * mode they can be dragged to reorder them; dragging one past the overlay's edge closes
 * it, so the Shortcut can be dropped on the start page.
 */
import { computed } from 'vue';

import { useDrag } from '../composables/useDrag';
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';
import ShortcutCard from './ShortcutCard.vue';

const store = useLayout();
const ui = useUi();
const drag = useDrag();

const shown = computed(() => drag.preview.value ?? store.layout.value);
const folder = computed(() => shown.value.folders.find((f) => f.id === ui.openFolderId.value));

function onCardDown(e: PointerEvent, bookmarkId: string) {
  drag.press(e, { kind: 'shortcut', bookmarkId }, e.currentTarget as HTMLElement);
}

/** Enter/Space on a card in Edit mode: reorder it within this Folder by keyboard. */
function onCardKeydown(e: KeyboardEvent, bookmarkId: string) {
  if (folder.value) drag.keyPickUpInFolder(e, bookmarkId, folder.value.id, e.currentTarget as HTMLElement);
}
const ids = computed(() => folder.value?.shortcutIds.filter((id) => store.bookmark(id)) ?? []);

function close() {
  ui.openFolderId.value = null;
}
</script>

<template>
  <BaseDialog v-if="folder" :title="folder.name" wide data-drag-overlay @close="close">
    <template v-if="ui.editMode.value" #header-actions>
      <button type="button" class="btn" @click="ui.openPicker({ kind: 'folder', folderId: folder.id })">
        + {{ t('addToFolder') }}
      </button>
    </template>
    <div v-if="ids.length" class="cards" data-drop="folder" :data-folder-id="folder.id" @touchmove="drag.onTouchMove">
      <ShortcutCard
        v-for="id in ids"
        :key="id"
        :bookmark-id="id"
        :class="{ dragging: drag.dragKey.value === `shortcut:${id}` }"
        data-drop="card"
        :data-folder-id="folder.id"
        :data-bookmark-id="id"
        @pointerdown="onCardDown($event, id)"
        @keydown="onCardKeydown($event, id)"
      />
    </div>
    <p v-else class="muted">{{ t('folderEmpty') }}</p>
  </BaseDialog>
</template>

<style scoped>
.dragging {
  opacity: 0.35;
}
.cards {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(var(--cell-width), 1fr));
  grid-auto-rows: var(--cell-height);
  gap: var(--gap);
  max-height: 60vh;
  overflow-y: auto;
  padding: 2px;
}
</style>
