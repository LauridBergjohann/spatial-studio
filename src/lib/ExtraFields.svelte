<script lang="ts">
  import { type Locale, type Fields, trans } from './content.ts';
  let { doc, fields, lang }: { doc: Fields; fields: Fields[]; lang: Locale } = $props();
  function set(field: Fields, value: string | number | boolean | undefined) {
    if (field.kind === 'translated') {
      const a = doc.attributes?.[field.id] ?? trans();
      doc.attributes = { ...doc.attributes, [field.id]: { ...a, [lang]: value } };
    } else if (value === undefined || value === '') {
      if (doc.attributes) delete doc.attributes[field.id];
    } else doc.attributes = { ...doc.attributes, [field.id]: value };
  }
</script>

{#each fields.filter((f) => !f.hidden) as f (f.id)}
  {const v = $derived(doc.attributes?.[f.id])}
  <label>
    {f.name}{f.kind === 'translated' ? ' · ' + lang.toUpperCase() : ''}
    {#if f.kind === 'choice'}<select value={v ?? ''} onchange={(e) => set(f, e.currentTarget.value)}>
        <option value="">Keine Angabe</option>
        {#each f.choices as opt}<option value={opt}>{opt}</option>{/each}
      </select>
    {:else if f.kind === 'toggle'}<select
        value={v === undefined ? '' : String(v)}
        onchange={(e) =>
          set(f, e.currentTarget.value === '' ? undefined : e.currentTarget.value === 'true')}
      >
        <option value="">Keine Angabe</option><option value="true">Ja</option><option value="false">
          Nein
        </option>
      </select>
    {:else if f.kind === 'number'}<input
        type="number"
        step="any"
        value={v ?? ''}
        oninput={(e) => set(f, e.currentTarget.value === '' ? undefined : e.currentTarget.valueAsNumber)}
      />
    {:else}<input
        maxlength="5000"
        value={(f.kind === 'translated' ? v?.[lang] : v) ?? ''}
        oninput={(e) => set(f, e.currentTarget.value)}
      />{/if}
  </label>
{/each}

<style>
  label {
    display: grid;
    min-width: 0;
    gap: 6px;
    overflow-wrap: anywhere;
  }
  input,
  select {
    width: 100%;
    min-width: 0;
  }
</style>
