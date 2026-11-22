import { describe, expect, it } from 'vitest'
import { callDuration, micAppName } from './call'

describe('micAppName', () => {
  it('app classique et app du Store', () => {
    expect(micAppName('C:#Users#caca#AppData#Local#Discord#app-1.0.9266#Discord.exe', false)).toBe(
      'Discord'
    )
    expect(micAppName('Microsoft.WindowsCamera_8wekyb3d8bbwe', true)).toBe('WindowsCamera')
    expect(micAppName('MSTeams_8wekyb3d8bbwe', true)).toBe('MSTeams')
  })
})

describe('callDuration', () => {
  it('minutes et heures', () => {
    expect(callDuration(-5)).toBe('0:00')
    expect(callDuration(245_000)).toBe('4:05')
    expect(callDuration(3_729_000)).toBe('1:02:09')
  })
})
