// Rappels demandés au compagnon (« rappelle-moi dans 20 min… ») : gardés dans
// data/companion-reminders.json, vérifiés toutes les 30 s (Photon caché compris). À l'échéance :
// notification « Rappel » (le compagnon l'annonce s'il est réglé pour), puis retrait.
// PC éteint ou en veille à l'heure dite : envoyé au retour avec « (en retard) » s'il a moins de
// 12 h de retard, sinon jeté.
import { randomUUID } from 'node:crypto'
import { notify } from '../notify'
import { sharedLoad, sharedSave } from '../shared'

export const MEMOS_KEY = 'companion-reminders'
export const MAX_MEMOS = 100
export const MAX_MEMO_TEXT = 200
const CHECK_MS = 30_000
const LATE_MS = 2 * 60_000 // au-delà, le rappel est dit « en retard »
export const STALE_MS = 12 * 60 * 60_000 // au-delà, il est jeté

export interface Memo {
  id: string
  text: string
  at: number // ms, échéance
}

// --- Logique pure ---

export function parseMemos(raw: unknown): Memo[] {
  const items = (raw as { reminders?: unknown } | null)?.reminders
  if (!Array.isArray(items)) return []
  return items
    .filter(
      (m): m is Memo =>
        typeof m?.id === 'string' &&
        typeof m.text === 'string' &&
        typeof m.at === 'number' &&
        Number.isFinite(m.at)
    )
    .slice(0, MAX_MEMOS)
    .map(({ id, text, at }) => ({ id, text: text.slice(0, MAX_MEMO_TEXT), at }))
}

export interface DueSplit {
  send: { memo: Memo; late: boolean }[] // à envoyer maintenant
  keep: Memo[] // pas encore l'heure
  dropped: number // trop en retard : jetés
}

export function splitDue(memos: readonly Memo[], now: number): DueSplit {
  const split: DueSplit = { send: [], keep: [], dropped: 0 }
  for (const memo of memos) {
    if (memo.at > now) split.keep.push(memo)
    else if (now - memo.at > STALE_MS) split.dropped++
    else split.send.push({ memo, late: now - memo.at > LATE_MS })
  }
  return split
}

export const memoBody = (memo: Memo, late: boolean): string =>
  late ? `${memo.text} (en retard)` : memo.text

// --- Stockage : une modification à la fois (outil et vérification se suivent) ---

let queue: Promise<unknown> = Promise.resolve()

function update<T>(change: (memos: Memo[]) => { memos: Memo[]; result: T }): Promise<T> {
  const run = async (): Promise<T> => {
    const before = parseMemos(await sharedLoad(MEMOS_KEY))
    const { memos, result } = change(before)
    if (memos !== before) await sharedSave(MEMOS_KEY, { reminders: memos })
    return result
  }
  const next = queue.then(run, run)
  queue = next.catch(() => undefined)
  return next
}

export const listMemos = async (): Promise<Memo[]> =>
  parseMemos(await sharedLoad(MEMOS_KEY)).sort((a, b) => a.at - b.at)

// null : 100 rappels déjà prévus.
export const addMemo = (text: string, at: number): Promise<Memo | null> =>
  update((memos) => {
    if (memos.length >= MAX_MEMOS) return { memos, result: null }
    const memo: Memo = { id: randomUUID().slice(0, 8), text, at }
    return { memos: [...memos, memo], result: memo }
  })

// null : id inconnu.
export const cancelMemo = (id: string): Promise<Memo | null> =>
  update((memos) => {
    const found = memos.find((m) => m.id === id) ?? null
    return { memos: found ? memos.filter((m) => m !== found) : memos, result: found }
  })

async function tick(): Promise<void> {
  const due = await update((memos) => {
    const split = splitDue(memos, Date.now())
    const changed = split.send.length > 0 || split.dropped > 0
    return { memos: changed ? split.keep : memos, result: split.send }
  })
  for (const { memo, late } of due)
    notify('companion', { title: 'Rappel', body: memoBody(memo, late), sticky: true })
}

export function startMemos(): void {
  const check = (): void =>
    void tick().catch((error) => console.warn('[photon] rappels du compagnon :', error))
  check()
  setInterval(check, CHECK_MS).unref()
}
