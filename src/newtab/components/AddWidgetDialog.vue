<script setup lang="ts">
/** "Add Widget" in Edit mode: every Widget type; the new one goes in the first empty cell. */
import { nextTick } from 'vue';

import { WIDGET_TYPES, widgetName } from '@/widgets/registry';
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';

const emit = defineEmits<{ close: [] }>();
const store = useLayout();
const ui = useUi();

async function add(type: string, span: { cols: number; rows: number }) {
  const id = await store.addWidget(type, span, ui.columns.value);
  ui.announce(t('widgetAdded', t(widgetName(type))));
  emit('close');
  await nextTick();
  document.querySelector<HTMLElement>(`[data-item-key="widget:${id}"]`)?.focus();
}
</script>

<template>
  <BaseDialog :title="t('addWidgetTitle')" @close="emit('close')">
    <ul class="types">
      <li v-for="w in WIDGET_TYPES" :key="w.type">
        <button type="button" class="btn type" @click="add(w.type, w.span)">
          {{ t(widgetName(w.type)) }}
          <span class="muted size">{{ w.span.cols }}×{{ w.span.rows }}</span>
        </button>
      </li>
    </ul>
  </BaseDialog>
</template>

<style scoped>
.types {
  display: grid;
  gap: var(--space-2);
  margin: 0;
  padding: 0;
  list-style: none;
}
.type {
  width: 100%;
  justify-content: space-between;
}
.size {
  font-size: var(--font-size-small);
}
</style>
