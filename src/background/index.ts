/**
 * Background script (an event page in Firefox MV3): Firefox starts it when a tab's icon
 * changes and stops it when idle. Its only job is the tab icon cache (ADR 0004).
 */
import { adapter } from '@/browser';
import { handleTabIcon } from './tabIcons';

// Registered at the top level, so Firefox knows to wake this script for it.
adapter.tabs.onIconChange((tabUrl, iconUrl) => {
  handleTabIcon(adapter, tabUrl, iconUrl, Date.now()).catch((e: unknown) => console.warn('Tab icon not saved', e));
});
