<script setup lang="ts">
/** A Widget's settings in Edit mode: its own settings (if any) and Remove. */
import { computed } from 'vue';

import { widgetName, widgetView } from '@/widgets/registry';
import { useLayout } from '../composables/useLayout';
import { removeWidgetWithUndo } from '../composables/widgetActions';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{ widgetId: string }>();
const emit = defineEmits<{ close: [] }>();

const store = useLayout();

const widget = computed(() => store.layout.value.widgets.find((w) => w.id === props.widgetId));
const name = computed(() => (widget.value ? t(widgetName(widget.value.type)) : ''));
const settingsView = computed(() => (widget.value ? widgetView(widget.value.type)?.settings : undefined));

async function remove() {
  emit('close');
  await removeWidgetWithUndo(props.widgetId);
}
</script>

<template>
  <BaseDialog v-if="widget" :title="t('widgetSettingsTitle', name)" @close="emit('close')">
    <component :is="settingsView" v-if="settingsView" :widget="widget" />
    <p v-else class="muted">{{ t('widgetNoSettings') }}</p>
    <div class="danger-zone">
      <button type="button" class="btn btn-danger" @click="remove">{{ t('removeWidget') }}</button>
    </div>
  </BaseDialog>
</template>

<style scoped>
.danger-zone {
  display: flex;
  justify-content: flex-end;
  padding-top: var(--space-3);
  border-top: 1px solid var(--border);
}
</style>
