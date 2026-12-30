<script lang="ts">
  let { data, form } = $props();
</script>

<main>
  <a href="/">← Beiträge</a>
  <h1>Freigabe prüfen</h1>
  <p>Generation {data.base} · geschützte Vorschau für zehn Minuten</p>
  {#each data.differences as change}
    <p>
      <strong>{change.locale.toUpperCase()}</strong> /{change.before ?? '–'} → /{change.after ?? '–'}
    </p>
    {#each change.incoming ?? [] as link}<small>{link.source} · {link.field}</small>{/each}
  {/each}
  {#each data.resources as asset}
    <article>
      <h2>{asset.name}</h2>
      <p>
        {asset.profile === 'document'
          ? 'Dokument und Timeline · Seiten ' + asset.pages.join(', ')
          : asset.profile}
        {asset.files.download ? ' · PDF-Download freigeben' : ''}
      </p>
      {#each Object.keys(asset.files) as role}
        <a href={'/private/' + asset.files[role].fileId} target="_blank" rel="noreferrer">
          {#if role.startsWith('page-') || role === 'poster'}<img
              width="130"
              src={'/private/' + asset.files[role].fileId}
              alt={role}
            />{:else}{role} ↗
          {/if}
        </a>
      {/each}
      {#if asset.url}<p>{asset.url} · Externe Quelle</p>{/if}
    </article>
  {/each}
  {#each data.posts as post}
    <details>
      <summary>{post.locale.toUpperCase()} · {post.title} · /{post.slug}</summary>
      <p>{post.description}</p>
      <img
        src={post.image.src.replace(/^https?:\/\/[^/]+\/media\//, '/private/')}
        alt={post.image.alt}
      />
      <pre>{JSON.stringify(post, null, 2)}</pre>
    </details>
  {/each}
  {#if form?.message}<p role="alert">{form.message}</p>{/if}
  <form method="POST"><button class="primary">Diesen Stand veröffentlichen</button></form>
</main>

<style>
  main {
    margin: 4rem auto;
    max-width: 60rem;
    padding: 2rem;
    height: 85vh;
    overflow: auto;
  }
  details,
  form {
    padding: 1rem 0;
  }
  summary {
    cursor: pointer;
  }
  img {
    max-width: 24rem;
  }
  pre {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
  }
</style>
