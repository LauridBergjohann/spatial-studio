<script lang="ts">
  import { onMount } from 'svelte'
  import ArrowRight from '@lucide/svelte/icons/arrow-right'
  let { mode, message }: { mode: 'login' | 'setup' | 'join'; message?: string } = $props()
  let invitation = $state('')
  const heading = $derived(
    mode === 'login'
      ? 'Sign in'
      : mode === 'setup'
        ? 'Create your first account'
        : 'Join Spatial Studio'
  )
  onMount(() => {
    if (mode === 'join') invitation = window.location.hash.slice(1)
  })
</script>

<svelte:head><title>{heading} · Spatial Studio</title></svelte:head>
<div class="entry">
  <div class="brand"><img src="/mark.svg" width="31" height="31" alt="" />Spatial Studio</div>
  <section>
    <h1>{heading}</h1>
    <p>
      {mode === 'login'
        ? 'Access your projects and drafts.'
        : mode === 'setup'
          ? 'Use the setup token from your Studio configuration.'
          : 'Your invitation gives you access to all projects.'}
    </p>
    <form method="POST">
      {#if mode === 'setup'}
        <label for="token">Setup token</label>
        <input id="token" name="token" type="password" autocomplete="off" required />
      {:else if mode === 'join'}
        <input type="hidden" name="token" value={invitation} />
        {#if !invitation}<p role="alert">Open the complete invitation link to continue.</p>{/if}
      {/if}
      {#if mode !== 'login'}
        <label for="name">Name</label>
        <input id="name" name="name" autocomplete="name" maxlength="100" required />
      {/if}
      {#if mode !== 'join'}
        <label for="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          autocomplete="username"
          maxlength="254"
          required
        />
      {/if}
      <label for="password">Password</label>
      <input
        id="password"
        name="password"
        type="password"
        autocomplete={mode === 'login' ? 'current-password' : 'new-password'}
        minlength={mode === 'login' ? 1 : 15}
        maxlength="128"
        required
      />
      {#if mode !== 'login'}
        <small>Use at least 15 characters.</small>
        <label for="confirm">Confirm password</label>
        <input
          id="confirm"
          name="confirm"
          type="password"
          autocomplete="new-password"
          minlength="15"
          maxlength="128"
          required
        />
      {/if}
      {#if message}<p role="alert">{message}</p>{/if}
      <button class="primary" disabled={mode === 'join' && !invitation}>
        {mode === 'login' ? 'Sign in' : 'Create account'}<ArrowRight size={16} />
      </button>
    </form>
  </section>
  {#if mode === 'join'}<a href="/login">Already have an account? Sign in</a>{/if}
</div>

<style>
  .entry {
    width: min(440px, 100% - 32px);
    margin: auto;
    padding: 36px 0;
  }
  .brand {
    justify-content: center;
    padding: 0 0 25px;
  }
  section {
    padding: clamp(22px, 6vw, 36px);
    box-shadow: 0 12px 40px #12354b09;
  }
  h1 {
    font-size: 25px;
  }
  button {
    width: 100%;
    margin-top: 24px;
    justify-content: center;
    padding: 13px;
  }
  small {
    display: block;
    margin-top: 6px;
  }
  a {
    display: block;
    text-align: center;
    color: var(--teal);
  }
</style>
