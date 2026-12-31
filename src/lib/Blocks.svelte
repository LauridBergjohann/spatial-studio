<script lang="ts">
  import Rich from './Rich.svelte';
  import { groups, changeRows } from './flows.ts';
  import Blocks from './Blocks.svelte';
  import Inline from './Inline.svelte';
  import Field from './Field.svelte';
  import Entries from './Entries.svelte';
  import Actions from './Actions.svelte';
  import Options from './Options.svelte';
  import LinkDialog from './LinkDialog.svelte';
  import { request } from './structure.ts';
  import { href } from './routes.ts';
  import { trans, localize, type Fields, type Locale } from './content.ts';
  import { move, translated } from './editor.ts';
  let {
    obj,
    lang,
    own,
    remember = () => {},
    single = false
  }: { obj: Fields; lang: Locale; own: string; remember?: () => void; single?: boolean } = $props();
  let body = $derived(obj.blocks),
    localized = $derived(!Array.isArray(body) && body?.[lang] !== undefined),
    rows: Fields[] = $derived(localized ? body[lang] : body);
  let dialog = $state(false),
    problem = $state('');
  const text = () => (single || localized ? '' : trans());
  function add(type: string) {
    remember();
    const v = { type, _key: crypto.randomUUID() };
    if (type === 'paragraph' || type === 'list') {
      changeRows(obj, lang, single, rows.length, 0, [
        type === 'list' ? { ...v, items: [''] } : { ...v, text: '' }
      ]);
      return;
    }
    rows.push(
      type === 'paragraph'
        ? { ...v, text: text() }
        : type === 'address'
          ? { ...v, name: text(), lines: [text()] }
          : type === 'panel'
            ? { ...v, blocks: [{ type: 'paragraph', text: text() }] }
            : {
                ...v,
                items:
                  type === 'itemList' ? [{ id: 'item-' + crypto.randomUUID(), title: text() }] : [text()]
              }
    );
  }
  function arrange(i: number, to: number) {
    remember();
    const next = localize(rows, lang);
    if (to < 0) next.splice(i, 1);
    else move(next, i, to);
    changeRows(obj, lang, single, 0, rows.length, next);
  }
  function replace(asText: boolean) {
    if (!confirm('Inhalt in beiden Sprachen ersetzen? Rückgängig bleibt möglich.')) return;
    remember();
    if (asText) {
      delete obj.blocks;
      obj.body = text();
      obj.format = 'markdown';
    } else {
      delete obj.body;
      delete obj.format;
      obj.blocks = [{ type: 'paragraph', text: text() }];
    }
  }
  async function link(data: Fields) {
    const language = lang,
      target = obj;
    try {
      let url = data.href;
      if (typeof url !== 'string') {
        const x = (await request('')).rows.find((x: Fields) => x.id === url.targetId);
        if (!x?.path) throw Error('Zuerst die Zieladresse festlegen.');
        url = href(language, x.path[language], url.query, url.anchor);
      }
      const prev = localize(target.body, language) ?? '';
      const next =
        prev + (prev ? ' ' : '') + '[' + data.text.replaceAll(']', '\\]') + '](<' + url + '>)';
      if (single) target.body = next;
      else translated(target, 'body', language, next);
    } catch (e) {
      problem = (e as Error).message;
    }
  }
</script>

