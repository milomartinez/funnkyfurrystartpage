<script setup lang="ts">
/** "Clock removed. Undo" at the bottom of the page for a few seconds (useUi.offerUndo). */
import { useUi } from '../composables/useUi';
import { t } from '../i18n';

const ui = useUi();

async function undo() {
  const offer = ui.undoOffer.value;
  ui.dismissUndo();
  await offer?.undo();
}
</script>

<template>
  <div v-if="ui.undoOffer.value" class="undo-bar">
    <span>{{ ui.undoOffer.value.text }}</span>
    <button type="button" class="btn" data-undo-button @click="undo">{{ t('undoButton') }}</button>
    <button type="button" class="btn btn-icon" :aria-label="t('close')" :title="t('close')" @click="ui.dismissUndo()">×</button>
  </div>
</template>

<style scoped>
.undo-bar {
  position: fixed;
  inset-block-end: var(--space-4);
  inset-inline-start: 50%;
  z-index: 20;
  display: flex;
  align-items: center;
  gap: var(--space-3);
  padding: var(--space-2) var(--space-2) var(--space-2) var(--space-4);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  box-shadow: var(--shadow-overlay);
  transform: translateX(-50%);
}
:dir(rtl) .undo-bar {
  transform: translateX(50%);
}
</style>
