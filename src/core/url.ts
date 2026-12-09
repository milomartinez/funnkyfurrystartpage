/** URLs typed into the "New page" form. */

/**
 * A web page URL from what the user typed, or undefined if it isn't one.
 * Adds https:// when the scheme is missing ("github.com" → "https://github.com/").
 * Only http and https: New page is for websites.
 */
export function normalizePageUrl(input: string): string | undefined {
  const text = input.trim();
  if (!text || /\s/.test(text)) return undefined;
  const hasScheme = /^[a-z][a-z0-9+.-]*:/i.test(text) && !/^[^/:]+:\d+(\/|$)/.test(text); // "host:8080" isn't a scheme
  const candidate = hasScheme ? text : `https://${text}`;
  let url: URL;
  try {
    url = new URL(candidate);
  } catch {
    return undefined;
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') return undefined;
  // Without a scheme, require something that looks like a host: a dot, or localhost.
  if (!hasScheme && !url.hostname.includes('.') && url.hostname !== 'localhost') return undefined;
  return url.href;
}
