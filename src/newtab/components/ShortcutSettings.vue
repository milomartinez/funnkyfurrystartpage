<script setup lang="ts">
/** A Shortcut's settings in Edit mode: name, icon, color, where it sits, remove. Changes apply at once. */
import { computed, ref, useTemplateRef, watch } from 'vue';

import { folderOf } from '@/core/layout';
import { customIconUrl, displayDomain } from '@/core/shortcut-display';
import { adapter } from '@/browser';
import { siteAccessPatterns } from '@/core/site-icon';
import { blobToIconDataUri } from '../imageIcon';
import { findSiteIcon } from '../siteIcon';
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

// Name: the Bookmark's own title, so renaming here renames it in Firefox too.
const name = ref(entry.value?.title ?? '');
const nameInput = useTemplateRef<HTMLInputElement>('nameInput');
watch(
  () => entry.value?.title,
  (n) => {
    if (n !== undefined && document.activeElement !== nameInput.value) name.value = n;
  },
);
function saveName() {
  if (entry.value && name.value.trim() !== entry.value.title) void store.renameBookmark(props.bookmarkId, name.value);
}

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
const iconError = ref<'url' | 'upload' | 'find' | null>(null);
const iconUrlOpen = ref(false);
async function onUpload(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = '';
  if (!file) return;
  try {
    await store.setShortcutIcon(props.bookmarkId, await blobToIconDataUri(file));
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

// "Find site icon" (ADR 0002): ask for this one site, read its page once, give the access back.
const canFind = computed(() => !!entry.value && !!siteAccessPatterns(entry.value.url));
const finding = ref(false);
async function findIcon() {
  const url = entry.value?.url;
  if (!url || finding.value) return;
  const access = adapter.siteIcons.requestAccess(url); // first, while this is still the click
  finding.value = true;
  try {
    const release = await access;
    if (!release) return; // refused: leave everything as it was
    try {
      const icon = await findSiteIcon(adapter.siteIcons, url);
      if (icon) await store.setShortcutIcon(props.bookmarkId, icon);
      iconError.value = icon ? null : 'find';
    } finally {
      await release();
    }
  } finally {
    finding.value = false;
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
    <form class="field" @submit.prevent="saveName">
      <label class="field">
        <span>{{ t('shortcutName') }}</span>
        <input
          ref="nameInput"
          v-model="name"
          class="input"
          type="text"
          :placeholder="displayDomain(entry.url)"
          aria-describedby="shortcut-name-hint"
          @blur="saveName"
        />
      </label>
      <p id="shortcut-name-hint" class="muted hint">{{ t('shortcutNameHint') }} · {{ displayDomain(entry.url) }}</p>
    </form>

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
        <button v-if="canFind" type="button" class="btn" :disabled="finding" :title="t('iconFindHint')" @click="findIcon">
          {{ finding ? t('iconFinding') : t('iconFind') }}
        </button>
      </div>
      <form v-if="iconUrlOpen" class="icon-url" @submit.prevent="useIconUrl">
        <input v-model="iconUrl" class="input" type="url" :aria-label="t('iconUrlLabel')" placeholder="https://…" />
        <button type="submit" class="btn">{{ t('save') }}</button>
      </form>
      <p v-if="iconError === 'url'" class="error">{{ t('iconUrlInvalid') }}</p>
      <p v-if="iconError === 'upload'" class="error">{{ t('iconUploadError') }}</p>
      <p v-if="iconError === 'find'" class="error">{{ t('iconFindError') }}</p>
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
.hint {
  margin: 0;
  font-size: 0.85em;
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