{#snippet order(i: number)}
  <button aria-label="Absatz nach oben" disabled={!i} onclick={() => arrange(i, i - 1)}>↑</button>
  <button
    aria-label="Absatz nach unten"
    disabled={i === rows.length - 1}
    onclick={() => arrange(i, i + 1)}
  >
    ↓
  </button>
  <button
    aria-label="Absatz entfernen"
    onclick={() => {
      if (confirm('Block in ' + lang.toUpperCase() + ' entfernen?')) arrange(i, -1);
    }}
  >
    Entfernen
  </button>
{/snippet}
{#if Array.isArray(rows)}
  {#each groups(rows) as group}
    {const i = $derived(group.start)}
    {const block = $derived(group.block)}
    <div class="block">
      {#if group.flow}
        <Rich
          {own}
          {lang}
          {remember}
          label={'Absatz ' + (i + 1)}
          rows={localize(rows.slice(i, i + group.size), lang)}
          change={(v) => changeRows(obj, lang, single, i, group.size, v)}
        />
      {:else}
        {#key block}{#key lang}
            {#if block.type === 'panel'}
              <Field obj={block} field="title" label="Paneltitel" {lang} optional />
              <Options obj={block} fields={{ tone: 'tone' }} />
              <Blocks obj={block} {lang} {own} {remember} single={single || localized} />
              <Actions obj={block} {own} {lang} {remember} />
            {:else if block.type === 'itemList'}
              <Entries
                obj={block}
                field="items"
                kind="part"
                label="Eintrag"
                {lang}
                {remember}
                create={() => ({ id: 'item-' + crypto.randomUUID(), title: text() })}
              >
                {#snippet children(row)}
                  <Field obj={row} field="title" label="Bezeichnung" {lang} />
                  <Field obj={row} field="description" label="Beschreibung" {lang} optional />
                  <Options obj={row} fields={{ quantity: 'number' }} />
                {/snippet}
              </Entries>
            {:else if block.type === 'list' || block.type === 'address'}
              {const k = $derived(block.type === 'list' ? 'items' : 'lines')}
              {const split = $derived(!Array.isArray(block[k]))}
              {const list = $derived(split ? block[k]?.[lang] : block[k])}
              {#if k === 'items'}<Options obj={block} fields={{ ordered: 'bool' }} />{:else}<Field
                  obj={block}
                  field="name"
                  label="Name"
                  {lang}
                />{/if}
              {#each list ?? [] as line, j}
                <Inline
                  {remember}
                  block={list}
                  field={String(j)}
                  {own}
                  {lang}
                  label={'Zeile ' + (j + 1)}
                  single={split || single || localized}
                />
                <div class="row">
                  <button
                    disabled={!j}
                    onclick={() => {
                      remember();
                      move(list, j, j - 1);
                    }}
                  >
                    Zeile ↑
                  </button><button
                    disabled={j === list.length - 1}
                    onclick={() => {
                      remember();
                      move(list, j, j + 1);
                    }}
                  >
                    Zeile ↓
                  </button><button
                    onclick={() => {
                      remember();
                      list.splice(j, 1);
                    }}
                  >
                    Zeile entfernen
                  </button>
                </div>
              {/each}
              <button
                onclick={() => {
                  remember();
                  list.push(split ? '' : text());
                }}
              >
                + Zeile
              </button>
            {:else}<p>Unbekannter Block · {block.type}</p>
              <textarea readonly value={JSON.stringify(block, null, 2)}></textarea>{/if}
          {/key}{/key}
      {/if}
      {#if group.size > 1}<details>
          <summary>Absätze und Listen anordnen</summary>{#each rows.slice(i, i + group.size) as b, j}
            <div class="row">
              <small>{b.type === 'list' ? 'Liste' : 'Absatz'} {i + j + 1}</small>{@render order(i + j)}
            </div>{/each}
        </details>
      {:else}<div class="row">{@render order(i)}</div>{/if}
    </div>
  {/each}
  <div class="row">
    <button onclick={() => add('paragraph')}>Absatz hinzufügen</button>
    <button onclick={() => add('address')}>+ Adresse</button><button onclick={() => add('list')}>
      + Liste
    </button><button onclick={() => add('itemList')}>+ Eintragsliste</button><button
      onclick={() => add('panel')}
    >
      + Panel
    </button>
  </div>
  {#if obj.type !== 'panel'}<button class="link" onclick={() => replace(true)}>
      Durch Text oder Markdown ersetzen
    </button>{/if}
{:else}
  <Field {obj} field="body" label="Text" {lang} rows={7} />
  <label>
    Format<select
      value={obj.format ?? 'markdown'}
      onchange={(e) => (obj.format = e.currentTarget.value)}
    >
      <option value="markdown">Markdown</option><option value="text">Text</option>
    </select>
  </label>
  {#if obj.format !== 'text'}<button onclick={() => (dialog = true)}>Link ergänzen</button>{/if}
  {#if problem}<p role="alert">{problem}</p>{/if}
  <button class="link" onclick={() => replace(false)}>Durch Absätze ersetzen</button>
{/if}
{#if dialog}<LinkDialog {own} {lang} apply={link} close={() => (dialog = false)} />{/if}

<style>
  .block {
    display: grid;
    min-width: 0;
    gap: 7px;
    border-left: 2px solid #d5e5ea;
    padding-left: 9px;
  }
  .row {
    display: flex;
    flex-wrap: wrap;
    gap: 5px;
  }
  .row button {
    font-size: 12px;
    padding: 5px 8px;
  }
</style>
