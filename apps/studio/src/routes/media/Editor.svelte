<script lang="ts">
  import { untrack } from 'svelte'
  import { enhance } from '$app/forms'
  import { beforeNavigate } from '$app/navigation'
  import { filePath } from '@spatial-studio/content-api/images'
  import { textFields } from '@spatial-studio/core/images'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Trash from '@lucide/svelte/icons/trash-2'
  import Upload from '@lucide/svelte/icons/upload'
  import type { PageData } from './$types'
  let {
    data,
    home,
    message,
    saved
  }: { data: PageData; home: string; message?: string; saved: boolean } = $props()
  const { image, language, project, projectId, revision } = untrack(() => data)
  const primary = language === project.languages[0]
  const localized = primary ? image?.default : image?.localizations[language]
  const asset = localized?.asset
  let inherit = $state(!primary && !asset)
  let overrides = $state(textFields.filter((key) => localized?.[key] !== undefined))
  let x = $state(Math.round((asset?.focalPoint.x ?? 0.5) * 100))
  let y = $state(Math.round((asset?.focalPoint.y ?? 0.5) * 100))
  let files = $state<FileList>()
  let preview = $state('')
  let removed = $state<string[]>([])
  let name = $state(image?.name ?? '')
  let busy = $state(false)
  let dirty = $state(false)
  let confirmDelete = $state<HTMLDialogElement>()
  const active = $derived(inherit ? image?.default.asset : asset)
  const first = $derived(active?.variants.find((v) => inherit || !removed.includes(v.id)))
  const src = $derived(!inherit && preview ? preview : first ? filePath(first.id, projectId) : '')
  const labels = { title: 'Title', alt: 'Alt text', description: 'Description', caption: 'Caption' }
  const size = (n: number) =>
    n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.ceil(n / 1024) + ' KB'
  $effect(() => {
    const file = files?.[0]
    const url = file ? URL.createObjectURL(file) : ''
    preview = url
    if (file && !untrack(() => name)) name = file.name.replace(/\.[^.]+$/, '').slice(0, 100)
    return () => {
      if (url) URL.revokeObjectURL(url)
    }
  })
  beforeNavigate(({ cancel }) => {
    if (dirty && !busy && !confirm('Discard unsaved image changes?')) cancel()
  })
  function focus(event: MouseEvent & { currentTarget: HTMLButtonElement }) {
    if (!event.detail) return
    const box = event.currentTarget.getBoundingClientRect()
    x = Math.round((100 * (event.clientX - box.left)) / box.width)
    y = Math.round((100 * (event.clientY - box.top)) / box.height)
    dirty = true
  }
</script>

