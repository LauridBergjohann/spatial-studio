<script lang="ts">
  import { type Fields, type Locale, localize } from './content.ts';
  import { translated } from './document.ts';
  import Rich from './Rich.svelte';
  import { paragraph } from './flows.ts';
  let {
    block,
    lang,
    own,
    label,
    field = 'text',
    single = false,
    remember
  }: {
    field?: string;
    single?: boolean;
    block: Fields;
    lang: Locale;
    own: string;
    label: string;
    remember?: () => void;
  } = $props();
</script>

{#key block}<Rich
    {label}
    {own}
    {lang}
    {remember}
    inline
    rows={[paragraph(localize(block[field], lang) ?? '')]}
    change={(v) => {
      if (single) block[field] = v[0].text;
      else translated(block, field, lang, v[0].text);
    }}
  />{/key}
