/**
 * Removing a Widget, from its × button, the Delete key or its settings: it goes at once,
 * and the Undo bar can put it back as it was (settings, size, and place if still free).
 */
import { nextTick } from 'vue';

import { widgetName } from '@/widgets/registry';
import { t } from '../i18n';
import { useLayout } from './useLayout';
import { useUi } from './useUi';

export async function removeWidgetWithUndo(widgetId: string): Promise<void> {
  const store = useLayout();
  const ui = useUi();
  const widget = store.layout.value.widgets.find((w) => w.id === widgetId);
  if (!widget) return;
  const name = t(widgetName(widget.type));
  const hadFocus = !!document.activeElement?.closest(`[data-widget-frame="${widgetId}"]`);
  await store.removeWidget(widgetId);
  ui.announce(t('widgetRemoved', name));
  ui.offerUndo({
    text: t('widgetRemoved', name),
    async undo() {
      await store.restoreWidget(widget, ui.columns.value);
      ui.announce(t('widgetRestored', name));
      await nextTick();
      document.querySelector<HTMLElement>(`[data-item-key="widget:${widgetId}"]`)?.focus();
    },
  });
  // Focus was on the Widget (keyboard): keep it somewhere useful, on Undo.
  if (hadFocus) {
    await nextTick();
    document.querySelector<HTMLElement>('[data-undo-button]')?.focus();
  }
}
