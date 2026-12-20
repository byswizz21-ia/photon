// Jetons et appairage de la télécommande. Le téléphone demande un code à 4 chiffres et l'affiche ;
// l'utilisateur le tape dans Photon. Seul un code tapé côté PC donne une session au téléphone.
import { randomBytes, randomInt, timingSafeEqual } from 'node:crypto'

const REQUEST_MS = 2 * 60_000 // demande d'appairage sans réponse : oubliée
const IDLE_MS = 15 * 60_000 // session sans commande : expirée
const MAX_PENDING = 3
const MAX_FAILS = 5 // codes faux d'affilée : toutes les demandes sont annulées

// 192 bits aléatoires, lisibles dans une URL.
export const newToken = (): string => randomBytes(24).toString('base64url')

// Comparaison en temps constant : la durée ne révèle pas les premiers caractères justes.
export function sameToken(given: string, expected: string): boolean {
  const a = Buffer.from(given)
  const b = Buffer.from(expected)
  return a.length === b.length && timingSafeEqual(a, b)
}

interface PairRequest {
  code: string
  until: number
  session: string | null // donnée une fois le code validé côté PC
}

export type PairStatus =
  { state: 'pending' } | { state: 'paired'; session: string } | { state: 'gone' }

export class Pairing {
  private requests = new Map<string, PairRequest>()
  private sessions = new Map<string, number>() // jeton → dernière commande
  private fails = 0

  constructor(private now: () => number = Date.now) {}

  private purge(): void {
    const now = this.now()
    for (const [id, request] of this.requests) if (request.until < now) this.requests.delete(id)
    for (const [token, last] of this.sessions) if (now - last > IDLE_MS) this.sessions.delete(token)
  }

  private waiting(): PairRequest[] {
    return [...this.requests.values()].filter((request) => !request.session)
  }

  // null : trop de demandes en attente.
  request(): { id: string; code: string } | null {
    this.purge()
    const waiting = this.waiting()
    if (waiting.length >= MAX_PENDING) return null
    let code: string
    do code = String(randomInt(0, 10_000)).padStart(4, '0')
    while (waiting.some((request) => request.code === code))
    const id = newToken()
    this.requests.set(id, { code, until: this.now() + REQUEST_MS, session: null })
    return { id, code }
  }

  // Le téléphone demande où en est son appairage ; la session ne lui est remise qu'une fois.
  status(id: string): PairStatus {
    this.purge()
    const request = this.requests.get(id)
    if (!request) return { state: 'gone' }
    if (!request.session) return { state: 'pending' }
    this.requests.delete(id)
    return { state: 'paired', session: request.session }
  }

  // Code tapé dans Photon.
  approve(code: string): boolean {
    this.purge()
    const request = this.waiting().find((r) => r.code === code)
    if (!request) {
      if (++this.fails >= MAX_FAILS) {
        for (const [id, r] of this.requests) if (!r.session) this.requests.delete(id)
        this.fails = 0
      }
      return false
    }
    this.fails = 0
    request.session = newToken()
    request.until = this.now() + REQUEST_MS // le temps que le téléphone vienne la chercher
    this.sessions.set(request.session, this.now())
    return true
  }

  // Commande reçue : session valide ? (et prolongée)
  use(token: string): boolean {
    this.purge()
    const known = [...this.sessions.keys()].find((t) => sameToken(token, t))
    if (!known) return false
    this.sessions.set(known, this.now())
    return true
  }

  pending(): number {
    this.purge()
    return this.waiting().length
  }

  active(): number {
    this.purge()
    return this.sessions.size
  }

  clear(): void {
    this.requests.clear()
    this.sessions.clear()
    this.fails = 0
  }
}
