import { describe, expect, it } from 'vitest'
import { contrast } from '../../lib/music/cover'
import { chatChannel, duration, nickColor, viewers } from './live'

describe('live', () => {
  it('compte les spectateurs en court', () => {
    expect(viewers(842)).toBe('842')
    expect(viewers(1500).replace(/\s/g, ' ')).toBe('1,5 k')
  })

  it('donne la durée du live', () => {
    const now = Date.UTC(2026, 10, 3, 20)
    expect(duration(null, now)).toBe('')
    expect(duration(now - 45 * 60_000, now)).toBe('45 min')
    expect(duration(now - 125 * 60_000, now)).toBe('2 h 05')
  })
})

describe('nickColor', () => {
  it('garde une couleur lisible, éclaircit une couleur sombre', () => {
    expect(nickColor('#FF69B4', 'a')).toBe('#ff69b4')
    const dark = nickColor('#0000ff', 'a')
    expect(dark).not.toBe('#0000ff')
    expect(contrast(dark, '#090a0e')).toBeGreaterThanOrEqual(5.5)
  })

  it('sans couleur : la même couleur par défaut pour un même pseudo, toujours lisible', () => {
    expect(nickColor('', 'zerator')).toBe(nickColor('', 'zerator'))
    for (const login of ['a', 'bob', 'kamet0', 'squeezie', 'x_y_z'])
      expect(contrast(nickColor('', login), '#090a0e')).toBeGreaterThanOrEqual(5.5)
  })
})

describe('chatChannel', () => {
  it('pseudo ou adresse, en minuscules ; invalide : null', () => {
    expect(chatChannel(' ZeratoR ')).toBe('zerator')
    expect(chatChannel('https://www.twitch.tv/Kamet0/videos')).toBe('kamet0')
    expect(chatChannel('pas valide')).toBeNull()
    expect(chatChannel('')).toBeNull()
  })
})
