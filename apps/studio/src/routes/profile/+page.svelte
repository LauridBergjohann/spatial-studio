<script lang="ts">
  import { page } from '$app/state'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
</script>

<svelte:head><title>My profile · Spatial Studio</title></svelte:head>
<header>
  <div class="row">
    <h1>My profile</h1>
    <form action="?/logout" method="POST"><button>Sign out</button></form>
  </div>
  <p>{data.profile.email}</p>
</header>
{#if form?.message}<p role={page.status < 400 ? 'status' : 'alert'}>{form.message}</p>{/if}
<section>
  <h2>Profile</h2>
  <form method="POST" action="?/rename">
    <label for="name">Name</label>
    <input
      id="name"
      name="name"
      value={data.profile.name}
      required
      maxlength="100"
      autocomplete="name"
    />
    <button class="primary">Save name</button>
  </form>
</section>
<section>
  <h2>Change password</h2>
  <p>Changing your password signs you out on other devices.</p>
  <form method="POST" action="?/password">
    <label for="old">Current password</label>
    <input
      id="old"
      name="currentPassword"
      type="password"
      autocomplete="current-password"
      required
    />
    <label for="password">New password</label>
    <input
      id="password"
      name="password"
      type="password"
      autocomplete="new-password"
      minlength="15"
      maxlength="128"
      required
    />
    <small>Use at least 15 characters.</small>
    <label for="confirm">Confirm new password</label>
    <input
      id="confirm"
      name="confirm"
      type="password"
      autocomplete="new-password"
      minlength="15"
      maxlength="128"
      required
    />
    <button class="primary">Change password</button>
  </form>
</section>
<section>
  <h2>Active sessions</h2>
  {#each data.sessions as session}
    <p>
      <strong>{session.current ? 'This session' : 'Other session'}</strong><br />Started {session.started.toUTCString()}
    </p>
  {/each}
  {#if data.sessions.length > 1}
    <form method="POST" action="?/revoke">
      <label for="revoke">Current password</label>
      <input
        id="revoke"
        name="currentPassword"
        type="password"
        autocomplete="current-password"
        required
      />
      <button>Sign out other sessions</button>
    </form>
  {/if}
</section>

<style>
  section form {
    max-width: 440px;
  }
  section button {
    margin-top: 18px;
  }
  small {
    display: block;
    margin-top: 6px;
  }
  p {
    overflow-wrap: anywhere;
  }
</style>
