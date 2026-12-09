<script setup lang="ts">
/**
 * A Shortcut: icon, name, domain (spec §2.1 "Shortcuts", Question 13). A real link,
 * so Ctrl/middle-click and Shift-click behave like any link. In Edit mode a click,
 * F2, Shift+F10 or the context-menu key opens its settings instead (Enter and Space
 * pick it up for moving: see useDrag).
 */
import { computed } from 'vue';

import { cardTitle, displayDomain } from '@/core/shortcut-display';
import { useLayout } from '../composables/useLayout';
import { isSettingsKey, useUi } from '../composables/useUi';
import { t } from '../i18n';
import ShortcutIcon from './ShortcutIcon.vue';

const props = defineProps<{ bookmarkId: string }>();

const store = useLayout();
const ui = useUi();

const entry = computed(() => store.bookmark(props.bookmarkId));
const shortcut = computed(() => store.layout.value.shortcuts.find((s) => s.bookmarkId === props.bookmarkId));
const title = computed(() => (entry.value ? cardTitle(entry.value.title, entry.value.url) : ''));
const domain = computed(() => (entry.value ? displayDomain(entry.value.url) : ''));

function openSettings(e: Event) {
  if (!ui.editMode.value) return;
  e.preventDefault();
  ui.openSettings({ kind: 'shortcut', bookmarkId: props.bookmarkId });
}

function onKeydown(e: KeyboardEvent) {
  if (isSettingsKey(e)) openSettings(e);
}
</script>

<template>
  <a
    v-if="entry"
    class="card"
    :class="{ editing: ui.editMode.value }"
    :href="entry.url"
    :title="entry.url"
    :aria-label="t('shortcutLabel', [title, domain])"
    :aria-description="ui.editMode.value ? t('kbItemHint') : undefined"
    :data-item-key="`shortcut:${bookmarkId}`"
    :style="shortcut?.color ? { background: `var(--pal-${shortcut.color})` } : undefined"
    :draggable="ui.editMode.value ? 'false' : undefined"
    @click="openSettings"
    @keydown="onKeydown"
    @contextmenu="openSettings"
  >
    <ShortcutIcon :title="entry.title" :url="entry.url" :custom-icon="shortcut?.customIcon" />
    <span class="text">
      <span class="name">{{ title }}</span>
      <span class="domain">{{ domain }}</span>
    </span>
  </a>
</template>

<style scoped>
.card {
  display: flex;
  align-items: center;
  gap: var(--space-3);
  min-width: 0;
  height: 100%;
  box-sizing: border-box;
  padding: 0 var(--space-3);
  border: 1px solid var(--border);
  border-radius: var(--radius-card);
  background: var(--surface);
  box-shadow: var(--shadow-card);
  color: var(--text);
  text-decoration: none;
  transition: transform 120ms ease, background-color 120ms ease;
}
.card:hover {
  background-color: var(--surface-hover);
}
.card:active {
  transform: scale(0.98);
}
.text {
  display: grid;
  min-width: 0;
}
.name,
.domain {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}
.name {
  font-weight: 600;
}
.domain {
  color: var(--text-muted);
  font-size: var(--font-size-small);
}
.card.editing {
  border-style: dashed;
  cursor: pointer;
  animation: wiggle 0.5s ease-in-out infinite alternate;
}
@keyframes wiggle {
  from {
    transform: rotate(-0.6deg);
  }
  to {
    transform: rotate(0.6deg);
  }
}
</style>
