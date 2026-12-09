<script setup lang="ts">
/** Modal dialog on the native <dialog>: focus stays inside, Esc closes, clicking the backdrop closes. */
import { onMounted, useId, useTemplateRef } from 'vue';

import { t } from '../i18n';

defineProps<{ title: string; wide?: boolean }>();
const emit = defineEmits<{ close: [] }>();

const dialog = useTemplateRef<HTMLDialogElement>('dialog');
const titleId = useId();

onMounted(() => dialog.value?.showModal());

function onClick(e: MouseEvent) {
  // A click on the <dialog> element itself (not its content) is a click on the backdrop.
  if (e.target === dialog.value) dialog.value?.close();
}
</script>

<template>
  <dialog
    ref="dialog"
    class="dialog"
    :class="{ wide }"
    :aria-labelledby="titleId"
    @close="emit('close')"
    @click="onClick"
  >
    <div class="dialog-body">
      <header class="dialog-header">
        <h2 :id="titleId">{{ title }}</h2>
        <slot name="header-actions" />
        <button type="button" class="btn btn-icon" :aria-label="t('close')" :title="t('close')" @click="dialog?.close()">
          ×
        </button>
      </header>
      <slot />
    </div>
  </dialog>
</template>

<style scoped>
.dialog {
  width: min(440px, calc(100vw - 32px));
  max-height: min(720px, calc(100vh - 64px));
  padding: 0;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface-raised);
  color: var(--text);
  box-shadow: var(--shadow-overlay);
}
.dialog.wide {
  width: min(880px, calc(100vw - 32px));
}
.dialog::backdrop {
  background: var(--backdrop);
}
.dialog-body {
  display: grid;
  gap: var(--space-4);
  padding: var(--space-4);
}
.dialog-header {
  display: flex;
  align-items: center;
  gap: var(--space-2);
}
.dialog-header h2 {
  flex: 1;
  margin: 0;
  font-size: 18px;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
</style>
