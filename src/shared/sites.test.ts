import { describe, expect, it } from 'vitest'
import { siteLabel, siteUrl } from './sites'

describe('siteUrl', () => {
  it('ajoute https:// et garde http/https', () => {
    expect(siteUrl('youtube.com')).toBe('https://youtube.com/')
    expect(siteUrl(' http://localhost:3000/a ')).toBe('http://localhost:3000/a')
    expect(siteUrl('localhost:5173')).toBe('https://localhost:5173/')
  })

  it('refuse les autres schémas et les identifiants', () => {
    for (const bad of [
      'file:///C:/Windows',
      'javascript:alert(1)',
      'data:text/html,<b>x</b>',
      'mailto:a@b.fr',
      'chrome://settings',
      'https://moi:secret@site.fr',
      '',
      42
    ])
      expect(siteUrl(bad)).toBeNull()
  })
})

describe('siteLabel', () => {
  it('nom du site sans www', () => {
    expect(siteLabel('https://www.youtube.com/feed')).toBe('youtube.com')
  })
})
