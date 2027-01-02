<script lang="ts">
  import { untrack } from 'svelte'
  import ArrowUp from '@lucide/svelte/icons/arrow-up'
  import Check from '@lucide/svelte/icons/check'
  import Globe2 from '@lucide/svelte/icons/globe'
  import Plus from '@lucide/svelte/icons/plus'
  import Trash2 from '@lucide/svelte/icons/trash-2'
  import Upload from '@lucide/svelte/icons/upload'
  import X from '@lucide/svelte/icons/x'
  import type { PageProps } from './$types'

  let { data, form }: PageProps = $props()
  let name = $state(untrack(() => data.project.name))
  let languages = $state(untrack(() => [...data.project.languages]))
  let review: HTMLDialogElement
  let add: HTMLDialogElement
  let code = $state('')
  let issue = $state('')
  const names = new Intl.DisplayNames(['en'], { type: 'language' })
  const languageName = (tag: string) => names.of(new Intl.Locale(tag).baseName) ?? tag
  const dirty = $derived(
    name !== data.project.name || languages.join() !== data.project.languages.join()
  )
  const pending = $derived(
    data.changes.length > 0 || JSON.stringify(data.live) !== JSON.stringify(data.project)
  )

  function addLanguage(event: SubmitEvent) {
    event.preventDefault()
    try {
      const [tag] = Intl.getCanonicalLocales(code.trim())
      if (languages.includes(tag)) {
        issue = 'This language is already in the project.'
        return
      }
      languages.push(tag)
      add.close()
    } catch {
      issue = 'Enter a language code such as de, en-US or fr.'
    }
  }
</script>

<svelte:head><title>General · Spatial Studio</title></svelte:head>

<header>
  <div class="row">
    <h1>General</h1>
    <div class="actions">
      <small class={['status', { live: !pending && !dirty }]}>
        {dirty ? 'Unsaved changes' : !data.live ? 'Not published' : pending ? 'Draft' : 'Published'}
      </small>
      <button class="primary" disabled={dirty || !pending} onclick={() => review.showModal()}>
        <Upload size={16} />Publish
      </button>
    </div>
  </div>
  <p>Manage your project settings and content languages.</p>
</header>

<form method="POST" action={'?/save&project=' + data.projectId}>
  <input type="hidden" name="revision" value={data.revision} />
  <section class="project">
    <h2>Project</h2>
    <label for="name">Project name</label>
    <input id="name" name="name" bind:value={name} required maxlength="100" />
  </section>

  <section>
    <div class="row">
      <h2>Content languages</h2>
      <button
        type="button"
        onclick={() => {
          code = ''
          issue = ''
          add.showModal()
        }}
      >
        <Plus size={16} />Add language
      </button>
    </div>
    <p>Choose the languages available for this project.</p>
    {#each languages as tag, i (tag)}
      <input type="hidden" name="language" value={tag} />
      <div class="language">
        <Globe2 size={18} />
        <strong>{languageName(tag)}</strong>
        <small>{tag}</small>
        {#if i === 0}
          <span class="default"><Check size={14} />Default</span>
        {:else}
          <div class="actions">
            <button
              type="button"
              class="icon"
              title="Make default"
              aria-label={`Make ${languageName(tag)} the default`}
              onclick={() => (languages = [tag, ...languages.filter((item) => item !== tag)])}
            >
              <ArrowUp size={17} />
            </button>
            <button
              type="button"
              class="icon"
              title="Remove"
              aria-label={`Remove ${languageName(tag)}`}
              onclick={() => (languages = languages.filter((item) => item !== tag))}
            >
              <Trash2 size={16} />
            </button>
          </div>
        {/if}
      </div>
    {/each}
  </section>

  <div class="row">
    <small role="status">
      {#if dirty}Save the draft before publishing.
      {:else if form?.message}{form.message}
      {:else if data.latest}Revision {data.latest.revision}
        {data.latest.kind} by {data.latest.name}{/if}
    </small>
    <button class="primary" disabled={!dirty}>Save draft</button>
  </div>
</form>

<dialog bind:this={add} aria-labelledby="add-title">
  <form onsubmit={addLanguage}>
    <div class="row">
      <h2 id="add-title">Add a language</h2>
      <button class="icon" type="button" aria-label="Close" onclick={() => add.close()}>
        <X size={18} />
      </button>
    </div>
    <label for="code">Language code</label>
    <input
      id="code"
      placeholder="de"
      bind:value={code}
      required
      maxlength="35"
      spellcheck="false"
    />
    <p role="status">{issue || 'Use a language tag such as de, en-US or fr.'}</p>
    <button class="primary">Add language</button>
  </form>
</dialog>

<dialog bind:this={review} aria-labelledby="review-title">
  <form method="POST" action={'?/publish&project=' + data.projectId}>
    <div class="row">
      <h2 id="review-title">Review publication</h2>
      <button class="icon" type="button" aria-label="Close" onclick={() => review.close()}>
        <X size={18} />
      </button>
    </div>
    <p>Publish the saved project and image changes for {data.project.name}.</p>
    <dl>
      <dt>Project name</dt>
      <dd>
        {#if data.live && data.live.name !== data.project.name}<del>{data.live.name}</del>{/if}
        {data.project.name}
      </dd>
      <dt>Content languages · default first</dt>
      <dd>
        {#if data.live && data.live.languages.join() !== data.project.languages.join()}<del>
            {data.live.languages.join(', ')}
          </del>{/if}
        {data.project.languages.join(', ')}
      </dd>
    </dl>
    {#if data.changes.length}
      <h2>Images · {data.changes.length}</h2>
      <ul>
        {#each data.changes as change}<li>{change.kind} · {change.name}</li>{/each}
      </ul>
    {/if}
    <input type="hidden" name="revision" value={data.revision} />
    <input type="hidden" name="releaseId" value={data.releaseId ?? ''} />
    <button class="primary">Publish changes</button>
  </form>
</dialog>

<style>
  .project {
    background: white url('/layers.svg') right center / auto 100% no-repeat;
  }
  .project input {
    width: min(60%, 440px);
  }
  .language,
  .default,
  .status {
    display: flex;
    align-items: center;
    gap: 10px;
  }
  .language {
    min-height: 60px;
    border-top: 1px solid var(--border);
  }
  .language:first-of-type {
    margin-top: 20px;
  }
  .language :global(svg) {
    color: #64788c;
    flex-shrink: 0;
  }
  .language strong {
    font-weight: 550;
    overflow-wrap: anywhere;
  }
  .language .actions,
  .default {
    margin-left: auto;
  }
  .default {
    background: #e6f8f5;
    color: #007673;
    font-size: 12px;
    font-weight: 550;
    padding: 5px 9px;
    gap: 5px;
    border-radius: 6px;
  }
  .default :global(svg) {
    color: currentColor;
  }
  section:not(.project) {
    padding-bottom: 10px;
  }
  section p {
    margin: 5px 0 20px;
  }
  .status::before {
    content: '';
    width: 7px;
    height: 7px;
    background: #91a1b3;
    border-radius: 50%;
  }
  .status.live::before {
    background: #009982;
  }
  dd {
    margin: 6px 0 20px;
    overflow-wrap: anywhere;
    font-weight: 550;
  }
  dt,
  del {
    color: var(--muted);
    font-size: 13px;
  }
  del {
    display: block;
  }
  @media (max-width: 700px) {
    .project {
      background-image: none;
    }
    .project input {
      width: 100%;
    }
    .status {
      display: none;
    }
    .language {
      flex-wrap: wrap;
      gap: 6px;
    }
  }
</style>
