import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DesktopCapturerSource, WebContents } from 'electron'
import type { MusicState } from '../../shared/api'

const world = vi.hoisted(() => ({
  web: false,
  spotify: false,
  spotifyWidget: false,
  body: true,
  audio: [] as (() => void)[],
  menu: null as null | ((...args: unknown[]) => void)
}))

const media = vi.hoisted(() => ({
  request: null as null | ((...args: unknown[]) => void),
  check: null as null | ((...args: unknown[]) => boolean)
}))
vi.mock('electron', () => ({
  app: { isPackaged: true },
  session: {
    defaultSession: {
      setPermissionRequestHandler: (handler: (...args: unknown[]) => void) =>
        (media.request = handler),
      setPermissionCheckHandler: (handler: (...args: unknown[]) => boolean) =>
        (media.check = handler)
    }
  }
}))
vi.mock('../data', async () => ({
  data: { settings: (await import('../../shared/model')).defaultSettings() }
}))
vi.mock('../music', () => ({
  webMusicAudible: () => world.web,
  musicAvailable: (service: string) => service === 'spotify' && world.spotifyWidget,
  onMusicAudio: (listener: () => void) => world.audio.push(listener)
}))
vi.mock('../spotify', () => ({
  spotifyState: vi.fn((): Promise<MusicState> =>
    Promise.resolve({
      ready: true,
      signedIn: true,
      track: world.spotify
        ? {
            title: 'Titre',
            artist: 'Artiste',
            playing: true,
            time: 0,
            duration: 200,
            canSeek: true,
            volume: 50,
            like: null,
            shuffle: null,
            repeat: null,
            artwork: ''
          }
        : null
    })
  )
}))
vi.mock('./window', () => ({
  isBodyContents: () => world.body,
  onBodyLayer: (channel: string, run: (...args: unknown[]) => void) => {
    if (channel === 'companion:menu') world.menu = run
  },
  setCompanionMusic: vi.fn()
}))

const {
  SPOTIFY_POLL_MS,
  STOP_DELAY_MS,
  applyGroove,
  captureFor,
  grooveWanted,
  micAllowed,
  micWanted,
  musicPlaying,
  startGroove
} = await import('./groove')
const { data } = await import('../data')
const { setCompanionMusic } = await import('./window')
const { spotifyState } = await import('../spotify')
const { defaultSettings } = await import('../../shared/model')

const sent = vi.mocked(setCompanionMusic)
const audioChanged = (): void => world.audio.forEach((listener) => listener())
const page = {} as WebContents
const source = { id: 'screen:1:0', display_id: '1' } as DesktopCapturerSource
const screenOf = vi.fn(() => Promise.resolve<DesktopCapturerSource | undefined>(source))

describe('décision', () => {
  it('danse voulue : compagnon activé et réglage actif', () => {
    const s = defaultSettings()
    expect(grooveWanted(s)).toBe(true)
    expect(grooveWanted({ ...s, companion: { ...s.companion, groove: false } })).toBe(false)
    expect(grooveWanted({ ...s, companion: { ...s.companion, enabled: false } })).toBe(false)
  })

  it('musique : un lecteur web ou Spotify, seulement danse voulue', () => {
    expect(musicPlaying(true, true, false)).toBe(true)
    expect(musicPlaying(true, false, true)).toBe(true)
    expect(musicPlaying(true, false, false)).toBe(false)
    expect(musicPlaying(false, true, true)).toBe(false)
  })
})

