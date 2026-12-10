<script setup lang="ts">
import { onBeforeUnmount, onMounted, watch } from 'vue';

import { useThemeSetting } from '@/themes/themes';

import BookmarkPicker from './components/BookmarkPicker.vue';
import DockedPicker from './components/DockedPicker.vue';
import FolderOverlay from './components/FolderOverlay.vue';
import FolderSettings from './components/FolderSettings.vue';
import MergeChoiceDialog from './components/MergeChoiceDialog.vue';
import AddWidgetDialog from './components/AddWidgetDialog.vue';
import WidgetSettings from './components/WidgetSettings.vue';
import PageSettings from './components/PageSettings.vue';
import UndoBar from './components/UndoBar.vue';
import ShortcutSettings from './components/ShortcutSettings.vue';
import StartGrid from './components/StartGrid.vue';
import TopBar from './components/TopBar.vue';
import { useDrag } from './composables/useDrag';
import { useLayout } from './composables/useLayout';
import { useUi } from './composables/useUi';
import { t } from './i18n';

const store = useLayout();
const ui = useUi();
const drag = useDrag();

// The saved theme, once settings have loaded (main.ts already showed the last one used here).
watch(
  () => [store.ready.value, store.settings.value.theme] as const,
  ([ready, theme]) => {
    if (ready) useThemeSetting(theme);
  },
  { immediate: true },
);

/** Alt+E (fallback Alt+Shift+E) toggles Edit mode; Esc leaves it when no dialog is open. */
function onKeydown(e: KeyboardEvent) {
  if (e.code === 'KeyE' && e.altKey && !e.ctrlKey && !e.metaKey) {
    e.preventDefault();
    ui.toggleEditMode();
  } else if (e.key === 'Escape' && ui.editMode.value && !ui.dialogOpen() && !drag.active.value) {
    ui.editMode.value = false;
  }
}

onMounted(() => {
  void store.init();
  window.addEventListener('keydown', onKeydown);
});
onBeforeUnmount(() => {
  window.removeEventListener('keydown', onKeydown);
  store.dispose();
});
</script>

<template>
  <main class="start-page" :class="{ editing: ui.editMode.value }">
    <TopBar />
    <p v-if="!store.ready.value" class="muted loading">{{ t('loading') }}</p>
    <StartGrid />
    <DockedPicker v-if="ui.editMode.value" class="docked-picker" />

    <FolderOverlay />
    <BookmarkPicker v-if="ui.picker.value" :target="ui.picker.value" @close="ui.picker.value = null" />
    <ShortcutSettings
      v-if="ui.settings.value?.kind === 'shortcut'"
      :key="`s:${ui.settings.value.bookmarkId}`"
      :bookmark-id="ui.settings.value.bookmarkId"
      @close="ui.settings.value = null"
    />
    <FolderSettings
      v-else-if="ui.settings.value?.kind === 'folder'"
      :key="`f:${ui.settings.value.folderId}`"
      :folder-id="ui.settings.value.folderId"
      :focus-name="ui.settings.value.focusName"
      @close="ui.settings.value = null"
    />
    <WidgetSettings
      v-else-if="ui.settings.value?.kind === 'widget'"
      :key="`w:${ui.settings.value.widgetId}`"
      :widget-id="ui.settings.value.widgetId"
      @close="ui.settings.value = null"
    />
    <AddWidgetDialog v-if="ui.addWidgetOpen.value" @close="ui.addWidgetOpen.value = false" />
    <PageSettings v-if="ui.pageSettingsOpen.value" @close="ui.pageSettingsOpen.value = false" />
    <UndoBar />
    <MergeChoiceDialog v-if="ui.mergeChoice.value" :request="ui.mergeChoice.value" />
    <p class="visually-hidden" role="status" aria-live="polite">{{ drag.announcement.value }}</p>
    <p class="visually-hidden page-status" role="status" aria-live="polite">{{ ui.status.value }}</p>
  </main>
</template>

<style scoped>
.start-page {
  min-height: 100vh;
  padding: var(--space-4) var(--space-6) var(--space-6);
  box-sizing: border-box;
}
.start-page {
  --dock-width: 320px;
}
.start-page.editing {
  user-select: none;
}
/* Edit mode: the docked Bookmark picker takes the right side; the grid gets narrower.
   760px = DOCK_MIN_WIDTH in useUi.ts. */
@media (min-width: 760px) {
  .start-page.editing {
    padding-right: calc(var(--dock-width) + var(--space-6));
  }
}
/* Too narrow for a side panel: "+" still opens the picker as a dialog. */
@media (max-width: 759px) {
  .docked-picker {
    display: none;
  }
}
.loading {
  text-align: center;
}
</style>
