<script setup lang="ts">
/**
 * The Bookmark picker's contents (spec §2.1 "Picking & adding"): search all Bookmarks,
 * grouped by their Firefox folder, ✓ on ones already on the start page; "New page" at
 * the top. Picking places the Bookmark (or moves it, if it's already a Shortcut).
 * Shown in a dialog (BookmarkPicker) or, in Edit mode, docked as a side panel
 * (DockedPicker), where rows can also be dragged onto the grid or into a Folder.
 */
import { computed, nextTick, ref, useId, useTemplateRef, watch } from 'vue';

import { searchBookmarks, type BookmarkEntry } from '@/core/bookmarks';
import { folderOf } from '@/core/layout';
import type { Placement } from '@/core/layout';
import { cardTitle, displayDomain } from '@/core/shortcut-display';
import { normalizePageUrl } from '@/core/url';
import { useDrag } from '../composables/useDrag';
import { useLayout } from '../composables/useLayout';
import { useUi, type PickerTarget } from '../composables/useUi';
import { t } from '../i18n';
import LetterTile from './LetterTile.vue';

const props = defineProps<{ target: PickerTarget; docked?: boolean }>();
/** `done`: a Bookmark was placed (the dialog closes; the docked panel stays). */
const emit = defineEmits<{ done: [] }>();

const store = useLayout();
const ui = useUi();
const drag = useDrag();
const ids = { list: useId(), option: useId(), url: useId() };


// Search & list
const query = ref('');
const search = useTemplateRef<HTMLInputElement>('search');
const results = computed(() => searchBookmarks(store.bookmarks.value, query.value));
const groups = computed(() => {
  const map = new Map<string, BookmarkEntry[]>();
  for (const e of results.value) {
    const key = e.path.join(' › ');
    map.set(key, [...(map.get(key) ?? []), e]);
  }
  return [...map.entries()].map(([path, entries]) => ({ path, entries }));
});
const active = ref(0);
watch(query, () => (active.value = 0));

function status(id: string): string | undefined {
  const layout = store.layout.value;
  if (!layout.shortcuts.some((s) => s.bookmarkId === id)) return undefined;
  const f = folderOf(layout, id);
  return f ? t('pickerInFolder', f.name) : t('pickerOnStartPage');
}

function placement(): Placement {
  return props.target.kind === 'folder'
    ? { kind: 'folder', folderId: props.target.folderId }
    : { kind: 'page', cell: store.nextFreeCell(ui.columns.value) };
}

async function pick(entry: BookmarkEntry) {
  await store.placeBookmark(entry.id, placement());
  emit('done');
}

/** Docked: a row can be dragged onto the grid or into a Folder. */
function onRowDown(e: PointerEvent, entry: BookmarkEntry) {
  if (props.docked) drag.press(e, { kind: 'shortcut', bookmarkId: entry.id }, e.currentTarget as HTMLElement);
}

function onKeydown(e: KeyboardEvent) {
  const n = results.value.length;
  if (!n) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    active.value = (active.value + (e.key === 'ArrowDown' ? 1 : -1) + n) % n;
    void nextTick(() => document.getElementById(`${ids.option}-${active.value}`)?.scrollIntoView({ block: 'nearest' }));
  } else if (e.key === 'Enter') {
    e.preventDefault();
    const entry = results.value[active.value];
    if (entry) void pick(entry);
  }
}

// New page
const newPageOpen = ref(false);
const newTitle = ref('');
const newUrl = ref('');
const urlError = ref(false);
const urlInput = useTemplateRef<HTMLInputElement>('urlInput');

async function openNewPage() {
  newPageOpen.value = true;
  await nextTick();
  urlInput.value?.focus();
}

async function addNewPage() {
  const url = normalizePageUrl(newUrl.value);
  urlError.value = !url;
  if (!url) return;
  await store.addNewPage({ title: newTitle.value.trim() || displayDomain(url), url }, placement());
  newPageOpen.value = false;
  newTitle.value = '';
  newUrl.value = '';
  emit('done');
}

// Index of each entry in the flat results, for aria-activedescendant ids.
const indexOf = computed(() => new Map(results.value.map((e, i) => [e.id, i])));

// The dialog focuses search on open; the docked panel doesn't steal focus.
if (!props.docked) void nextTick(() => search.value?.focus());
</script>

