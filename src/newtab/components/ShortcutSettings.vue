<script setup lang="ts">
/** A Shortcut's settings in Edit mode: color, where it sits, remove. Changes apply at once. */
import { computed, ref } from 'vue';

import { folderOf } from '@/core/layout';
import { cardTitle, customIconUrl, displayDomain } from '@/core/shortcut-display';
import { fileToIconDataUri } from '../imageIcon';
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';
import ColorChoice from './ColorChoice.vue';
import ShortcutIcon from './ShortcutIcon.vue';

const props = defineProps<{ bookmarkId: string }>();
const emit = defineEmits<{ close: [] }>();

const store = useLayout();
const ui = useUi();

const entry = computed(() => store.bookmark(props.bookmarkId));
const shortcut = computed(() => store.layout.value.shortcuts.find((s) => s.bookmarkId === props.bookmarkId));

const color = computed({
  get: () => shortcut.value?.color,
  set: (c) => void store.setShortcutColor(props.bookmarkId, c),
});

const place = computed({
  get: () => folderOf(store.layout.value, props.bookmarkId)?.id ?? '',
  set: (folderId: string) =>
    void store.placeBookmark(
      props.bookmarkId,
      folderId ? { kind: 'folder', folderId } : { kind: 'page', cell: store.nextFreeCell(ui.columns.value) },
    ),
});

// Icon
const iconUrl = ref('');
const iconError = ref<'url' | 'upload' | null>(null);
const iconUrlOpen = ref(false);
async function onUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    await store.setShortcutIcon(props.bookmarkId, await fileToIconDataUri(file));
    iconError.value = null;
  } catch {
    iconError.value = 'upload';
  }
}
function useIconUrl() {
  const url = customIconUrl(iconUrl.value);
  iconError.value = url ? null : 'url';
  if (url) {
    void store.setShortcutIcon(props.bookmarkId, url);
    iconUrlOpen.value = false;
    iconUrl.value = '';
  }
}

const alsoDelete = ref(false);
async function remove() {
  await store.removeShortcut(props.bookmarkId, { deleteBookmark: alsoDelete.value });
  emit('close');
}
</script>

<template>
  <BaseDialog v-if="entry && shortcut" :title="t('shortcutSettingsTitle')" @close="emit('close')">
    <div class="summary">
      <strong>{{ cardTitle(entry.title, entry.url) }}</strong>
      <span class="muted">{{ displayDomain(entry.url) }}</span>
    </div>

    <div class="field">
      <span>{{ t('icon') }}</span>
      <div class="icon-row">
        <ShortcutIcon :title="entry.title" :url="entry.url" :custom-icon="shortcut.customIcon" />
        <button v-if="shortcut.customIcon" type="button" class="btn" @click="store.setShortcutIcon(bookmarkId, undefined)">
          {{ t('iconSite') }}
        </button>
        <label class="btn">
          {{ t('iconUpload') }}
          <input class="visually-hidden" type="file" accept="image/png,image/jpeg,image/gif,image/webp,image/svg+xml,image/x-icon" @change="onUpload" />
        </label>
        <button v-if="!iconUrlOpen" type="button" class="btn" @click="iconUrlOpen = true">{{ t('iconFromUrl') }}</button>
      </div>
      <form v-if="iconUrlOpen" class="icon-url" @submit.prevent="useIconUrl">
        <input v-model="iconUrl" class="input" type="url" :aria-label="t('iconUrlLabel')" placeholder="https://…" />
        <button type="submit" class="btn">{{ t('save') }}</button>
      </form>
      <p v-if="iconError === 'url'" class="error">{{ t('iconUrlInvalid') }}</p>
      <p v-if="iconError === 'upload'" class="error">{{ t('iconUploadError') }}</p>
    </div>

    <ColorChoice v-model="color" />

    <label class="field">
      <span>{{ t('placeLabel') }}</span>
      <select v-model="place" class="input">
        <option value="">{{ t('placeStartPage') }}</option>
        <option v-for="f in store.layout.value.folders" :key="f.id" :value="f.id">{{ f.name }}</option>
      </select>
    </label>

    <div class="danger-zone">
      <label class="check">
        <input v-model="alsoDelete" type="checkbox" />
        {{ t('alsoDeleteBookmark') }}
      </label>
      <button type="button" class="btn btn-danger" @click="remove">{{ t('removeShortcut') }}</button>
    </div>
  </BaseDialog>
</template>

<style scoped>
.summary {
  display: grid;
  gap: 2px;
}
.icon-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: var(--space-2);
}
.icon-url {
  display: flex;
  gap: var(--space-2);
}
.icon-url .input {
  flex: 1;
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
.check {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
</style>
