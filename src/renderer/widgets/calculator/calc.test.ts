import { expect, test } from 'vitest'
import { evaluate, formatNumber, rawNumber } from './calc'

const value = (text: string): number | string => {
  const result = evaluate(text)
  return 'value' in result ? result.value : result.error
}

test('calculatrice : priorités, parenthèses, signes', () => {
  expect(value('2 + 3 × 4')).toBe(14)
  expect(value('(2 + 3) × 4')).toBe(20)
  expect(value('10 − 4 − 3')).toBe(3)
  expect(value('100 ÷ 4 ÷ 5')).toBe(5)
  expect(value('-3 + 5')).toBe(2)
  expect(value('2 × -3')).toBe(-6)
  expect(value('--4')).toBe(4)
  expect(value('2*3/4-1')).toBe(0.5)
})

test('calculatrice : puissances de droite à gauche, avant le signe', () => {
  expect(value('2^3^2')).toBe(512)
  expect(value('-2^2')).toBe(-4)
  expect(value('(-2)^2')).toBe(4)
  expect(value('2^-1')).toBe(0.5)
  expect(value('4^0,5')).toBe(2)
})

test('calculatrice : décimales à virgule, bruit des flottants coupé', () => {
  expect(value('0,1 + 0,2')).toBe(0.3)
  expect(value('1.5 × 2')).toBe(3)
  expect(value(',5 + 1')).toBe(1.5)
  expect(value('1 000 + 1')).toBe(1001)
})

test('calculatrice : pourcentages comme une calculatrice de poche', () => {
  expect(value('50%')).toBe(0.5)
  expect(value('200 × 10%')).toBe(20)
  expect(value('80 + 25%')).toBe(100)
  expect(value('80 − 25%')).toBe(60)
  expect(value('(10 + 10)%')).toBe(0.2)
})

test('calculatrice : erreurs lisibles, jamais d’exception', () => {
  expect(value('')).toBe('Calcul vide')
  expect(value('1 ÷ 0')).toBe('Division par zéro')
  expect(value('2 +')).toBe('Calcul incomplet')
  expect(value('2 ×× 3')).toBe('Calcul incomplet')
  expect(value('(2 + 3')).toBe(5) // fermée d'office en fin de calcul
  expect(value('2 + 3)')).toBe('Parenthèse en trop')
  expect(value('alert(1)')).toBe('Caractère inconnu : a')
  expect(value('10^400')).toBe('Résultat trop grand')
})

test('calculatrice : affichage et copie', () => {
  expect(formatNumber(1234567.5)).toBe('1 234 567,5')
  expect(formatNumber(-0.25)).toBe('-0,25')
  expect(formatNumber(1.5e21)).toBe('1,5e+21')
  expect(rawNumber(1234.5)).toBe('1234,5')
  expect(value(rawNumber(1.5e21) + ' × 2')).toBe(3e21)
})
