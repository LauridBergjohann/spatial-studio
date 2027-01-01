import { replaceState } from '$app/navigation';
import { untrack } from 'svelte';
// Keep the current selection bookmarkable without navigating away from unsaved edits.
export function reflect(params: Record<string, string | undefined>) {
  const url = new URL(location.href);
  url.search = '';
  for (const [key, value] of Object.entries(params)) if (value) url.searchParams.set(key, value);
  if (url.href !== location.href) untrack(() => replaceState(url, {}));
}
