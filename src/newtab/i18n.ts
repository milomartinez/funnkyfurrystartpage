import { t, type MessageKey } from '@/browser';

/** browser.i18n has no plurals: pick between a "one" and an "other" message. */
export function tCount(one: MessageKey, other: MessageKey, count: number, subs: string[] = []): string {
  const rule = new Intl.PluralRules(document.documentElement.lang || undefined).select(count);
  return rule === 'one' ? t(one, subs) : t(other, [...subs, String(count)]);
}

export { t };
