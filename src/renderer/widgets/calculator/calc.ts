// Calculs de la calculatrice : petit analyseur à descente récursive (jamais eval ni Function).
// Grammaire : somme = produit (('+' | '−') produit)* ; produit = signe (('×' | '÷') signe)* ;
// signe = ('+' | '−') signe | puissance ; puissance = pourcent ('^' signe)? (de droite à gauche) ;
// pourcent = nombre ou (somme), suivi de '%' (÷ 100). « a + b % » = a + a × b / 100, comme sur
// une calculatrice de poche. Virgule ou point pour les décimales, espaces ignorés.

export type CalcResult = { value: number } | { error: string }

type Token = { kind: 'num'; value: number } | { kind: 'op'; value: string }

const OPS: Record<string, string> = {
  '+': '+',
  '-': '-',
  '−': '-',
  '*': '*',
  '×': '*',
  x: '*',
  '/': '/',
  '÷': '/',
  ':': '/',
  '^': '^',
  '%': '%',
  '(': '(',
  ')': ')'
}

class CalcError extends Error {}

function tokenize(raw: string): Token[] {
  // « 1 234,5 » (copié d'un nombre affiché) : les espaces entre chiffres sont des milliers.
  const text = raw.replace(/(\d)\s+(?=\d)/g, '$1')
  const tokens: Token[] = []
  let i = 0
  while (i < text.length) {
    const c = text[i] as string
    if (/\s/.test(c)) {
      i++
      continue
    }
    const number = /^(\d+(?:[.,]\d*)?|[.,]\d+)(?:e[+-]?\d+)?/i.exec(text.slice(i))
    if (number) {
      tokens.push({ kind: 'num', value: Number(number[0].replace(',', '.')) })
      i += number[0].length
      continue
    }
    const op = OPS[c]
    if (!op) throw new CalcError(`Caractère inconnu : ${c}`)
    tokens.push({ kind: 'op', value: op })
    i++
  }
  return tokens
}

export function evaluate(text: string): CalcResult {
  try {
    const tokens = tokenize(text)
    if (!tokens.length) return { error: 'Calcul vide' }
    let pos = 0
    const peek = (): Token | undefined => tokens[pos]
    const isOp = (value: string): boolean => {
      const t = peek()
      return t?.kind === 'op' && t.value === value
    }

    // Valeur et « c'est un pourcentage nu » (pour a + b %).
    type Part = { value: number; percent: boolean }

    function sum(): number {
      let left = product().value
      while (isOp('+') || isOp('-')) {
        const op = (tokens[pos++] as Token).value
        const right = product()
        const value = right.percent ? left * right.value : right.value
        left = op === '+' ? left + value : left - value
      }
      return left
    }

    function product(): Part {
      let left = signed()
      while (isOp('*') || isOp('/')) {
        const op = (tokens[pos++] as Token).value
        const right = signed().value
        if (op === '/' && right === 0) throw new CalcError('Division par zéro')
        left = { value: op === '*' ? left.value * right : left.value / right, percent: false }
      }
      return left
    }

    function signed(): Part {
      if (isOp('-')) {
        pos++
        const part = signed()
        return { value: -part.value, percent: part.percent }
      }
      if (isOp('+')) {
        pos++
        return signed()
      }
      return power()
    }

    function power(): Part {
      const base = percent()
      if (!isOp('^')) return base
      pos++
      const exponent = signed().value
      return { value: base.value ** exponent, percent: false }
    }

    function percent(): Part {
      let value = primary()
      let percent = false
      while (isOp('%')) {
        pos++
        value /= 100
        percent = true
      }
      return { value, percent }
    }

    function primary(): number {
      const t = peek()
      if (!t) throw new CalcError('Calcul incomplet')
      if (t.kind === 'num') {
        pos++
        return t.value
      }
      if (t.value === '(') {
        pos++
        const value = sum()
        if (isOp(')')) pos++
        // Parenthèse oubliée en fin de calcul : fermée d'office, comme les calculatrices.
        else if (peek()) throw new CalcError('Parenthèse manquante')
        return value
      }
      throw new CalcError(t.value === ')' ? 'Parenthèse en trop' : 'Calcul incomplet')
    }

    const value = sum()
    if (peek()) throw new CalcError(isOp(')') ? 'Parenthèse en trop' : 'Calcul incomplet')
    if (!Number.isFinite(value)) return { error: 'Résultat trop grand' }
    // 0,1 + 0,2 = 0,3 : on coupe le bruit des flottants.
    return { value: Number(value.toPrecision(12)) }
  } catch (error) {
    if (error instanceof CalcError) return { error: error.message }
    throw error
  }
}

const plain = new Intl.NumberFormat('fr-FR', { maximumFractionDigits: 10 })

// Résultat lisible : « 1 234,5 » ; très grand ou très petit : « 1,5e+21 ».
export function formatNumber(value: number): string {
  const size = Math.abs(value)
  if (size !== 0 && (size >= 1e15 || size < 1e-9))
    return value
      .toExponential(6)
      .replace(/\.?0+e/, 'e')
      .replace('.', ',')
  return plain.format(value).replace(/[\u202f\u00a0]/g, ' ')
}

// Résultat à copier ou réutiliser dans un calcul : sans espaces, virgule décimale.
export const rawNumber = (value: number): string => String(value).replace('.', ',')