<template>
  <div class="picker" :class="{ docked }">
    <section class="new-page">
      <button v-if="!newPageOpen" type="button" class="btn" @click="openNewPage">+ {{ t('newPage') }}</button>
      <form v-else class="new-page-form" @submit.prevent="addNewPage">
        <label class="field url">
          <span>{{ t('newPageUrl') }}</span>
          <input
            ref="urlInput"
            v-model="newUrl"
            class="input"
            type="text"
            inputmode="url"
            autocomplete="url"
            placeholder="example.com"
            :aria-invalid="urlError"
            :aria-describedby="urlError ? ids.url : undefined"
          />
        </label>
        <label class="field">
          <span>{{ t('newPageTitle') }}</span>
          <input v-model="newTitle" class="input" type="text" />
        </label>
        <button type="submit" class="btn btn-primary">{{ t('newPageAdd') }}</button>
        <p v-if="urlError" :id="ids.url" class="error full">{{ t('newPageInvalidUrl') }}</p>
        <p class="muted hint full">{{ t('newPageHint') }}</p>
      </form>
    </section>

    <input
      ref="search"
      v-model="query"
      class="input"
      type="search"
      role="combobox"
      :aria-label="t('pickerSearch')"
      :placeholder="t('pickerSearch')"
      :aria-controls="ids.list"
      aria-expanded="true"
      :aria-activedescendant="results.length ? `${ids.option}-${active}` : undefined"
      @keydown="onKeydown"
    />

    <div :id="ids.list" class="list" role="listbox" :aria-label="t('pickerSearch')" @touchmove="drag.onTouchMove">
      <template v-for="group in groups" :key="group.path">
        <div class="group" role="presentation">{{ group.path }}</div>
        <div
          v-for="entry in group.entries"
          :id="`${ids.option}-${indexOf.get(entry.id)}`"
          :key="entry.id"
          role="option"
          class="option"
          :class="{ active: indexOf.get(entry.id) === active }"
          :aria-selected="indexOf.get(entry.id) === active"
          @click="pick(entry)"
          @pointerdown="onRowDown($event, entry)"
          @mousemove="active = indexOf.get(entry.id) ?? active"
        >
          <LetterTile :title="entry.title" :url="entry.url" mini />
          <span class="option-text">
            <span class="option-title">{{ cardTitle(entry.title, entry.url) }}</span>
            <span class="option-url muted">{{ displayDomain(entry.url) }}</span>
          </span>
          <span v-if="status(entry.id)" class="placed">✓ {{ status(entry.id) }}</span>
        </div>
      </template>
      <p v-if="store.bookmarks.value.length === 0" class="muted">{{ t('pickerNoBookmarks') }}</p>
      <p v-else-if="results.length === 0" class="muted">{{ t('pickerNoResults') }}</p>
    </div>
  </div>
</template>

<style scoped>
.picker {
  display: grid;
  gap: var(--space-4);
}
.picker.docked {
  display: flex;
  flex-direction: column;
  gap: var(--space-3);
  min-height: 0;
}
.docked .new-page-form {
  grid-template-columns: 1fr;
}
.docked .list {
  flex: 1;
  max-height: none;
  min-height: 0;
}
.docked .option {
  cursor: grab;
}
.docked .option-text {
  flex-direction: column;
  gap: 0;
}
.new-page-form {
  display: grid;
  grid-template-columns: 2fr 1fr auto;
  align-items: end;
  gap: var(--space-2);
}
.full {
  grid-column: 1 / -1;
}
.hint {
  margin: 0;
  font-size: var(--font-size-small);
}
.list {
  max-height: 50vh;
  overflow-y: auto;
}
.group {
  position: sticky;
  top: 0;
  padding: var(--space-2) var(--space-1) var(--space-1);
  background: var(--surface-raised);
  color: var(--text-muted);
  font-size: var(--font-size-small);
  font-weight: 600;
}
.option {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2);
  border-radius: var(--radius-small);
  cursor: pointer;
}
.option.active {
  background: var(--surface-hover);
}
.option-text {
  display: flex;
  flex: 1;
  gap: var(--space-2);
  min-width: 0;
  align-items: baseline;
}
.option-title,
.option-url {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.option-url {
  font-size: var(--font-size-small);
}
.placed {
  flex: none;
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
@media (max-width: 600px) {
  .new-page-form {
    grid-template-columns: 1fr;
  }
}
</style>
