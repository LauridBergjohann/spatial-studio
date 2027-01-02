<script lang="ts">
  import Check from '@lucide/svelte/icons/check'
  import Upload from '@lucide/svelte/icons/upload'
  import Undo from '@lucide/svelte/icons/undo-2'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
  let chosen = $state<string[]>([])
  let confirm = $state<HTMLDialogElement>()
  let intent = $state<'publish' | 'discard'>('publish')
  let busy = $state(false)
  const all = $derived(data.changes.length === chosen.length)
  const selected = $derived(data.changes.filter((c) => chosen.includes(c.key)))
  function ask(action: 'publish' | 'discard') {
    intent = action
    confirm?.showModal()
  }
</script>

<svelte:head><title>Publish · Spatial Studio</title></svelte:head>
<header>
  <h1>Publish</h1>
  <p>
    Compare saved changes in <strong>{data.name}</strong> with {data.releaseId
      ? 'production'
      : 'the first release'}.
  </p>
</header>
{#if form?.error}<p role="alert">{form.error}</p>{:else if form?.message}<p
    class="success"
    role="status"
  >
    <Check size={18} />{form.message}
  </p>{/if}
{#if !data.changes.length}
  <section class="empty">
    <Check size={30} />
    <h2>Up to date</h2>
    <p>The saved draft matches production.</p>
  </section>
{:else}
  {#if !data.releaseId}<p>
      Include project settings in the first release. Only media drafts can be discarded before then.
    </p>{/if}
  <form
    method="POST"
    onsubmit={(event) => {
      if (!confirm?.open || busy) {
        event.preventDefault()
        return
      }
      busy = true
    }}
  >
    <input type="hidden" name="intent" value={intent} />
    <input type="hidden" name="revision" value={data.revision} />
    <input type="hidden" name="releaseId" value={data.releaseId ?? ''} />
    <div class="row bar">
      <label>
        <input
          type="checkbox"
          checked={all}
          indeterminate={!all && chosen.length > 0}
          onchange={() => (chosen = all ? [] : data.changes.map((c) => c.key))}
        />Select all
      </label>
      <small>{chosen.length} of {data.changes.length} selected</small>
    </div>
    {#each data.changes as change (change.key)}
      <section>
        <div class="item">
          <input
            type="checkbox"
            name="change"
            value={change.key}
            aria-label={'Select ' + change.name}
            bind:group={chosen}
          />
          <details>
            <summary>
              <span class="title"><small>{change.group}</small><strong>{change.name}</strong></span>
              <span class={change.kind}>{change.kind}</span>
            </summary>
            <div class="diff">
              <div class="titles"><b>Production</b><b>Draft</b></div>
              {#each change.fields as field}
                <div class="field">
                  <small>{field.path}</small>
                  <div class="values">
                    <div>{field.before ?? '—'}</div>
                    <div>{field.after ?? '—'}</div>
                  </div>
                </div>
              {/each}
            </div>
          </details>
        </div>
      </section>
    {/each}
    <div class="actions">
      <button
        type="button"
        class="danger"
        disabled={!chosen.length || (!data.releaseId && chosen.includes('general'))}
        onclick={() => ask('discard')}
      >
        <Undo size={16} />Discard selected
      </button>
      <button
        type="button"
        class="primary"
        disabled={!chosen.length || (!data.releaseId && !chosen.includes('general'))}
        onclick={() => ask('publish')}
      >
        <Upload size={16} />Publish selected
      </button>
    </div>
    <dialog bind:this={confirm} aria-labelledby="confirm-title">
      <h2 id="confirm-title">
        {intent === 'discard' ? 'Discard draft changes?' : 'Publish changes?'}
      </h2>
      <p>
        {intent === 'discard'
          ? 'Restore these items from production. New drafts will be removed. This cannot be undone.'
          : 'These changes will go live together. Unselected changes remain in the draft.'}
      </p>
      <ul>
        {#each selected as c}<li>{c.group} · {c.name} ({c.kind})</li>{/each}
      </ul>
      <div class="row">
        <button type="button" disabled={busy} onclick={() => confirm?.close()}>Cancel</button>
        <button type="submit" disabled={busy} class={intent === 'discard' ? 'danger' : 'primary'}>
          {busy ? 'Working…' : intent === 'discard' ? 'Discard changes' : 'Publish changes'}
        </button>
      </div>
    </dialog>
  </form>
{/if}
{#if data.releaseId}<small class="release">Production release · {data.releaseId}</small>{/if}

<style>
  .success,
  .bar label,
  .actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
  }
  .success,
  .empty {
    color: var(--teal);
  }
  .success {
    background: #e2f6f3;
    padding: 12px 16px;
    border-radius: 8px;
  }
  .empty {
    text-align: center;
    padding: 56px 18px;
  }
  .empty h2 {
    margin-top: 12px;
  }
  section {
    margin-bottom: 10px;
    padding: 0;
  }
  .bar {
    padding: 0 18px;
    margin-bottom: 12px;
  }
  label {
    cursor: pointer;
    margin: 0;
  }
  input[type='checkbox'] {
    flex-shrink: 0;
    width: 16px;
    height: 16px;
    accent-color: var(--teal);
    margin: 0;
    cursor: pointer;
  }
  .item {
    display: flex;
    align-items: flex-start;
    gap: 14px;
    padding: 0 18px;
  }
  .item input {
    margin-top: 29px;
  }
  details {
    min-width: 0;
    flex: 1;
  }
  summary {
    display: flex;
    cursor: pointer;
    align-items: center;
    gap: 10px;
    min-height: 74px;
    padding: 10px 0;
  }
  summary:after {
    content: '›';
    font-size: 22px;
    color: var(--muted);
    transition: transform 0.15s;
  }
  details[open] summary:after {
    transform: rotate(90deg);
  }
  .title {
    display: grid;
    gap: 3px;
    flex: 1;
    overflow-wrap: anywhere;
  }
  .Added,
  .Changed,
  .Removed {
    border-radius: 6px;
    padding: 5px 8px;
    font-size: 12px;
    font-weight: 600;
  }
  .Added {
    background: #e2f6f3;
    color: #056862;
  }
  .Changed {
    background: #fff3dc;
    color: #955511;
  }
  .Removed {
    background: #fff0eb;
    color: #ac3036;
  }
  .diff {
    border-top: 1px solid var(--border);
    padding: 16px 0;
  }
  .titles,
  .values {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 10px;
  }
  .field {
    margin-top: 12px;
    overflow-wrap: anywhere;
  }
  .values div {
    margin-top: 4px;
    padding: 9px;
    background: #fff2ee;
    border-radius: 5px;
    white-space: pre-wrap;
    font-size: 13px;
  }
  .values div + div {
    background: #e9f8f6;
  }
  .actions {
    justify-content: flex-end;
    margin-top: 22px;
  }
  .danger {
    color: #ae302b;
  }
  .release {
    display: block;
    overflow-wrap: anywhere;
    margin-top: 22px;
  }
  ul {
    max-height: 40vh;
    overflow: auto;
    overflow-wrap: anywhere;
    padding-left: 22px;
  }
  @media (max-width: 520px) {
    .item {
      padding: 0 12px;
      gap: 10px;
    }
    .bar {
      padding: 0 12px;
    }
    .diff {
      margin-left: -26px;
    }
  }
</style>
