import { t } from '@/browser';
import { cardTitle } from '@/core/shortcut-display';
import { widgetName } from '@/widgets/registry';
import { createDrag, type Drag, type MergeChoice } from './dragController';
import { useLayout } from './useLayout';
import { useUi } from './useUi';

export { readGeometry, type Drag } from './dragController';

let drag: Drag | undefined;

/** The start page's one drag, shared by the grid and its items. */
export function useDrag(): Drag {
  if (!drag) {
    const store = useLayout();
    const ui = useUi();
    const describe = (key: string) => {
      const [kind, ...rest] = key.split(':');
      const id = rest.join(':');
      if (kind === 'shortcut') {
        const b = store.bookmark(id);
        return b ? cardTitle(b.title, b.url) : id;
      }
      if (kind === 'widget') {
        const w = store.layout.value.widgets.find((x) => x.id === id);
        return w ? t(widgetName(w.type)) : id;
      }
      return store.layout.value.folders.find((f) => f.id === id)?.name ?? id;
    };
    drag = createDrag({
      layout: () => store.layout.value,
      columns: () => ui.columns.value,
      editMode: ui.editMode,
      leaveOverlay: () => (ui.openFolderId.value = null),
      enterEditMode: () => (ui.editMode.value = true),
      describe,
      text: (key, subs) => t(key, subs),
      chooseMerge: (draggedKey, targetKey) =>
        new Promise<MergeChoice>((resolve) => {
          ui.mergeChoice.value = { dragged: describe(draggedKey), target: describe(targetKey), resolve };
        }),
      commitResize: (folderId, span) => void store.applyResize(folderId, span, ui.columns.value),
      async commit(src, t) {
        const result = await store.applyDrop(src, t, ui.columns.value);
        // A merge made a Folder: open its settings with the name ready to edit (spec §2.1).
        if (result.ok && result.createdFolderId) {
          ui.openSettings({ kind: 'folder', folderId: result.createdFolderId, focusName: true });
        }
      },
    });
  }
  return drag;
}
