<script setup lang="ts">
/** The Bookmark picker as a dialog (spec §2.1 "Picking & adding"): closes once a Bookmark is placed. */
import { computed } from 'vue';

import { useLayout } from '../composables/useLayout';
import type { PickerTarget } from '../composables/useUi';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';
import PickerContent from './PickerContent.vue';

const props = defineProps<{ target: PickerTarget }>();
const emit = defineEmits<{ close: [] }>();

const store = useLayout();

const targetFolder = computed(() =>
  props.target.kind === 'folder'
    ? store.layout.value.folders.find((f) => f.id === (props.target as { folderId: string }).folderId)
    : undefined,
);
const title = computed(() => (targetFolder.value ? t('pickerTitleFolder', targetFolder.value.name) : t('pickerTitle')));
</script>

<template>
  <BaseDialog :title="title" wide @close="emit('close')">
    <PickerContent :target="target" @done="emit('close')" />
  </BaseDialog>
</template>