describe('état envoyé aux calques', () => {
  // Repart à l'arrêt : réglage coupé (arrêt immédiat, relecture de Spotify arrêtée) puis remis,
  // la relecture repart sur l'horloge simulée de ce test.
  beforeEach(async () => {
    vi.useFakeTimers()
    Object.assign(world, { web: false, spotify: false, spotifyWidget: false, body: true })
    if (world.audio.length === 0) startGroove()
    data.settings.companion = { ...defaultSettings().companion, groove: false }
    applyGroove()
    Object.assign(data.settings, defaultSettings())
    applyGroove()
    await vi.advanceTimersByTimeAsync(0)
    sent.mockClear()
    vi.mocked(spotifyState).mockClear()
    screenOf.mockClear()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('lecteur web audible : tout de suite ; arrêt : 4 s plus tard', () => {
    world.web = true
    audioChanged()
    expect(sent).toHaveBeenLastCalledWith({ playing: true, mic: false })
    world.web = false
    audioChanged()
    vi.advanceTimersByTime(STOP_DELAY_MS - 100)
    expect(sent).toHaveBeenCalledTimes(1)
    vi.advanceTimersByTime(100)
    expect(sent).toHaveBeenLastCalledWith({ playing: false, mic: false })
  })

  it('blanc de moins de 4 s : le casque reste', () => {
    world.web = true
    audioChanged()
    world.web = false
    audioChanged()
    vi.advanceTimersByTime(2_000)
    world.web = true
    audioChanged()
    vi.advanceTimersByTime(STOP_DELAY_MS * 2)
    expect(sent).toHaveBeenCalledTimes(1)
    expect(sent).toHaveBeenLastCalledWith({ playing: true, mic: false })
  })

  it('réglage coupé : arrêt immédiat, plus de relecture de Spotify', async () => {
    world.web = true
    world.spotifyWidget = true
    audioChanged()
    data.settings.companion = { ...data.settings.companion, groove: false }
    applyGroove()
    expect(sent).toHaveBeenLastCalledWith({ playing: false, mic: false })
    vi.mocked(spotifyState).mockClear()
    await vi.advanceTimersByTimeAsync(SPOTIFY_POLL_MS * 2)
    expect(spotifyState).not.toHaveBeenCalled()
  })

  it('Spotify relu toutes les 5 s seulement avec un widget Spotify', async () => {
    world.spotify = true
    await vi.advanceTimersByTimeAsync(SPOTIFY_POLL_MS)
    expect(spotifyState).not.toHaveBeenCalled()
    expect(sent).not.toHaveBeenCalled()
    world.spotifyWidget = true
    await vi.advanceTimersByTimeAsync(SPOTIFY_POLL_MS)
    expect(spotifyState).toHaveBeenCalledTimes(1)
    expect(sent).toHaveBeenLastCalledWith({ playing: true, mic: false })
    world.spotify = false
    await vi.advanceTimersByTimeAsync(SPOTIFY_POLL_MS + STOP_DELAY_MS)
    expect(sent).toHaveBeenLastCalledWith({ playing: false, mic: false })
  })

  it('capture accordée au seul calque du corps, musique en cours', async () => {
    expect(await captureFor(page, screenOf)).toBeNull() // pas de musique
    world.web = true
    audioChanged()
    expect(await captureFor(page, screenOf)).toEqual({ video: source, audio: 'loopback' })
    world.body = false
    expect(await captureFor(page, screenOf)).toBeNull()
    expect(screenOf).toHaveBeenCalledTimes(1)
  })

  it('capture refusée en mouvement réduit ; écran introuvable : refus net', async () => {
    world.web = true
    audioChanged()
    data.settings.reduceMotion = true
    expect(await captureFor(page, screenOf)).toBeNull()
    data.settings.reduceMotion = false
    screenOf.mockResolvedValueOnce(undefined)
    expect(await captureFor(page, screenOf)).toEqual({})
  })
})

describe('mode écoute (micro)', () => {
  const save = vi.fn()

  beforeEach(() => {
    Object.assign(data.settings, defaultSettings())
    world.body = true
    save.mockClear()
  })

  // Démarré une 2e fois, avec la sauvegarde des réglages : le menu s'en sert.
  beforeAll(() => startGroove(save))

  it('voulu seulement avec la danse et le compagnon', () => {
    const s = defaultSettings()
    expect(micWanted(s)).toBe(false)
    const on = { ...s, companion: { ...s.companion, mic: true } }
    expect(micWanted(on)).toBe(true)
    expect(micWanted({ ...on, companion: { ...on.companion, groove: false } })).toBe(false)
    expect(micWanted({ ...on, companion: { ...on.companion, enabled: false } })).toBe(false)
  })

  it('micro : calque du corps, mode écoute, son seul', () => {
    expect(micAllowed(page, ['audio'])).toBe(false) // mode écoute coupé
    data.settings.companion = { ...data.settings.companion, mic: true }
    expect(micAllowed(page, ['audio'])).toBe(true)
    expect(micAllowed(page, ['audio', 'video'])).toBe(false)
    expect(micAllowed(page, [])).toBe(false)
    expect(micAllowed(null, ['audio'])).toBe(false)
    world.body = false
    expect(micAllowed(page, ['audio'])).toBe(false)
  })

  it('session : les autres permissions restent accordées, le micro filtré', () => {
    const allow = vi.fn()
    media.request?.(page, 'notifications', allow, {})
    expect(allow).toHaveBeenLastCalledWith(true)
    media.request?.(page, 'media', allow, { mediaTypes: ['audio'] })
    expect(allow).toHaveBeenLastCalledWith(false)
    data.settings.companion = { ...data.settings.companion, mic: true }
    media.request?.(page, 'media', allow, { mediaTypes: ['audio'] })
    expect(allow).toHaveBeenLastCalledWith(true)
    expect(media.check?.(page, 'media', '', { mediaType: 'video' })).toBe(false)
    expect(media.check?.(page, 'clipboard-read', '', {})).toBe(true)
  })

  it('menu « Mode écoute » : bascule, et active la danse au besoin', () => {
    data.settings.companion = { ...data.settings.companion, groove: false }
    world.menu?.('mic')
    expect(save).toHaveBeenLastCalledWith({
      companion: { ...data.settings.companion, mic: true, groove: true }
    })
    world.menu?.('talk')
    expect(save).toHaveBeenCalledTimes(1)
  })
})
