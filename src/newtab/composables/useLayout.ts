import { adapter, t } from '@/browser';
import { FIRST_RUN_WIDGETS } from '@/widgets/catalog';
import { createLayoutStore, type LayoutStore } from './layoutStore';
import { useUi } from './useUi';

let store: LayoutStore | undefined;

/** The start page's layout store, shared by every component. */
export function useLayout(): LayoutStore {
  store ??= createLayoutStore(adapter, {
    startPageFolderTitle: t('startPageFolderName'),
    newFolderName: t('newFolderDefaultName'),
    defaultWidgets: FIRST_RUN_WIDGETS,
    columns: () => useUi().columns.value,
  });
  return store;
}
