// Boîte à outils des outils du compagnon (tools.ts, dataTools.ts, systemTools.ts) : types,
// validation des paramètres et garde-fou. Aucun import d'Electron : testable tel quel.
import { normalize } from '../search/rank'

export interface ToolResult {
  text: string // réponse lue par Claude (français, courte ; JSON pour une liste)
  error?: boolean
  image?: ToolImage // vue directement par Claude (capture)
}

export interface ToolImage {
  data: string // base64
  mimeType: string
}

export interface ToolContext {
  // Carte de validation dans la bulle ; true : accepté. Bypass : true sans rien montrer.
  // Réponse interrompue ou finie avant l'accord : false.
  approve(action: { title: string; detail: string }): Promise<boolean>
}

export interface CompanionTool {
  name: string // nom MCP, vu par Claude comme mcp__photon__<name>
  description: string // en français : quand l'utiliser
  inputSchema: Record<string, unknown> // JSON Schema (type: 'object')
  agentOnly: boolean // true : masqué en mode Question (--disallowedTools)
  run(args: Record<string, unknown>, context: ToolContext): Promise<ToolResult>
}

const MAX_TEXT = 200 // texte court par défaut (nom, cible…)

export const REFUSED = "L'utilisateur a refusé."

// Paramètre invalide : le message part tel quel à Claude.
export class ArgError extends Error {}

export const fail = (text: string): ToolResult => ({ text, error: true })
export const done = (text: string): ToolResult => ({ text })

// --- Validation des paramètres (pure) ---

export function checkKeys(args: Record<string, unknown>, allowed: readonly string[]): void {
  const unknown = Object.keys(args).filter((key) => !allowed.includes(key))
  if (unknown.length > 0) {
    const list = allowed.length > 0 ? allowed.join(', ') : 'aucun'
    throw new ArgError(`Paramètre inconnu : ${unknown.join(', ')}. Paramètres possibles : ${list}.`)
  }
}

export function readText(
  args: Record<string, unknown>,
  key: string,
  max = MAX_TEXT
): string | undefined {
  const v = args[key]
  if (v === undefined) return undefined
  if (typeof v !== 'string' || !v.trim()) throw new ArgError(`« ${key} » doit être un texte.`)
  if (v.length > max) throw new ArgError(`« ${key} » : ${max} caractères au plus.`)
  return v.trim()
}

export function readNumber(
  args: Record<string, unknown>,
  key: string,
  min: number,
  max: number
): number | undefined {
  const v = args[key]
  if (v === undefined) return undefined
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max)
    throw new ArgError(`« ${key} » doit être un nombre entre ${min} et ${max}.`)
  return v
}

// Valeur d'une liste fermée, sans tenir compte des accents ni des majuscules.
export function readChoice<T extends string>(
  args: Record<string, unknown>,
  key: string,
  choices: readonly T[]
): T {
  const v = args[key]
  const found = typeof v === 'string' ? choices.find((c) => c === normalize(v.trim())) : undefined
  if (!found) throw new ArgError(`« ${key} » doit valoir : ${choices.join(', ')}.`)
  return found
}

// Une erreur de paramètre revient à Claude ; toute autre exception aussi, sans planter Photon.
export function guarded(
  run: (args: Record<string, unknown>, context: ToolContext) => Promise<ToolResult>
): CompanionTool['run'] {
  return async (args, context) => {
    try {
      return await run(args, context)
    } catch (error) {
      if (error instanceof ArgError) return fail(error.message)
      console.warn('[photon] outil du compagnon en échec :', error)
      return fail("L'outil a échoué de façon inattendue.")
    }
  }
}

export const schema = (properties: Record<string, unknown>, required: string[] = []) => ({
  type: 'object',
  properties,
  ...(required.length > 0 ? { required } : {}),
  additionalProperties: false
})
