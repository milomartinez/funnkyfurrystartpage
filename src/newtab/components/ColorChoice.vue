<script setup lang="ts">
/** Preset palette swatches plus "No color" (spec §2.1, Question 12). */
import { useId } from 'vue';

import { PALETTE, paletteName } from '@/shared/palette';
import { t } from '../i18n';

const model = defineModel<string | undefined>();
const labelId = useId();
</script>

<template>
  <div class="field">
    <span :id="labelId">{{ t('color') }}</span>
    <div class="swatches" role="radiogroup" :aria-labelledby="labelId">
      <button
        type="button"
        role="radio"
        class="swatch none"
        :aria-checked="model === undefined"
        :aria-label="t('colorNone')"
        :title="t('colorNone')"
        @click="model = undefined"
      />
      <button
        v-for="id in PALETTE"
        :key="id"
        type="button"
        role="radio"
        class="swatch"
        :aria-checked="model === id"
        :aria-label="t(paletteName(id))"
        :title="t(paletteName(id))"
        :style="{ background: `var(--pal-${id}-strong)` }"
        @click="model = id"
      />
    </div>
  </div>
</template>

<style scoped>
.swatches {
  display: flex;
  flex-wrap: wrap;
  gap: var(--space-2);
}
.swatch {
  width: 28px;
  height: 28px;
  padding: 0;
  border: 2px solid transparent;
  border-radius: 50%;
  cursor: pointer;
  box-shadow: inset 0 0 0 1px rgb(0 0 0 / 0.15);
}
.swatch[aria-checked='true'] {
  border-color: var(--text);
  outline: 2px solid var(--surface-raised);
  outline-offset: -4px;
}
.swatch.none {
  background:
    linear-gradient(to top right, transparent calc(50% - 1px), var(--danger) calc(50% - 1px), var(--danger) calc(50% + 1px), transparent calc(50% + 1px)),
    var(--surface);
}
</style>
