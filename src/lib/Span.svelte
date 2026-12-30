<script lang="ts">
  import type { Fields } from './content.ts';
  let { obj, field, remember }: { obj: Fields; field: string; remember: () => void } = $props();
  let value = $derived(obj[field]);
  function set(k: string, v: string) {
    remember();
    if (!k) {
      if (!v) delete obj[field];
      else obj[field] = Number(v);
      return;
    }
    const next = typeof value === 'number' ? { xs: value, s: value, m: value, l: value } : { ...value };
    if (!v) delete next[k];
    else next[k] = Number(v);
    obj[field] = next;
  }
</script>

<details>
  <summary>Spaltenbreite · DE + EN</summary>
  <label>
    Alle Größen<input
      type="number"
      min="1"
      value={typeof value === 'number' ? value : undefined}
      onchange={(e) => set('', e.currentTarget.value)}
    />
  </label>
  <div>
    {#each ['xs', 's', 'm', 'l'] as key}<label>
        {key.toUpperCase()}<input
          type="number"
          min="1"
          placeholder="Geerbt"
          value={typeof value === 'number' ? value : value?.[key]}
          onchange={(e) => set(key, e.currentTarget.value)}
        />
      </label>{/each}
  </div>
</details>

<style>
  div {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 7px;
  }
  input {
    width: 100%;
  }
</style>
