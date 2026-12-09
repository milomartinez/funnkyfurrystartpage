<script setup lang="ts">
/** Corner controls: "+" and ⚙ Settings (always), Edit/Done, and New Folder / Add Widget in Edit mode. */
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { t } from '../i18n';

const store = useLayout();
const ui = useUi();

async function newFolder() {
  const folderId = await store.createFolder(t('newFolderDefaultName'), store.nextFreeCell(ui.columns.value));
  ui.openSettings({ kind: 'folder', folderId, focusName: true });
}
</script>

<template>
  <nav class="bar">
    <button v-if="ui.editMode.value" type="button" class="btn" @click="newFolder">
      {{ t('newFolderButton') }}
    </button>
    <button v-if="ui.editMode.value" type="button" class="btn" @click="ui.addWidgetOpen.value = true">
      {{ t('addWidgetButton') }}
    </button>
    <button
      type="button"
      class="btn"
      :class="{ 'btn-primary': ui.editMode.value }"
      :aria-pressed="ui.editMode.value"
      :title="`${ui.editMode.value ? t('doneButton') : t('editButton')} (${t('editShortcutHint')})`"
      aria-keyshortcuts="Alt+E"
      @click="ui.toggleEditMode()"
    >
      {{ ui.editMode.value ? t('doneButton') : t('editButton') }}
    </button>
    <button
      type="button"
      class="btn btn-icon"
      :aria-label="t('addButton')"
      :title="t('addButton')"
      @click="ui.openPicker({ kind: 'page' })"
    >
      +
    </button>
    <button
      type="button"
      class="btn btn-icon"
      :aria-label="t('pageSettingsButton')"
      :title="t('pageSettingsButton')"
      @click="ui.pageSettingsOpen.value = true"
    >
      <span aria-hidden="true">⚙</span>
    </button>
  </nav>
</template>

<style scoped>
.bar {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
  max-width: var(--page-max-width);
  margin: 0 auto var(--space-4);
}
</style>
