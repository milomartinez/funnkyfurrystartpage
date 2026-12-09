<script setup lang="ts">
/**
 * Asked when a Shortcut is dropped with the keyboard on another Shortcut: there's no
 * hover delay on a keyboard, so the user chooses between swapping and making a Folder.
 */
import type { MergeChoiceRequest } from '../composables/useUi';
import { useUi } from '../composables/useUi';
import { t } from '../i18n';
import BaseDialog from './BaseDialog.vue';

const props = defineProps<{ request: MergeChoiceRequest }>();

const ui = useUi();
let answered = false;

function answer(choice: 'swap' | 'folder' | null) {
  if (answered) return;
  answered = true;
  props.request.resolve(choice);
  ui.mergeChoice.value = null;
}
</script>

<template>
  <BaseDialog :title="t('kbChooseTitle')" @close="answer(null)">
    <p class="text">{{ t('kbChooseText', [request.dragged, request.target]) }}</p>
    <div class="actions">
      <button type="button" class="btn" autofocus @click="answer('swap')">{{ t('kbChooseSwap') }}</button>
      <button type="button" class="btn btn-primary" @click="answer('folder')">{{ t('kbChooseFolder') }}</button>
    </div>
  </BaseDialog>
</template>

<style scoped>
.text {
  margin: 0;
}
.actions {
  display: flex;
  justify-content: flex-end;
  gap: var(--space-2);
}
</style>
