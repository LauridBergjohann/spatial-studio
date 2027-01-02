<script lang="ts">
  import { page } from '$app/state'
  import UserPlus from '@lucide/svelte/icons/user-plus'
  import X from '@lucide/svelte/icons/x'
  import Copy from '@lucide/svelte/icons/copy'
  import type { PageProps } from './$types'
  let { data, form }: PageProps = $props()
  let modal: HTMLDialogElement
  let change = $state<{
    id: string
    title: string
    description: string
    action: 'cancel' | 'access' | 'invite'
    active?: boolean
    email?: string
  }>({ id: '', title: '', description: '', action: 'invite' })
  let copied = $state(false)
  let linkInput = $state<HTMLInputElement>()
  function newInvite(email = '') {
    change = {
      id: '',
      title: email ? 'Replace link' : 'Invite user',
      action: 'invite',
      email,
      description: email
        ? 'The old link will stop working immediately.'
        : 'Share the link privately. Anyone who receives it can join as this user.'
    }
    modal.showModal()
  }
  async function copy() {
    if (!linkInput) return
    try {
      await navigator.clipboard.writeText(linkInput.value)
      copied = true
    } catch {
      linkInput.select()
    }
  }
</script>

<svelte:head><title>Users · Spatial Studio</title></svelte:head>
<header>
  <div class="row">
    <h1>Users</h1>
    <button class="primary" onclick={() => newInvite()}><UserPlus size={16} />Invite user</button>
  </div>
  <p>Every active user can edit and publish all projects and manage other users.</p>
</header>
{#if form?.message}<p role={page.status < 400 ? 'status' : 'alert'}>{form.message}</p>{/if}
{#if form?.link}
  <section class="share">
    <h2>Invitation for {form.email}</h2>
    <p>Copy this link now and send it privately. It works once and expires in 48 hours.</p>
    <div class="row">
      <input
        bind:this={linkInput}
        aria-label="Invitation link"
        readonly
        value={form.link}
        onclick={() => linkInput?.select()}
      />
      <button onclick={copy}><Copy size={16} />{copied ? 'Copied' : 'Copy link'}</button>
    </div>
  </section>
{/if}
<section>
  <h2>Studio users</h2>
  {#each data.users as user}
    <div class="person">
      <div class="avatar" aria-hidden="true">{user.name[0].toUpperCase()}</div>
      <div class="details">
        <strong>{user.name}{user.id === data.user?.id ? ' (you)' : ''}</strong><small>
          {user.email}
        </small>
      </div>
      <small class={{ active: user.active }}>{user.active ? 'Active' : 'Inactive'}</small>
      {#if user.id === data.user?.id}
        <a class="button" href={'/profile?project=' + data.projectId}>My profile</a>
      {:else}
        <button
          onclick={() => {
            change = {
              action: 'access',
              title: user.active ? 'Deactivate' : 'Reactivate',
              id: user.id,
              active: !user.active,
              description: user.active
                ? 'Sign out ' + user.email + ' and revoke their open invitations.'
                : 'Restore access to all projects for ' + user.email + '.'
            }
            modal.showModal()
          }}
        >
          {user.active ? 'Deactivate' : 'Reactivate'}
        </button>
      {/if}
    </div>
  {/each}
</section>
{#if data.pending.length}
  <section>
    <h2>Pending invitations</h2>
    {#each data.pending as invitation}
      <div class="person">
        <div class="details">
          <strong>{invitation.email}</strong><small>
            Expires {invitation.expires_at.toUTCString()}
          </small>
        </div>
        <button onclick={() => newInvite(invitation.email)}>Replace link</button>
        <button
          onclick={() => {
            change = {
              id: invitation.id,
              action: 'cancel',
              title: 'Revoke',
              description: 'Revoke the invitation for ' + invitation.email + '.'
            }
            modal.showModal()
          }}
        >
          Revoke
        </button>
      </div>
    {/each}
  </section>
{/if}

<dialog
  bind:this={modal}
  aria-labelledby="access-title"
  onclose={() => modal.querySelector('form')?.reset()}
>
  {#key change}
    <form method="POST" action={'?/' + change.action + '&project=' + data.projectId}>
      <div class="row">
        <h2 id="access-title">{change.title}</h2>
        <button class="icon" type="button" aria-label="Close" onclick={() => modal.close()}>
          <X size={17} />
        </button>
      </div>
      <p>{change.description}</p>
      {#if change.action === 'invite'}
        <label for="email">Email</label>
        <input
          id="email"
          name="email"
          type="email"
          required
          maxlength="254"
          value={change.email}
          readonly={!!change.email}
        />
      {:else}
        <input type="hidden" name="id" value={change.id} />
        <input type="hidden" name="active" value={String(change.active)} />
      {/if}
      <label for="current">Your current password</label>
      <input
        id="current"
        type="password"
        name="currentPassword"
        autocomplete="current-password"
        required
      />
      <button class="primary">
        {change.action === 'invite' ? 'Create invitation link' : change.title}
      </button>
    </form>
  {/key}
</dialog>

<style>
  .person {
    display: flex;
    align-items: center;
    gap: 14px;
    padding: 17px 0;
    border-top: 1px solid var(--border);
    flex-wrap: wrap;
  }
  .person:first-of-type {
    margin-top: 20px;
  }
  .person:last-child {
    padding-bottom: 0;
  }
  .details {
    flex: 1;
    min-width: 120px;
  }
  strong,
  small {
    display: block;
    overflow-wrap: anywhere;
  }
  strong {
    font-weight: 600;
  }
  .active {
    color: var(--teal);
  }
  .avatar {
    background: #e2f6f3;
    color: #007672;
    font-weight: 650;
    width: 36px;
    height: 36px;
    border-radius: 50%;
    display: grid;
    place-items: center;
  }
  dialog .primary {
    margin-top: 20px;
  }
  .share {
    background: #effaf8;
    border-color: #a2dcd4;
  }
  .share input {
    min-width: 0;
    flex: 1;
  }
  h2,
  p {
    overflow-wrap: anywhere;
  }
  @media (max-width: 550px) {
    .details {
      flex-basis: calc(100% - 55px);
    }
    .person {
      gap: 10px;
    }
    .share input {
      flex-basis: 100%;
    }
  }
</style>
