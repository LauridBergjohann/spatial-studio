<script lang="ts">
  import { type Fields, type Locale, trans } from './content.ts';
  import { move } from './editor.ts';
  import LinkDialog from './LinkDialog.svelte';
  let editing = $state<Fields>();
  let {
    doc,
    rows,
    lang,
    icons,
    selected = $bindable('')
  }: { selected?: string; doc: Fields; rows: Fields[]; lang: Locale; icons: string[] } = $props();
  let main = $derived(doc.area === 'main');
  const label = (e: Fields) => {
    const x = rows.find((y) => y.id === e.href?.targetId);
    return e.label[lang] || x?.short?.[lang] || x?.title?.[lang] || 'Beschriftung fehlt';
  };
  function add(list: Fields[]) {
    list.push({ id: crypto.randomUUID(), label: trans(), href: '' });
  }
  function attach(list: Fields[], i: number, parent: string) {
    const [x] = list.splice(i, 1);
    delete x.children;
    const root = doc.items.find((v: Fields) => v.id === parent);
    if (root) (root.children ??= []).push(x);
    else doc.items.push(x);
  }
</script>

{#snippet item(e: Fields, group: Fields[], i: number, parent = '')}
  <details
    id={'entry-' + e.id}
    open={!e.href}
    ontoggle={(event) => {
      if (event.currentTarget.open) selected = e.id;
      else if (selected === e.id) selected = '';
    }}
  >
    <summary>{label(e)} {e.hidden ? ' · ausgeblendet' : ''}</summary>
    <div class="controls">
      <button onclick={() => (editing = e)}>Ziel und Beschriftung · {label(e)}</button>
      <small>
        {typeof e.href === 'string' ? e.href : rows.find((x) => x.id === e.href?.targetId)?.path?.[lang]}
      </small>
      <label>
        Symbol<select value={e.icon ?? ''} onchange={(event) => (e.icon = event.currentTarget.value)}>
          <option value="">Ohne</option>{#each main ? icons : ['github', 'linkedin'] as icon}<option>
              {icon}
            </option>{/each}
        </select>
      </label>
      {#if main && !e.children?.length}<label>
          Einordnen unter<select
            value={parent}
            onchange={(event) => attach(group, i, event.currentTarget.value)}
          >
            <option value="">Hauptebene</option>{#each doc.items as v}{#if v.id !== e.id}<option
                  value={v.id}
                >
                  {label(v)}
                </option>{/if}{/each}
          </select>
        </label>{/if}
      <div class="row">
        <label class="inline">
          <input
            type="checkbox"
            checked={!!e.hidden}
            onchange={(event) => (e.hidden = event.currentTarget.checked)}
          />Ausblenden
        </label>
        {#if !main}<label class="inline">
            <input
              type="checkbox"
              checked={!!e.social}
              onchange={(event) => (e.social = event.currentTarget.checked)}
            />Social Link
          </label>{/if}
        <button disabled={!i} onclick={() => move(group, i, i - 1)}>↑ Nach oben</button>
        <button disabled={i === group.length - 1} onclick={() => move(group, i, i + 1)}>
          ↓ Nach unten
        </button>
        <button onclick={() => group.splice(i, 1)}>Entfernen</button>
        {#if main && !parent}<button onclick={() => add((e.children ??= []))}>+ Unterpunkt</button>{/if}
      </div>
    </div>
  </details>
{/snippet}
<article>
  {#each doc.items as e, i (e.id)}
    <div>
      {@render item(e, doc.items, i)}
      {#each e.children ?? [] as child, j (child.id)}<div class="child">
          {@render item(child, e.children, j, e.id)}
        </div>{/each}
    </div>
  {/each}
  <button onclick={() => add(doc.items)}>+ Menüeintrag</button>
</article>

{#if editing}<LinkDialog
    menu
    {lang}
    value={{ href: editing.href, text: editing.label[lang] }}
    apply={(v) => {
      editing!.href = v.href;
      editing!.label[lang] = v.text;
    }}
    close={() => (editing = undefined)}
  />{/if}

<style>
  .child {
    margin-left: 20px;
    padding-left: 14px;
    border-left: 2px solid var(--line);
  }
  .controls {
    display: grid;
    gap: 14px;
    padding: 16px;
    background: #f6fafb;
    border-radius: 10px;
  }
</style>
