import { adapter, t } from '@/browser';
import { WIDGET_TYPES } from '@/widgets/catalog';
import { createLayoutStore, type LayoutStore } from './layoutStore';
import { useUi } from './useUi';

let store: LayoutStore | undefined;

/** The start page's layout store, shared by every component. */
export function useLayout(): LayoutStore {
  store ??= createLayoutStore(adapter, {
    startPageFolderTitle: t('startPageFolderName'),
    newFolderName: t('newFolderDefaultName'),
    defaultWidgets: WIDGET_TYPES,
    columns: () => useUi().columns.value,
  });
  return store;
}
