<script lang="ts">
  import { type Detail, api } from './library.ts';
  import type { deletion } from './server/removal.ts';
  let {
    detail,
    disabled,
    done
  }: { detail: Detail; disabled: boolean; done: (pending: boolean) => Promise<void> } = $props();
  let dialog: HTMLDialogElement,
    data = $state<Awaited<ReturnType<typeof deletion>>>(),
    error = $state(''),
    busy = $state(false);
  async function preview() {
    busy = true;
    error = '';
    data = undefined;
    dialog.showModal();
    try {
      data = await api('?deletion=' + detail.id);
      if (data?.version !== detail.version) error = 'Version geändert. Bitte neu laden.';
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
  async function remove() {
    if (!data || disabled || busy || error || data.problems.length) return;
    busy = true;
    try {
      const r = await api<{ pending: boolean }>('', {
        action: 'delete',
        id: data.id,
        version: data.version,
        signature: data.signature
      });
      dialog.close();
      await done(r.pending);
    } catch (e) {
      error = (e as Error).message;
    } finally {
      busy = false;
    }
  }
</script>

<button class="danger" disabled={disabled || busy} onclick={preview}>Löschen</button>
<dialog bind:this={dialog} aria-label="Löschprüfung">
  <h2>{data?.problems.length ? 'Löschen gesperrt' : 'Löschprüfung'}</h2>
  {#if data}
    <p>
      {detail.name} · {data.entries.length} Dateien · {data.problems.length
        ? 0
        : Math.ceil(data.total / 1024)} KB freigebbar
    </p>
    {#each data.entries as x}<div>
        {#if x.allowed}<img src={'/thumb/' + x.file} alt="" />{/if}<span>
          {x.name} · Stand {x.version}<br />{x.derived ? 'Ableitung' : 'Original'} · {Math.ceil(
            x.size / 1024
          )} KB
        </span>
      </div>{/each}
    {#each data.problems as p}<p>
        {#if p.link}<a href={p.link}>{p.why}</a>{:else}{p.why}{/if}
      </p>{:else}<p>Alle Versionen und ihre exklusiven Ableitungen werden dauerhaft entfernt.</p>{/each}
  {:else if !error}<p>Verwendungen und Dateiversionen werden geprüft …</p>{/if}
  {#if error}<p role="alert">{error}</p>{/if}
  <footer>
    <button onclick={() => dialog.close()}>Abbrechen</button>
    {#if data && !data.problems.length && !error}<button
        class="danger"
        disabled={busy || disabled}
        onclick={remove}
      >
        Endgültig löschen
      </button>{/if}
  </footer>
</dialog>

<style>
  dialog {
    width: min(92vw, 560px);
    max-height: 82dvh;
    border: 0;
    border-radius: 16px;
    padding: 24px;
    color: #213646;
    overflow: auto;
    overflow-wrap: anywhere;
  }
  dialog::backdrop {
    background: #10283988;
  }
  div,
  footer {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 10px 0;
    border-top: 1px solid #d5e5ea;
  }
  img {
    width: 82px;
    height: 60px;
    object-fit: contain;
  }
  footer {
    justify-content: flex-end;
    position: sticky;
    bottom: 0;
    background: white;
    flex-wrap: wrap;
  }
  .danger {
    color: #a12729;
  }
</style>