<header>
  <a class="back" href={home}><ArrowLeft size={16} />All images</a>
  <div class="row">
    <h1>{image ? 'Edit image' : 'Add image'}</h1>
    {#if image}<a
        class="button"
        href={'/developer?project=' +
          projectId +
          '&request=media&image=' +
          image.id +
          '&lang=' +
          language}
      >
        View API
      </a>{/if}
  </div>
</header>
<form
  method="POST"
  action={'?/save&project=' + projectId}
  enctype="multipart/form-data"
  oninput={() => (dirty = true)}
  {@attach (node: HTMLFormElement) => {
    const action = enhance(node, () => {
      busy = true
      return async ({ result, update }) => {
        if (result.type === 'redirect') dirty = false
        try {
          await update({ reset: false })
        } finally {
          busy = false
        }
      }
    })
    return () => action.destroy()
  }}
>
  <input type="hidden" name="imageId" value={image?.id ?? 'new'} />
  <input type="hidden" name="lang" value={language} />
  <input type="hidden" name="revision" value={revision} />
  <section>
    <div class="row">
      <h2>Image details</h2>
      <small>All languages</small>
    </div>
    <div class="pair">
      <label>Name<input name="name" required maxlength="100" bind:value={name} /></label>
      <label>
        Tags<input
          name="tags"
          maxlength="1000"
          placeholder="Product, hero"
          value={image?.tags.join(', ') ?? ''}
        />
      </label>
    </div>
    <details open={!!image?.credit || !!image?.license}>
      <summary>Credit and license</summary>
      <label>Credit<input name="credit" maxlength="200" value={image?.credit ?? ''} /></label>
      <div class="pair">
        <label>
          License<input name="license" maxlength="200" value={image?.license?.name ?? ''} />
        </label>
        <label>
          License URL<input
            name="licenseUrl"
            type="url"
            maxlength="2048"
            value={image?.license?.url ?? ''}
          />
        </label>
      </div>
    </details>
  </section>
  <section>
    <div class="row">
      <h2>Image and text</h2>
      {#if image}
        <div class="langs">
          {#each project.languages as lang, i}
            <a
              aria-current={language === lang ? 'page' : undefined}
              href={home + '&image=' + image.id + '&lang=' + lang}
            >
              {lang}{i === 0 ? ' · Default' : ''}
            </a>
          {/each}
        </div>
      {:else}<small>{language} · Default</small>{/if}
    </div>
    {#if !image && project.languages.length > 1}<p>
        Save the default image first, then add translations or a different image for each language.
      </p>{/if}
    {#if !primary}<label class="inline">
        <input name="inheritAsset" type="checkbox" bind:checked={inherit} />Use the default image
        and focal point
      </label>{/if}
    <div class="columns">
      <div>
        {#if src}
          <div class="stage">
            <button
              class="photo"
              type="button"
              onclick={focus}
              disabled={inherit}
              aria-label="Set focal point on image"
            >
              <img {src} alt="Preview" />
              <span
                style:left={(inherit ? (active?.focalPoint.x ?? 0.5) * 100 : x) + '%'}
                style:top={(inherit ? (active?.focalPoint.y ?? 0.5) * 100 : y) + '%'}
              ></span>
            </button>
          </div>
        {/if}
        {#if !inherit}
          <label class="pick">
            <Upload size={20} />
            {files?.length ? files.length + ' selected · Change files' : 'Choose image files'}
            <input
              type="file"
              name="files"
              multiple
              accept="image/jpeg,image/png,image/webp,image/avif"
              bind:files
            />
          </label>
          <small>
            JPEG, PNG, WebP or AVIF · 20 MB per file, 30 MB per save. Files are published with
            embedded metadata.
          </small>
        {/if}
        {#each active?.variants ?? [] as file}
          <div class={['file', { strike: !inherit && removed.includes(file.id) }]}>
            <a href={filePath(file.id, projectId)} target="_blank" rel="noreferrer">
              {file.width} × {file.height} · {file.mimeType.slice(6).toUpperCase()} · {size(
                file.size
              )}
            </a>
            {#if !inherit}
              <label class="inline">
                <input
                  type="checkbox"
                  name="removeVariant"
                  value={file.id}
                  bind:group={removed}
                />Remove
              </label>
            {/if}
          </div>
        {/each}
        {#if !inherit}
          {#each Array.from(files ?? []) as f}
            <div class="file new">{f.name} · {size(f.size)}</div>
          {/each}
          {#if src}
            <div class="pair">
              <label>
                Focus X (%)<input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  name="x"
                  required
                  bind:value={x}
                />
              </label>
              <label>
                Focus Y (%)<input
                  type="number"
                  min="0"
                  max="100"
                  step="any"
                  name="y"
                  required
                  bind:value={y}
                />
              </label>
            </div>
            <small>Click the image to set the focal point.</small>
          {/if}
        {/if}
      </div>
      <div>
        {#each textFields as key}
          <div class="row heading">
            <label for={key}>{labels[key]}</label>
            {#if !primary}<label class="inline">
                <input
                  type="checkbox"
                  aria-label={'Translate ' + labels[key]}
                  value={key}
                  bind:group={overrides}
                />Translate
              </label>{/if}
          </div>
          {#if key === 'description'}
            <textarea
              id={key}
              name={key}
              disabled={!primary && !overrides.includes(key)}
              maxlength="4000"
              rows="4"
              value={(!primary && !overrides.includes(key)
                ? image?.default[key]
                : localized?.[key]) ?? ''}></textarea>
          {:else}
            <input
              id={key}
              name={key}
              disabled={!primary && !overrides.includes(key)}
              maxlength="500"
              value={(!primary && !overrides.includes(key)
                ? image?.default[key]
                : localized?.[key]) ?? ''}
            />
          {/if}
        {/each}
        {#if !primary}<p>
            Unchecked fields use the default text. A translated field can be left empty.
          </p>{/if}
      </div>
    </div>
  </section>
  <div class="row end">
    {#if image}<button
        class="danger"
        type="button"
        onclick={() => confirmDelete?.showModal()}
        disabled={busy}
      >
        <Trash size={16} />Remove image
      </button>{/if}
    {#if message}<span role="alert">{message}</span>{:else}<small role="status">
        {busy ? 'Saving…' : dirty ? 'Unsaved changes' : saved ? 'Draft saved.' : ''}
      </small>{/if}
    <button class="primary" disabled={busy}>Save draft</button>
  </div>
</form>
{#if image}
  <dialog bind:this={confirmDelete} aria-label="Remove image">
    <form method="POST" action={'?/remove&project=' + projectId} onsubmit={() => (dirty = false)}>
      <input type="hidden" name="revision" value={revision} /><input
        type="hidden"
        name="imageId"
        value={image.id}
      />
      <h2>Remove image?</h2>
      <p>
        This removes “{image.name}” and all its translations from the draft. Published files remain
        available until you publish the changes.
      </p>
      <div class="row">
        <button type="button" onclick={() => confirmDelete?.close()}>Cancel</button><button
          class="danger"
        >
          Remove image
        </button>
      </div>
    </form>
  </dialog>
{/if}

<style>
  .back,
  .inline,
  .file,
  .langs,
  .pick {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .back {
    color: var(--teal);
    font-weight: 550;
    margin-bottom: 16px;
    width: fit-content;
  }
  .pair,
  .columns {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
  }
  .columns {
    margin-top: 24px;
    gap: 32px;
  }
  .heading {
    margin: 18px 0 8px;
  }
  .heading:first-child {
    margin-top: 0;
  }
  .heading label,
  .file label {
    margin: 0;
  }
  label input:not([type='checkbox']) {
    margin-top: 8px;
    font-weight: 400;
    font-size: 14px;
  }
  .inline input {
    width: auto;
    accent-color: var(--teal);
  }
  .langs {
    flex-wrap: wrap;
    gap: 4px;
  }
  .langs a {
    font-size: 13px;
    font-weight: 550;
    padding: 8px 12px;
    border-radius: 6px;
    color: var(--muted);
  }
  .langs a[aria-current] {
    background: #e2f6f3;
    color: #056862;
  }
  textarea {
    resize: vertical;
    font: inherit;
    width: 100%;
    border: 1px solid #cdd9e3;
    border-radius: 7px;
    color: inherit;
    padding: 10px 13px;
  }
  input:disabled,
  textarea:disabled {
    background: #f4f7f9;
    color: var(--muted);
  }
  summary {
    cursor: pointer;
    color: var(--teal);
    font-size: 13px;
    font-weight: 550;
    margin-top: 12px;
  }
  .stage {
    display: grid;
    place-items: center;
    min-height: 156px;
    background: #edf3f6;
    border-radius: 8px;
    overflow: hidden;
    margin-bottom: 14px;
  }
  .photo {
    padding: 0;
    position: relative;
    max-width: 100%;
    border: none;
    cursor: crosshair;
    opacity: 1;
    border-radius: 0;
  }
  .photo img {
    display: block;
    max-width: 100%;
    max-height: 300px;
  }
  .photo span {
    position: absolute;
    width: 18px;
    height: 18px;
    border: 3px solid white;
    box-shadow: 0 1px 5px #12263b80;
    background: var(--teal);
    border-radius: 100%;
    transform: translate(-50%, -50%);
    pointer-events: none;
  }
  .pick {
    position: relative;
    flex-direction: column;
    justify-content: center;
    height: 104px;
    border: 1px dashed #7bb7b5;
    color: var(--teal);
    border-radius: 8px;
    background: #f4fbfa;
    margin: 0 0 8px;
    overflow: hidden;
  }
  .pick:focus-within {
    outline: 2px solid var(--teal);
  }
  .pick input[type='file'] {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    margin: 0;
  }
  .file {
    padding: 12px 0;
    justify-content: space-between;
    font-size: 12px;
    border-bottom: 1px solid var(--border);
    flex-wrap: wrap;
    overflow-wrap: anywhere;
  }
  .file a:hover,
  .strike a {
    text-decoration: underline;
  }
  .strike a {
    text-decoration: line-through;
  }
  .new {
    color: var(--teal);
  }
  .danger {
    color: #ac3036;
  }
  .end {
    flex-wrap: wrap;
  }
  .end button.primary {
    margin-left: auto;
  }
  @media (max-width: 1020px) {
    .columns {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 520px) {
    .pair {
      grid-template-columns: 1fr;
      gap: 0;
    }
  }
</style>
