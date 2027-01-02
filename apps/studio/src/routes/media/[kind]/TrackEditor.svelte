<script lang="ts">
  import { tick, untrack } from 'svelte'
  import { enhance } from '$app/forms'
  import { page } from '$app/state'
  import { beforeNavigate } from '$app/navigation'
  import { resolveImage } from '@spatial-studio/core/images'
  import { trackFields } from '@spatial-studio/core/tracks'
  import { youtubeId } from '@spatial-studio/core/videos'
  import { filePath } from '@spatial-studio/content-api/images'
  import ArrowLeft from '@lucide/svelte/icons/arrow-left'
  import Trash from '@lucide/svelte/icons/trash-2'
  import Plus from '@lucide/svelte/icons/plus'
  import Upload from '@lucide/svelte/icons/upload'
  import Play from '@lucide/svelte/icons/play'
  import type { PageData } from './$types'
  let { data, message }: { data: PageData; message?: string } = $props()
  const {
    item: media,
    kind: mediaType,
    revision,
    language,
    languages,
    projectId,
    images
  } = untrack(() => data)
  const audio = mediaType === 'audio'
  const primary = language === languages[0]
  const local = primary ? media?.default : media?.localizations[language]
  const asset = local?.asset
  const home = '/media?project=' + projectId
  let name = $state(media?.name ?? '')
  let inherit = $state(!primary && !asset)
  let overrides = $state(trackFields.filter((key) => local?.[key] !== undefined))
  let source = $state(asset?.source ?? 'file')
  let youtube = $state(asset?.source === 'youtube' ? asset.youtubeId : '')
  let poster = $state(asset && 'poster' in asset ? (asset.poster?.id ?? '') : '')
  let files = $state<FileList>()
  let preview = $state('')
  let selectedFile = $state('')
  let removed = $state<string[]>([])
  let chapters = $state(
    asset?.chapters.map((c, index) => ({ index, start: c.start, label: c.label })) ?? []
  )
  let player = $state<HTMLMediaElement>()
  let playbackError = $state('')
  async function playVariant(id: string) {
    selectedFile = id
    await tick()
    const current = player
    if (!current) return
    const url = current.src
    try {
      await current.play()
    } catch (e) {
      if (current.src === url && !(e instanceof DOMException && e.name === 'AbortError'))
        playbackError = url
    }
  }
  let confirmDelete = $state<HTMLDialogElement>()
  let busy = $state(false)
  let dirty = $state(false)
  const active = $derived(inherit ? media?.default.asset : asset)
  const kind = $derived(inherit ? active?.source : source)
  const posterImage = $derived(
    images.find(
      (i) =>
        i.id === (inherit ? (active && 'poster' in active ? active.poster?.id : undefined) : poster)
    )
  )
  const posterUrl = $derived(
    posterImage
      ? filePath(resolveImage(posterImage, language, languages[0]).asset.variants[0].id, projectId)
      : undefined
  )
  const variants = $derived(active?.source === 'file' ? active.variants : [])
  const file = $derived(
    variants.find((v) => v.id === selectedFile && !removed.includes(v.id)) ??
      variants.find((v) => inherit || !removed.includes(v.id))
  )
  const src = $derived(
    !inherit && preview ? preview : file ? filePath(file.id, projectId) : undefined
  )
  const id = $derived(
    inherit && active?.source === 'youtube' ? active.youtubeId : youtubeId(youtube.trim())
  )
  $effect(() => {
    const first = files?.[0]
    const object = first ? URL.createObjectURL(first) : ''
    preview = object
    if (first && !untrack(() => name)) name = first.name.replace(/\.[^.]+$/, '').slice(0, 100)
    return () => {
      if (object) URL.revokeObjectURL(object)
    }
  })
  beforeNavigate(({ cancel }) => {
    if (dirty && !busy && !confirm('Discard unsaved ' + mediaType + ' changes?')) cancel()
  })
  function add() {
    const end = chapters.at(-1)?.start ?? -1
    const at = player ? Number(player.currentTime.toFixed(2)) : 0
    chapters.push({ index: -1, label: '', start: chapters.length ? (at > end ? at : end + 1) : 0 })
    dirty = true
  }
</script>

