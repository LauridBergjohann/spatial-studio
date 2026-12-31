<script lang="ts">
  import { type Fields, type Locale, localize } from './content.ts';
  import { readIntro, writeIntro, prose } from './flows.ts';
  import Rich from './Rich.svelte';
  import Blocks from './Blocks.svelte';
  let {
    obj,
    lang,
    own,
    description = false,
    remember
  }: { obj: Fields; lang: Locale; own: string; description?: boolean; remember: () => void } = $props();
  let data = $derived(obj[description ? 'description' : 'introductionContent']),
    source = $derived(data?.[lang] ?? data),
    rows = $derived(readIntro(obj, lang, description)),
    shadow = $derived(
      !description && localize(obj.introductionContent, lang) && localize(obj.introduction, lang)
    );
</script>

{#if shadow}
  <details>
    <summary>Die strukturierte Einführung ist sichtbar. Früheren Klartext prüfen</summary>
    <p>{shadow}</p>
    <button
      onclick={() => {
        remember();
        const other = lang === 'de' ? 'en' : 'de';
        obj.introduction = { [other]: localize(obj.introduction, other) };
      }}
    >
      Früheren Text in {lang.toUpperCase()} verwerfen
    </button>
  </details>
{/if}
{#if source?.body !== undefined || !rows.every(prose)}
  <Blocks obj={source} {own} {lang} {remember} single={!!data?.[lang]} />
{:else}
  {#key obj}<Rich
      {own}
      {lang}
      {remember}
      label={description ? 'Beschreibung' : 'Einführung'}
      {rows}
      change={(v) => writeIntro(obj, lang, description, v)}
    />{/key}
{/if}
