<script setup lang="ts">
/** A Folder's settings in Edit mode: name, mode, color, add Shortcuts, delete. */
import { computed, onMounted, ref, useTemplateRef, watch } from 'vue';

import type { FolderMode } from '@/shared/types';
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';
import ColorChoice from './ColorChoice.vue';

const props = defineProps<{ folderId: string; focusName?: boolean }>();
const emit = defineEmits<{ close: [] }>();

const store = useLayout();
const ui = useUi();

const folder = computed(() => store.layout.value.folders.find((f) => f.id === props.folderId));

const name = ref(folder.value?.name ?? '');
const nameError = ref(false);
const nameInput = useTemplateRef<HTMLInputElement>('nameInput');
watch(
  () => folder.value?.name,
  (n) => {
    if (n !== undefined && document.activeElement !== nameInput.value) name.value = n;
  },
);
function saveName() {
  nameError.value = !name.value.trim();
  if (!nameError.value && name.value.trim() !== folder.value?.name) void store.renameFolder(props.folderId, name.value);
}
onMounted(() => {
  if (props.focusName) {
    nameInput.value?.focus();
    nameInput.value?.select();
  }
});

const mode = computed({
  get: () => folder.value?.mode ?? 'popup',
  set: (m: FolderMode) => void store.setFolderMode(props.folderId, m),
});
const color = computed({
  get: () => folder.value?.color,
  set: (c) => void store.setFolderColor(props.folderId, c),
});

function addShortcuts() {
  emit('close');
  ui.openPicker({ kind: 'folder', folderId: props.folderId });
}

const alsoDelete = ref(false);
async function remove() {
  await store.deleteFolder(props.folderId, { deleteBookmarks: alsoDelete.value });
  emit('close');
}
</script>

<template>
  <BaseDialog v-if="folder" :title="t('folderSettingsTitle')" @close="emit('close')">
    <form class="field" @submit.prevent="saveName">
      <label class="field">
        <span>{{ t('folderName') }}</span>
        <input
          ref="nameInput"
          v-model="name"
          class="input"
          type="text"
          required
          :aria-invalid="nameError"
          @blur="saveName"
        />
      </label>
      <p v-if="nameError" class="error">{{ t('folderNameRequired') }}</p>
    </form>

    <fieldset class="field modes">
      <legend>{{ t('folderMode') }}</legend>
      <label class="check"><input v-model="mode" type="radio" value="popup" /> {{ t('modePopup') }}</label>
      <label class="check"><input v-model="mode" type="radio" value="inline" /> {{ t('modeInline') }}</label>
    </fieldset>

    <ColorChoice v-model="color" />

    <div>
      <button type="button" class="btn" @click="addShortcuts">+ {{ t('addToFolder') }}</button>
    </div>

    <div class="danger-zone">
      <label class="check">
        <input v-model="alsoDelete" type="checkbox" />
        {{ t('alsoDeleteBookmarks') }}
      </label>
      <button type="button" class="btn btn-danger" @click="remove">{{ t('deleteFolder') }}</button>
    </div>
  </BaseDialog>
</template>

<style scoped>
.modes {
  margin: 0;
  padding: 0;
  border: 0;
}
.modes legend {
  padding: 0;
  margin-bottom: var(--space-1);
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.check {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.danger-zone {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border);
}
</style>
