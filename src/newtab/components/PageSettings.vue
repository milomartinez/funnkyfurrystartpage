<script setup lang="ts">
/**
 * The ⚙ Settings dialog (spec §2.4 "Settings panel"): the theme (applied and saved as
 * soon as it's picked); and export and import of the layout (spec §2.3). Background
 * comes later.
 *
 * Import: pick a file → it's checked → a summary of what will happen, and what to do
 * with Shortcuts whose Bookmark isn't on this device → "Replace my layout" downloads a
 * backup of the current one, then replaces it.
 */
import { computed, ref, shallowRef, useId, useTemplateRef } from 'vue';

import type { MessageKey } from '@/browser';
import { exportFileName, parseExport, type ImportPlan } from '@/core/transfer';
import type { LayoutExport, ThemeSetting } from '@/shared/types';
import { THEME_SETTINGS } from '@/themes/themes';
import { useLayout } from '../composables/useLayout';
import { useUi } from '../composables/useUi';
import { downloadJson } from '../download';
import { t, tCount } from '../i18n';
import BaseDialog from './BaseDialog.vue';

const emit = defineEmits<{ close: [] }>();
const store = useLayout();
const ui = useUi();
const ids = { file: useId(), status: useId() };

// Theme
const theme = computed({
  get: () => store.settings.value.theme,
  set: (v: ThemeSetting) => void store.setTheme(v),
});

// Export
function exportNow() {
  downloadJson(exportFileName(new Date()), store.exportLayout());
  ui.announce(t('exportDone'));
}

// Import
const fileInput = useTemplateRef<HTMLInputElement>('fileInput');
const pending = shallowRef<{ data: LayoutExport; plan: ImportPlan } | null>(null);
const missingChoice = ref<'create' | 'skip'>('create');
const importError = ref('');
const busy = ref(false);

async function onFile(e: Event) {
  const input = e.target as HTMLInputElement;
  const file = input.files?.[0];
  input.value = ''; // picking the same file again still fires
  importError.value = '';
  pending.value = null;
  if (!file) return;
  let json: unknown;
  try {
    json = JSON.parse(await file.text());
  } catch {
    importError.value = t('importNotLayout');
    return;
  }
  const parsed = parseExport(json);
  if (!parsed.ok) {
    importError.value = t(parsed.reason === 'newer' ? 'importNewer' : 'importNotLayout');
    return;
  }
  pending.value = { data: parsed.data, plan: store.planImport(parsed.data) };
  missingChoice.value = 'create';
}

const summary = computed(() => {
  const p = pending.value;
  if (!p) return null;
  const total = p.data.shortcuts.length;
  return {
    items: t('importItems', [String(total), String(p.data.settings.folders.length), String(p.data.settings.widgets.length)]),
    found: total ? t('importFound', [String(p.plan.matches.size), String(total)]) : '',
    missing: p.plan.missing,
  };
});

async function confirmImport() {
  const p = pending.value;
  if (!p || busy.value) return;
  busy.value = true;
  try {
    // First a backup of what's about to be replaced (spec §2.3).
    downloadJson(exportFileName(new Date(), true), store.exportLayout());
    const created = await store.importLayout(p.data, missingChoice.value);
    pending.value = null;
    ui.announce(created ? tCount('importDoneCreatedOne', 'importDoneCreatedOther', created) : t('importDone'));
    emit('close');
  } catch {
    importError.value = t('importFailed');
  } finally {
    busy.value = false;
  }
}
</script>

<template>
  <BaseDialog :title="t('pageSettingsTitle')" @close="emit('close')">
    <fieldset class="group">
      <legend>{{ t('themeLabel') }}</legend>
      <label v-for="id in THEME_SETTINGS" :key="id" class="check">
        <input v-model="theme" type="radio" name="theme" :value="id" />
        {{ t(`theme_${id}` as MessageKey) }}
      </label>
    </fieldset>

    <section class="section" :aria-labelledby="`${ids.file}-h`">
      <h3 :id="`${ids.file}-h`" class="heading">{{ t('layoutHeading') }}</h3>
      <p class="muted hint">{{ t('layoutHint') }}</p>
      <div class="row">
        <button type="button" class="btn" @click="exportNow">{{ t('exportButton') }}</button>
        <button type="button" class="btn" @click="fileInput?.click()">{{ t('importButton') }}</button>
        <input
          :id="ids.file"
          ref="fileInput"
          class="visually-hidden"
          type="file"
          accept=".json,application/json"
          tabindex="-1"
          aria-hidden="true"
          data-import-file
          @change="onFile"
        />
      </div>
      <p v-if="importError" class="error" role="alert">{{ importError }}</p>

      <div v-if="summary" class="confirm" role="group" :aria-label="t('importConfirmLabel')">
        <p class="warning">{{ t('importReplaces') }}</p>
        <p>{{ summary.items }}</p>
        <p v-if="summary.found">{{ summary.found }}</p>
        <fieldset v-if="summary.missing.length" class="group">
          <legend>{{ tCount('importMissingOne', 'importMissingOther', summary.missing.length) }}</legend>
          <ul class="missing">
            <li v-for="s in summary.missing.slice(0, 5)" :key="s.bookmarkId">{{ s.title || s.url }}</li>
            <li v-if="summary.missing.length > 5" class="muted">{{ t('importAndMore', String(summary.missing.length - 5)) }}</li>
          </ul>
          <label class="check"><input v-model="missingChoice" type="radio" value="create" /> {{ t('importCreate') }}</label>
          <label class="check"><input v-model="missingChoice" type="radio" value="skip" /> {{ t('importSkip') }}</label>
        </fieldset>
        <p class="muted hint">{{ t('importBackupNote') }}</p>
        <div class="row">
          <button type="button" class="btn btn-danger" :disabled="busy" @click="confirmImport">{{ t('importConfirm') }}</button>
          <button type="button" class="btn" :disabled="busy" @click="pending = null">{{ t('cancel') }}</button>
        </div>
      </div>
    </section>

  </BaseDialog>
</template>

<style scoped>
.section {
  display: grid;
  gap: var(--space-2);
  padding-top: var(--space-3);
  border-top: 1px solid var(--border);
}
.heading {
  margin: 0;
  font-size: var(--font-size);
}
.hint {
  margin: 0;
  font-size: var(--font-size-small);
}
.row {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.confirm {
  display: grid;
  gap: var(--space-2);
  padding: var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-small);
  background: var(--surface-raised);
}
.confirm p {
  margin: 0;
}
.warning {
  font-weight: 600;
}
.missing {
  margin: 0 0 var(--space-1);
  padding-inline-start: var(--space-4);
}
.error {
  margin: 0;
}
</style>
