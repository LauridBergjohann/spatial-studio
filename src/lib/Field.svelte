<script lang="ts">
  import { type Fields, type Locale, localize } from './content.ts';
  import { translated } from './editor.ts';
  let {
    obj,
    field,
    label,
    lang,
    rows = 0,
    optional = false
  }: {
    obj: Fields;
    field: string;
    label: string;
    lang: Locale;
    rows?: number;
    optional?: boolean;
  } = $props();
  function update(value: string) {
    translated(obj, field, lang, value);
    if (optional && !obj[field].de && !obj[field].en) delete obj[field];
  }
</script>

<label data-field={field}>
  {label}
  {#if rows}
    <textarea
      {rows}
      value={localize(obj[field], lang) ?? ''}
      oninput={(e) => update(e.currentTarget.value)}></textarea>
  {:else}
    <input value={localize(obj[field], lang) ?? ''} oninput={(e) => update(e.currentTarget.value)} />
  {/if}
</label>
