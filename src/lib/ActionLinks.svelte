<script lang="ts">
  import { type Fields, type Locale, localize } from './content.ts';
  import LinkDialog from './LinkDialog.svelte';
  let { section, own, lang }: { section: Fields; own: string; lang: Locale } = $props();
  let editing = $state<Fields>();
  function entries(o: any, path = ''): Fields[] {
    if (!o || typeof o !== 'object') return [];
    if ('de' in o || 'en' in o) return entries(o[lang], path);
    if ('href' in o && o.type !== 'link') return [{ path, o }];
    return Object.entries(o).flatMap(([k, v]) => entries(v, path + '/' + k));
  }
  function put(v: Fields) {
    const o = editing!.o,
      key = 'text' in o ? 'text' : 'label';
    for (const [field, next] of Object.entries({
      href: v.href,
      [key]: v.text,
      labelMode: v.labelMode
    })) {
      const prior = o[field];
      o[field] = { de: localize(prior, 'de'), en: localize(prior, 'en'), [lang]: next };
    }
  }
</script>

{#each entries(section) as entry}<button class="link" onclick={() => (editing = entry)}>
    Link ändern · {localize(entry.o.label ?? entry.o.text, lang) ?? entry.path}
  </button>{/each}
{#if editing}<LinkDialog
    {own}
    {lang}
    value={{ ...localize(editing.o, lang), text: localize(editing.o.label ?? editing.o.text, lang) }}
    apply={put}
    close={() => (editing = undefined)}
  />{/if}
