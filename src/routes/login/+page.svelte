<script lang="ts">
  import type { PageProps } from './$types';
  let { data, form }: PageProps = $props();
</script>

<svelte:head><title>Anmelden · Spatial Studio</title></svelte:head>
<main class="login">
  <form method="post">
    <div class="brand"><img src="/mark.svg" alt="" width="31" />Spatial Studio</div>
    <h1>Anmelden</h1>
    {#if data.needsSetup}
      <p class="setup">
        Lege im Studio-Ordner einmalig dein lokales Konto mit <code>npm run owner</code> an. Danach kannst
        du dich hier anmelden.
      </p>
    {/if}
    <label>E-Mail-Adresse<input type="email" name="email" autocomplete="username" required /></label>
    <label>
      Passwort<input type="password" name="password" autocomplete="current-password" required />
    </label>
    {#if form?.error}<p role="alert">{form.error}</p>{/if}
    <button class="primary">Anmelden</button>
  </form>
</main>

<style>
  .setup {
    background: var(--pale);
    color: #205655;
    border-radius: 8px;
    padding: 14px;
    line-height: 1.6;
  }
  code {
    white-space: nowrap;
    font-weight: 650;
  }
</style>
