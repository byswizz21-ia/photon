<script lang="ts">
  // Chat d'une chaîne, en lecture seule (src/main/twitchChat.ts). Connecté seulement tant que ce
  // chat est ouvert et Photon visible ; relu toutes les 0,5 s. Défilement automatique vers le bas,
  // en pause quand on remonte (bouton pour revenir aux derniers messages).
  import ArrowDownIcon from 'phosphor-svelte/lib/ArrowDownIcon'
  import XIcon from 'phosphor-svelte/lib/XIcon'
  import { tick } from 'svelte'
  import type { TwitchChat, TwitchChatMessage } from '../../../shared/api'
  import { pollWhileVisible } from '../../lib/poll.svelte'
  import { app } from '../../state.svelte'
  import { nickColor } from './live'

  let { channel, badges, onclose }: { channel: string; badges: boolean; onclose: () => void } =
    $props()

  const BADGE: Record<string, [string, string]> = {
    broadcaster: ['Streamer', 'var(--danger)'],
    moderator: ['Modérateur', 'var(--rise)'],
    vip: ['VIP', 'var(--glow-secondary)'],
    subscriber: ['Abonné', 'var(--accent)'],
    partner: ['Partenaire', 'var(--glow-secondary)']
  }

  let status = $state<TwitchChat['state']>('connecting')
  let messages = $state.raw<TwitchChatMessage[]>([])
  let version = -1
  let list = $state<HTMLElement>()
  let follow = $state(true) // collé en bas : suit les nouveaux messages

  // Connexion : ouverte fenêtre visible, fermée quand on la cache, change de chaîne ou ferme.
  $effect(() => {
    if (!app.visible) return
    const name = channel
    void window.photon.twitchChatOpen(name)
    return () => {
      window.photon.twitchChatClose(name)
      version = -1
    }
  })

  pollWhileVisible(async () => {
    const chat = await window.photon.twitchChat(channel, version)
    if (!chat) return
    status = chat.state
    version = chat.version
    if (!chat.messages) return
    messages = chat.messages
    if (!follow) return
    await tick()
    list?.scrollTo({ top: list.scrollHeight })
  }, 500)

  function scrolled(): void {
    if (!list) return
    follow = list.scrollTop + list.clientHeight >= list.scrollHeight - 24
  }

  function resume(): void {
    follow = true
    list?.scrollTo({ top: list.scrollHeight, behavior: 'smooth' })
  }
</script>

<div class="chat">
  <div class="w-row bar">
    <span class="name">Chat de {channel}</span>
    {#if status !== 'live'}
      <span class="w-hint">{status === 'connecting' ? 'Connexion…' : 'Reconnexion…'}</span>
    {/if}
    <button
      type="button"
      class="w-icon"
      aria-label="Fermer le chat"
      title="Fermer le chat"
      onclick={onclose}><XIcon size={14} weight="bold" /></button
    >
  </div>
  <ul class="w-list messages" bind:this={list} onscroll={scrolled} aria-live="off" data-no-drag>
    {#each messages as m (m.id)}
      <li class:action={m.action}>
        {#if badges}
          {#each m.badges as b (b)}
            {#if BADGE[b]}<span
                class="badge"
                style:--badge={BADGE[b][1]}
                title={BADGE[b][0]}
                aria-label={BADGE[b][0]}
              ></span>{/if}
          {/each}
        {/if}
        <span class="user" style:color={nickColor(m.color, m.login)}>{m.user}</span>
        <span class="text">{m.action ? ' ' : ' : '}{m.text}</span>
      </li>
    {:else}
      <li class="w-hint empty">
        {status === 'live' ? 'Aucun message pour l’instant.' : 'Connexion au chat…'}
      </li>
    {/each}
  </ul>
  {#if !follow}
    <button type="button" class="action resume" onclick={resume}>
      <ArrowDownIcon size={14} weight="bold" aria-hidden="true" /> Derniers messages
    </button>
  {/if}
</div>

<style>
  .chat {
    position: relative;
    flex: 1;
    min-height: 0;
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  .bar {
    justify-content: space-between;
  }

  .name {
    flex: 1;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    font-size: var(--text-13);
    font-weight: var(--weight-medium);
  }

  .messages {
    gap: 2px;
    user-select: text;
  }

  .messages li {
    font-size: var(--text-13);
    line-height: 1.4;
    overflow-wrap: anywhere;
    color: var(--text);
  }

  .messages li.action .text {
    font-style: italic;
    color: var(--text-muted);
  }

  .user {
    font-weight: var(--weight-semibold);
  }

  .badge {
    display: inline-block;
    width: 8px;
    height: 8px;
    margin-right: 4px;
    border-radius: 2px;
    background: var(--badge);
    vertical-align: 1px;
  }

  .empty {
    margin: auto 0;
    text-align: center;
  }

  .resume {
    position: absolute;
    left: 50%;
    bottom: 6px;
    transform: translateX(-50%);
    min-height: var(--control-h-chip);
    font-size: var(--text-12);
  }
</style>
