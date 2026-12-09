<script setup lang="ts">
/**
 * First run (spec §2.1): shown below everything while nothing has been picked (no
 * Shortcuts, no Folders) and outside Edit mode. "Pick Bookmarks" enters Edit mode (with
 * the docked picker, or the picker dialog where the window is too narrow for it);
 * "Start with my Bookmarks Toolbar" puts the Toolbar's Bookmarks on the start page.
 */
import { computed, nextTick } from 'vue';

import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { t, tCount } from '../i18n';

const store = useLayout();
const ui = useUi();

const toolbarCount = computed(() => store.toolbar.value.length);

function pickBookmarks() {
  ui.editMode.value = true;
  if (!ui.dockFits()) ui.openPicker({ kind: 'page' });
}

async function startWithToolbar() {
  const ids = await store.seedFromToolbar(ui.columns.value);
  if (!ids.length) return;
  ui.announce(tCount('welcomeSeededOne', 'welcomeSeededOther', ids.length));
  // This card goes away: put focus on the first new Shortcut instead.
  await nextTick();
  document.querySelector<HTMLElement>(`[data-item-key="shortcut:${ids[0]}"]`)?.focus();
}
</script>

<template>
  <div class="welcome">
    <p class="message">{{ t('emptyGridMessage') }}</p>
    <div class="actions">
      <button type="button" class="btn btn-primary" @click="pickBookmarks">{{ t('emptyGridAction') }}</button>
      <button v-if="toolbarCount > 0" type="button" class="btn" @click="startWithToolbar">
        {{ tCount('welcomeToolbarOne', 'welcomeToolbarOther', toolbarCount) }}
      </button>
    </div>
  </div>
</template>

<style scoped>
.welcome {
  display: grid;
  justify-items: center;
  align-content: center;
  gap: var(--space-3);
  height: 100%;
  box-sizing: border-box;
  padding: var(--space-4);
  border: 1px dashed var(--border);
  border-radius: var(--radius-card);
  color: var(--text-muted);
  text-align: center;
}
.message {
  margin: 0;
}
.actions {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: var(--space-2);
}
</style>