<header>
  <a class="back" href={home + '&type=' + mediaType}>
    <ArrowLeft size={16} />{audio ? 'Audio' : 'Videos'}
  </a>
  <div class="row">
    <h1>{media ? 'Edit ' : 'Add '}{mediaType}</h1>
    {#if media}<a
        class="button"
        href={'/developer?project=' +
          projectId +
          '&request=media&id=' +
          media.id +
          '&lang=' +
          language +
          (audio ? '' : '&expand=poster')}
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
  <input type="hidden" name="mediaId" value={media?.id ?? 'new'} />
  <input type="hidden" name="lang" value={language} />
  <input type="hidden" name="revision" value={revision} />
  <section>
    <div class="row">
      <h2>{audio ? 'Audio' : 'Video'} details</h2>
      <small>All languages</small>
    </div>
    <div class="pair">
      <label>Name<input name="name" required maxlength="100" bind:value={name} /></label>
      <label>
        Tags<input
          name="tags"
          maxlength="1000"
          value={media?.tags.join(', ') ?? ''}
          placeholder={audio ? 'Interview, podcast' : 'Tour, product'}
        />
      </label>
    </div>
    <details open={!!media?.license || !!media?.credit}>
      <summary>Credit and license</summary>
      <label>Credit<input name="credit" maxlength="200" value={media?.credit ?? ''} /></label>
      <div class="pair">
        <label>
          License<input name="license" maxlength="200" value={media?.license?.name ?? ''} />
        </label>
        <label>
          License URL<input
            name="licenseUrl"
            maxlength="2048"
            type="url"
            value={media?.license?.url ?? ''}
          />
        </label>
      </div>
    </details>
  </section>
  <section>
    <div class="row">
      <h2>Source and text</h2>
      {#if media}<div class="langs">
          {#each languages as lang, i}
            <a
              aria-current={lang === language ? 'page' : undefined}
              href={'/media/' +
                mediaType +
                '?project=' +
                projectId +
                '&id=' +
                media.id +
                '&lang=' +
                lang}
            >
              {lang}{i === 0 ? ' · Default' : ''}
            </a>
          {/each}
        </div>{:else}<small>{language} · Default</small>{/if}
    </div>
    {#if !primary}<label class="inline">
        <input name="inheritAsset" type="checkbox" bind:checked={inherit} />{audio
          ? 'Use the default recording and chapter times'
          : 'Use the default source, poster and chapter times'}
      </label>
    {:else if !media && languages.length > 1}<p>
        Save the default version to add translations or a separate cut for each language.
      </p>{/if}
    <div class="pair body">
      <div>
        {#if !inherit && !audio}
          <div class="switch">
            {#each ['file', 'youtube'] as option}
              <label>
                <input type="radio" name="source" value={option} bind:group={source} />{option ===
                'file'
                  ? 'File'
                  : 'YouTube'}
              </label>
            {/each}
          </div>
        {/if}
        {#if kind === 'file'}
          {#if src && audio}
            <audio
              controls
              preload="metadata"
              aria-label="Audio preview"
              {src}
              bind:this={player}
              onerror={(e) => (playbackError = e.currentTarget.src)}
              onplaying={() => (playbackError = '')}
            ></audio>
            {#if playbackError === src}<small role="alert">
                This recording could not be played. Try another format.
              </small>{/if}
          {:else if src}
            <!-- svelte-ignore a11y_media_has_caption (Private preview of user-supplied media.) -->
            <video
              controls
              playsinline
              preload="metadata"
              bind:this={player}
              {src}
              poster={posterUrl}
            ></video>
          {/if}
          {#if !inherit}
            <label class="upload">
              <Upload size={19} />{files?.length
                ? files.length + ' selected · Change files'
                : audio
                  ? 'Choose audio files'
                  : 'Choose video files'}
              <input
                type="file"
                name="files"
                multiple
                accept={audio
                  ? 'audio/mpeg,audio/mp4,audio/wav,audio/ogg,audio/flac,.mp3,.m4a,.flac,.wav,.ogg,.opus'
                  : 'video/mp4,video/webm'}
                bind:files
              />
            </label>
            <small>
              {audio
                ? 'MP3, M4A, WAV, Ogg or FLAC · 128 MB per save. Use the same recording for all formats.'
                : 'MP4 or WebM · 128 MB per save. Use the same cut for each resolution.'}
            </small>
            {#each Array.from(files ?? []) as f}<div class="file">
                {f.name} · {(f.size / 1048576).toFixed(2)} MB
              </div>{/each}
          {/if}
          {#each variants as item}
            <div class={{ file: true, recording: audio }}>
              <button
                type="button"
                aria-current={file?.id === item.id && (inherit || !preview) ? 'true' : undefined}
                disabled={!inherit && (!!preview || removed.includes(item.id))}
                onclick={() => playVariant(item.id)}
              >
                <Play size={14} />{#if 'channels' in item}{item.mimeType === 'audio/mpeg'
                    ? 'MP3'
                    : item.mimeType === 'audio/mp4'
                      ? 'M4A'
                      : item.mimeType.slice(6).toUpperCase()} · {Math.round(item.bitrate / 1000)} kbps{:else}{item.width}
                  × {item.height} · {item.mimeType.slice(6).toUpperCase()}{/if}
              </button>
              {#if 'channels' in item}<small>
                  {item.sampleRate / 1000} kHz · {item.channels === 1
                    ? 'Mono'
                    : item.channels === 2
                      ? 'Stereo'
                      : item.channels + ' channels'}
                </small>{/if}
              <small>{item.duration.toFixed(2)} s · {(item.size / 1048576).toFixed(2)} MB</small>
              {#if !inherit}<label class="inline">
                  <input
                    type="checkbox"
                    name="removeVariant"
                    value={item.id}
                    bind:group={removed}
                  />Remove
                </label>{/if}
            </div>
          {/each}
        {:else}
          {#if !inherit}
            <label>
              YouTube URL or ID<input
                name="youtube"
                bind:value={youtube}
                required
                maxlength="2048"
                placeholder="https://youtu.be/…"
              />
            </label>
          {/if}
          {#if id}<a
              class="back"
              href={'https://www.youtube.com/watch?v=' + id}
              target="_blank"
              rel="noreferrer"
            >
              Open on YouTube ↗
            </a>{:else if youtube}<small>Enter a valid YouTube link or video ID.</small>{/if}
        {/if}
        {#if !inherit && !audio}
          <label>
            Poster image<select name="poster" bind:value={poster}>
              <option value="">No poster</option>
              {#each images as image}<option value={image.id}>{image.name}</option>{/each}
            </select>
          </label>
        {/if}
        {#if posterUrl && (!src || kind === 'youtube')}<img
            class="poster"
            src={posterUrl}
            alt="Selected poster"
          />{/if}
      </div>
      <div>
        {#each trackFields as field}
          <div class="row heading">
            <label for={field}>{field === 'title' ? 'Title' : 'Description'}</label>
            {#if !primary}<label class="inline">
                <input
                  type="checkbox"
                  aria-label={'Translate ' + field}
                  value={field}
                  bind:group={overrides}
                />Translate
              </label>{/if}
          </div>
          {#if field === 'title'}
            <input
              name={field}
              id={field}
              disabled={!primary && !overrides.includes(field)}
              value={(!primary && !overrides.includes(field)
                ? media?.default[field]
                : local?.[field]) ?? ''}
              maxlength="500"
            />
          {:else}
            <textarea
              name={field}
              id={field}
              disabled={!primary && !overrides.includes(field)}
              value={(!primary && !overrides.includes(field)
                ? media?.default[field]
                : local?.[field]) ?? ''}
              maxlength="4000"
              rows="5"></textarea>
          {/if}
        {/each}
      </div>
    </div>
  </section>
  <section>
    <div class="row">
      <h2>Chapters</h2>
      {#if !inherit}<button type="button" onclick={add}><Plus size={16} />Add chapter</button>{/if}
    </div>
    {#if inherit}
      <p>Translate the default chapter titles. Leave a field blank to use the original.</p>
      {#each media?.default.asset.chapters ?? [] as c}
        <label>
          {c.start} s · {c.label}<input
            name="translation"
            placeholder={c.label}
            maxlength="160"
            value={c.translations?.[language] ?? ''}
          />
        </label>
      {:else}<small>No chapters on the default {mediaType}.</small>{/each}
    {:else}
      <p>
        Start at 0 seconds. Add the next chapter at the current playback position or enter its start
        time.
      </p>
      {#each chapters as chapter, i}
        <div class="chapter">
          <input type="hidden" name="originalChapter" value={chapter.index} />
          <label>
            Start (s)<input
              name="start"
              type="number"
              step="any"
              min="0"
              required
              readonly={i === 0}
              bind:value={chapter.start}
            />
          </label>
          <label>
            Title<input name="chapter" maxlength="160" required bind:value={chapter.label} />
          </label>
          {#if player && src && kind === 'file'}<button
              type="button"
              aria-label={'Jump to chapter ' + (i + 1)}
              onclick={() => {
                if (player) player.currentTime = chapter.start
              }}
            >
              <Play size={16} />
            </button>{/if}
          <button
            type="button"
            aria-label={'Remove chapter ' + (i + 1)}
            onclick={() => {
              chapters.splice(i, 1)
              if (chapters.length) chapters[0].start = 0
              dirty = true
            }}
          >
            <Trash size={16} />
          </button>
        </div>
      {/each}
    {/if}
  </section>
  <div class="row end">
    {#if media}<button
        class="danger"
        type="button"
        disabled={busy}
        onclick={() => confirmDelete?.showModal()}
      >
        <Trash size={16} />Remove {mediaType}
      </button>{/if}
    {#if message}<span role="alert">{message}</span>{:else}<small role="status">
        {busy
          ? 'Saving…'
          : dirty
            ? 'Unsaved changes'
            : page.url.searchParams.has('saved')
              ? 'Draft saved.'
              : ''}
      </small>{/if}
    <button class="primary" disabled={busy}>Save draft</button>
  </div>
</form>
{#if media}
  <dialog bind:this={confirmDelete} aria-label={'Remove ' + mediaType}>
    <form method="POST" action={'?/remove&project=' + projectId} onsubmit={() => (dirty = false)}>
      <input type="hidden" name="mediaId" value={media.id} /><input
        type="hidden"
        name="revision"
        value={revision}
      />
      <h2>Remove {mediaType}?</h2>
      <p>
        Remove “{media.name}” and its translations from the draft? The published version stays
        available until you publish the removal.
      </p>
      <div class="row">
        <button type="button" onclick={() => confirmDelete?.close()}>Cancel</button><button
          class="danger"
        >
          Remove {mediaType}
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
  .switch,
  .upload,
  .chapter {
    display: flex;
    align-items: center;
    gap: 8px;
  }
  .back {
    color: var(--teal);
    font-weight: 550;
    margin: 12px 0 16px;
    width: fit-content;
  }
  .pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 18px;
  }
  .body {
    margin-top: 24px;
    gap: 30px;
  }
  .row,
  .langs,
  .file {
    flex-wrap: wrap;
  }
  .heading {
    margin: 18px 0 8px;
  }
  .heading:first-child {
    margin-top: 0;
  }
  .heading label,
  .file label,
  .chapter label {
    margin: 0;
  }
  label input:not([type='checkbox'], [type='radio']),
  select {
    margin-top: 8px;
    font-weight: 400;
    font-size: 14px;
  }
  .inline input,
  .switch input {
    width: auto;
    accent-color: var(--teal);
  }
  .langs a,
  .switch label {
    font-size: 13px;
    font-weight: 550;
    padding: 8px 12px;
    border-radius: 6px;
    color: var(--muted);
    cursor: pointer;
  }
  .switch label {
    display: flex;
    align-items: center;
    gap: 6px;
    margin: 0 0 12px;
  }
  .langs a[aria-current],
  .switch label:has(:checked) {
    background: #e2f6f3;
    color: #056862;
  }
  textarea,
  select {
    resize: vertical;
    font: inherit;
    width: 100%;
    border: 1px solid #cdd9e3;
    border-radius: 7px;
    color: inherit;
    padding: 10px 13px;
    background: white;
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
  audio {
    display: block;
    width: 100%;
    margin-bottom: 16px;
  }
  video,
  .poster {
    width: 100%;
    max-height: 240px;
    object-fit: contain;
    background: #edf3f6;
    border-radius: 8px;
  }
  .upload {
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
  .upload:focus-within {
    outline: 2px solid var(--teal);
  }
  .upload input[type='file'] {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    opacity: 0;
    cursor: pointer;
    margin: 0;
  }
  .file {
    padding: 10px 0;
    justify-content: space-between;
    font-size: 12px;
    border-bottom: 1px solid var(--border);
    overflow-wrap: anywhere;
  }
  .recording {
    display: grid;
    grid-template-columns: auto auto;
    align-items: center;
  }
  .recording > :nth-child(even) {
    justify-self: end;
  }
  .file button[aria-current] {
    color: #056862;
    background: #e2f6f3;
    border-color: #81bbb7;
  }
  @media (max-width: 365px) {
    .recording {
      display: flex;
    }
  }
  .chapter {
    align-items: flex-end;
    margin-top: 14px;
  }
  .chapter label:first-of-type {
    flex: 0 0 110px;
  }
  .chapter label:last-of-type {
    flex: 1;
    min-width: 0;
  }
  .danger {
    color: #ac3036;
  }
  .end button.primary {
    margin-left: auto;
  }
  @media (max-width: 1020px) {
    .body {
      grid-template-columns: 1fr;
    }
  }
  @media (max-width: 520px) {
    .pair {
      grid-template-columns: 1fr;
      gap: 0;
    }
    .body {
      gap: 20px;
    }
    .chapter label:first-of-type {
      flex-basis: 84px;
    }
    .chapter input {
      padding-inline: 7px;
    }
    .chapter button {
      padding: 10px 6px;
    }
  }
</style>
