<script setup lang="ts">
/**
 * The Bookmark picker docked as a side panel in Edit mode (spec §2.1 "Edit mode"):
 * drag a Bookmark onto an empty cell or a Folder, or click it to place it in the first
 * empty cell. Not a drop target itself (`data-drop="none"`).
 */
import { useId } from 'vue';

import { t } from '../i18n';
import PickerContent from './PickerContent.vue';

const titleId = useId();
</script>

<template>
  <aside class="dock" :aria-labelledby="titleId" data-drop="none">
    <h2 :id="titleId" class="dock-title">{{ t('pickerTitle') }}</h2>
    <p class="muted dock-hint">{{ t('dockHint') }}</p>
    <PickerContent :target="{ kind: 'page' }" docked />
  </aside>
</template>

<style scoped>
.dock {
  position: fixed;
  top: 0;
  right: 0;
  bottom: 0;
  z-index: 10;
  display: flex;
  flex-direction: column;
  gap: var(--space-2);
  width: var(--dock-width);
  box-sizing: border-box;
  padding: var(--space-4);
  border-left: 1px solid var(--border);
  background: var(--surface-raised);
  box-shadow: var(--shadow-overlay);
}
.dock-title {
  margin: 0;
  font-size: 18px;
}
.dock-hint {
  margin: 0 0 var(--space-2);
  font-size: var(--font-size-small);
}
</style>
