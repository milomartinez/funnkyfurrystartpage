/** UI state shared across components: Edit mode, the grid's column count, open dialogs. */
import { ref, shallowRef } from 'vue';

/**
 * From this window width (px) the Bookmark picker docks as a side panel in Edit mode.
 * Keep in step with the media queries in App.vue.
 */
export const DOCK_MIN_WIDTH = 760;

export type PickerTarget = { kind: 'page' } | { kind: 'folder'; folderId: string };
export type SettingsTarget =
  | { kind: 'shortcut'; bookmarkId: string }
  | { kind: 'folder'; folderId: string; focusName?: boolean }
  | { kind: 'widget'; widgetId: string };

const editMode = ref(false);
/** Columns currently shown; StartGrid keeps it up to date from the window width. */
const columns = ref(4);
const picker = shallowRef<PickerTarget | null>(null);
const openFolderId = ref<string | null>(null);
const settings = shallowRef<SettingsTarget | null>(null);

/** A keyboard drop of one Shortcut on another, waiting for "swap" or "make a Folder". */
export interface MergeChoiceRequest {
  dragged: string;
  target: string;
  resolve: (choice: 'swap' | 'folder' | null) => void;
}
const mergeChoice = shallowRef<MergeChoiceRequest | null>(null);
/** The "Add Widget" dialog (Edit mode). */
const addWidgetOpen = ref(false);
/** The ⚙ Settings dialog (theme; later background, export/import). */
const pageSettingsOpen = ref(false);
/** "<Thing> removed. Undo" at the bottom of the page, for a few seconds. */
export interface UndoOffer {
  text: string;
  /** Undo it; afterwards the bar goes away. */
  undo: () => unknown;
}
export const UNDO_MS = 8000;
const undoOffer = shallowRef<UndoOffer | null>(null);
let undoTimer: ReturnType<typeof setTimeout> | undefined;

/** Text for the page's aria-live status region (see `announce`). */
const status = ref('');

/** F2 or Shift+F10 opens a focused item's settings in Edit mode (Enter/Space move it). */
export function isSettingsKey(e: KeyboardEvent): boolean {
  return (e.key === 'F2' && !e.shiftKey) || (e.key === 'F10' && e.shiftKey);
}

export function useUi() {
  return {
    editMode,
    columns,
    picker,
    openFolderId,
    settings,
    mergeChoice,
    addWidgetOpen,
    pageSettingsOpen,
    undoOffer,
    status,
    /** Show the Undo bar for UNDO_MS (replacing any earlier offer). */
    offerUndo(offer: UndoOffer) {
      clearTimeout(undoTimer);
      undoOffer.value = offer;
      undoTimer = setTimeout(() => (undoOffer.value = null), UNDO_MS);
    },
    dismissUndo() {
      clearTimeout(undoTimer);
      undoOffer.value = null;
    },
    /** Tell screen readers something happened (the same text twice is still read twice). */
    announce(text: string) {
      status.value = text === status.value ? `${text}\u00a0` : text;
    },
    /** True if the window is wide enough for the docked Bookmark picker. */
    dockFits() {
      return window.matchMedia?.(`(min-width: ${DOCK_MIN_WIDTH}px)`).matches ?? true;
    },
    toggleEditMode() {
      editMode.value = !editMode.value;
    },
    openPicker(target: PickerTarget) {
      picker.value = target;
    },
    openSettings(target: SettingsTarget) {
      settings.value = target;
    },
    /** True while any dialog is open (Esc then belongs to the dialog, not to Edit mode). */
    dialogOpen() {
      return (
        picker.value !== null ||
        openFolderId.value !== null ||
        settings.value !== null ||
        mergeChoice.value !== null ||
        addWidgetOpen.value ||
        pageSettingsOpen.value
      );
    },
  };
}
