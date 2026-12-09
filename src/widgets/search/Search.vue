<script setup lang="ts">
/**
 * The Search Widget (spec §2.2): searches with the user's own default engine through
 * Firefox's `search` API; nothing is stored. Enter searches in this tab,
 * Ctrl/Cmd+Enter in a new tab, Shift+Enter in a new window (like links, spec §2.4).
 */
import { onMounted, ref, useId } from 'vue';

import { adapter } from '@/browser';
import type { SearchWhere } from '@/browser/api';
import { t } from '@/newtab/i18n';
import type { WidgetConfig } from '@/shared/types';

defineProps<{ widget: WidgetConfig }>();

const query = ref('');
const engine = ref<string>();
const inputId = useId();
let where: SearchWhere = 'current';

onMounted(async () => {
  try {
    engine.value = (await adapter.search.defaultEngine())?.name;
  } catch {
    // No engine name: the generic placeholder stays.
  }
});

function onKeydown(e: KeyboardEvent) {
  if (e.key === 'Enter') where = e.ctrlKey || e.metaKey ? 'tab' : e.shiftKey ? 'window' : 'current';
}

async function submit() {
  const q = query.value.trim();
  const w = where;
  where = 'current';
  if (!q) return;
  await adapter.search.search(q, w);
  if (w !== 'current') query.value = '';
}
</script>

<template>
  <form class="search" role="search" @submit.prevent="submit">
    <label :for="inputId" class="visually-hidden">{{ t('searchLabel') }}</label>
    <input
      :id="inputId"
      v-model="query"
      class="input search-input"
      type="search"
      data-search-widget
      autocomplete="off"
      :placeholder="engine ? t('searchPlaceholder', engine) : t('searchLabel')"
      @keydown="onKeydown"
    />
    <button type="submit" class="btn btn-primary">{{ t('searchButton') }}</button>
  </form>
</template>

<style scoped>
.search {
  display: flex;
  align-items: center;
  gap: var(--space-2);
  height: 100%;
  padding: 0 var(--space-3);
  box-sizing: border-box;
}
.search-input {
  flex: 1;
  min-width: 0;
}
</style>
