<script lang="ts">
  import ArrowUp from '@lucide/svelte/icons/arrow-up';
  import ArrowDown from '@lucide/svelte/icons/arrow-down';
  import Trash2 from '@lucide/svelte/icons/trash-2';
  import Plus from '@lucide/svelte/icons/plus';
  import Inline from './Inline.svelte';
  import Field from './Field.svelte';
  import { trans, type Fields, type Locale } from './content.ts';
  import { move } from './editor.ts';
  let {
    obj,
    lang,
    own,
    remember = () => {}
  }: { obj: Fields; lang: Locale; own: string; remember?: () => void } = $props();
</script>

{#if Array.isArray(obj.blocks)}
  {#each obj.blocks as block, i}
    <div class="block">
      {#if block.type === 'paragraph'}
        {#key block}{#key lang}<Inline {block} {own} label={'Absatz ' + (i + 1)} {lang} />{/key}{/key}
        <div class="between">
          <label class="inline">
            <input
              type="checkbox"
              checked={block.variant === 'lead'}
              onchange={(e) => (block.variant = e.currentTarget.checked ? 'lead' : 'default')}
            />Hervorheben
          </label>
          <div>
            <button
              class="icon"
              aria-label="Absatz nach oben"
              disabled={!i}
              onclick={() => {
                remember();
                move(obj.blocks, i, i - 1);
              }}
            >
              <ArrowUp size={16} />
            </button>
            <button
              class="icon"
              aria-label="Absatz nach unten"
              disabled={i === obj.blocks.length - 1}
              onclick={() => {
                remember();
                move(obj.blocks, i, i + 1);
              }}
            >
              <ArrowDown size={16} />
            </button>
            <button
              class="icon"
              aria-label="Absatz entfernen"
              onclick={() => {
                if (confirm('Absatz in beiden Sprachen entfernen?')) {
                  remember();
                  obj.blocks.splice(i, 1);
                }
              }}
            >
              <Trash2 size={16} />
            </button>
          </div>
        </div>
      {:else}<small>Block {i + 1} im JSON-Editor bearbeiten.</small>{/if}
    </div>
  {/each}
  <button
    onclick={() => {
      remember();
      obj.blocks.push({ type: 'paragraph', text: trans() });
    }}
  >
    <Plus size={16} />Absatz hinzufügen
  </button>
{:else}
  <Field {obj} field="body" label="Text" {lang} rows={7} />
{/if}

<style>
  .block {
    display: grid;
    gap: 5px;
  }
  .block label {
    flex-direction: row;
    font-weight: 500;
    gap: 4px;
    align-items: center;
  }
</style>
