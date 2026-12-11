<script setup lang="ts">
/**
 * A Widget on the grid: a card around the Widget's own view. In Edit mode the view
 * can't be used (`inert`); the card itself is focusable, a click / F2 / Shift+F10 /
 * the context-menu key opens its settings, Enter or Space picks it up to move it, and
 * its corner handle or Shift+arrow keys resize it (StartGrid handles both), and its ×
 * button or the Delete key remove it (with Undo). The × sits next to the card, not in
 * it: no button inside a button.
 * The view stays mounted across Edit mode, so the Weather doesn't fetch again.
 * Every Widget shows its name centered at the top of the card, above its view.
 */
import { computed } from 'vue';

import type { WidgetConfig } from '@/shared/types';
import { widgetName, widgetView } from '@/widgets/registry';
import { isSettingsKey, useUi } from '../composables/useUi';
import { removeWidgetWithUndo } from '../composables/widgetActions';
import { t } from '../i18n';

const props = defineProps<{ widget: WidgetConfig }>();
const ui = useUi();

const view = computed(() => widgetView(props.widget.type)?.view);
const name = computed(() => t(widgetName(props.widget.type)));

function openSettings(e: Event) {
  if (!ui.editMode.value) return;
  e.preventDefault();
  ui.openSettings({ kind: 'widget', widgetId: props.widget.id });
}
</script>

<template>
  <div class="frame" :data-widget-frame="widget.id">
    <div
      class="widget"
      :class="{ editing: ui.editMode.value }"
      :role="ui.editMode.value ? 'button' : 'group'"
      :tabindex="ui.editMode.value ? 0 : undefined"
      :aria-label="ui.editMode.value ? t('widgetLabel', name) : name"
      :aria-description="ui.editMode.value ? t('kbWidgetHint') : undefined"
      :data-item-key="`widget:${widget.id}`"
      @click="openSettings"
      @keydown="isSettingsKey($event) && openSettings($event)"
      @contextmenu="openSettings"
    >
      <div class="title" aria-hidden="true">{{ name }}</div>
      <div class="view" :inert="ui.editMode.value">
        <component :is="view" v-if="view" :widget="widget" />
      </div>
      <span
        v-if="ui.editMode.value"
        class="resize"
        data-resize-handle
        :title="t('dragToResize')"
        aria-hidden="true"
        @click.stop
      />
    </div>
    <button
      v-if="ui.editMode.value"
      type="button"
      class="remove"
      :aria-label="t('removeWidgetLabel', name)"
      :title="t('removeWidgetLabel', name)"
      @pointerdown.stop
      @click.stop="removeWidgetWithUndo(widget.id)"
    >
      ×
    </button>
  </div>
</template>

<style scoped>
.frame {
  position: relative;
  height: 100%;
}
.remove {
  position: absolute;
  inset-block-start: -8px;
  inset-inline-end: -8px;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 24px;
  height: 24px;
  padding: 0;
  border: 1px solid var(--border);
  border-radius: 50%;
  background: var(--surface-raised);
  box-shadow: var(--shadow-card);
  color: var(--text);
  font: inherit;
  font-size: 16px;
  line-height: 1;
  cursor: pointer;
}
.remove:hover {
  background: var(--danger);
  border-color: var(--danger);
  color: var(--accent-text);
}
.widget {
  position: relative;
  display: grid;
  grid-template-rows: auto minmax(0, 1fr);
  height: 100%;
  box-sizing: border-box;
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-card);
  color: var(--text);
  overflow: hidden;
}
.title {
  overflow: hidden;
  padding: var(--space-1) var(--space-3) 0;
  color: var(--text-muted);
  font-size: var(--font-size-small);
  font-weight: 600;
  line-height: 1.4;
  text-align: center;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.view {
  min-height: 0;
  height: 100%;
}
.widget.editing {
  border-style: dashed;
  cursor: pointer;
  animation: wiggle 0.5s ease-in-out infinite alternate;
}
.resize {
  position: absolute;
  right: 0;
  bottom: 0;
  width: 18px;
  height: 18px;
  border-bottom-right-radius: inherit;
  background: linear-gradient(135deg, transparent 50%, var(--text-muted) 50% 58%, transparent 58% 70%, var(--text-muted) 70% 78%, transparent 78%);
  cursor: nwse-resize;
  touch-action: none;
}
@keyframes wiggle {
  from {
    transform: rotate(-0.3deg);
  }
  to {
    transform: rotate(0.3deg);
  }
}
</style>
