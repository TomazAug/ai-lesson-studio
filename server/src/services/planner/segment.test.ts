import assert from 'node:assert/strict'
import { test } from 'node:test'
import { countWords, scriptStats, segmentSentences, splitIntoSentences } from './segment.js'

test('divide frases simples', () => {
  const out = splitIntoSentences('Isto é uma frase. Esta é outra! E a terceira?')
  assert.deepEqual(out, ['Isto é uma frase.', 'Esta é outra!', 'E a terceira?'])
})

test('não quebra em números decimais nem em milhares', () => {
  const out = splitIntoSentences('O programa custa 1.500 reais. A taxa é de 3.5 por cento.')
  assert.equal(out.length, 2)
  assert.ok(out[0].includes('1.500'))
  assert.ok(out[1].includes('3.5'))
})

test('não quebra em abreviações comuns', () => {
  const out = splitIntoSentences('O Sr. Silva chegou cedo. Depois saiu.')
  assert.equal(out.length, 2)
  assert.equal(out[0], 'O Sr. Silva chegou cedo.')
})

test('mantém reticências como uma única frase', () => {
  const out = splitIntoSentences('Ele pensou… depois desistiu. Fim.')
  assert.equal(out.length, 2)
})

test('a concatenação das frases preserva o conteúdo', () => {
  const script = 'Primeira ideia aqui. Segunda ideia ali! Terceira ideia acolá?'
  const joined = segmentSentences(script).map((s) => s.text).join(' ')
  assert.equal(joined, script)
})

test('detecta itens de lista e títulos', () => {
  const script = ['Como acumular', '', 'Existem tres formas principais.', '', '- Cartão de crédito', '- Voos', '- Promoções'].join('\n')
  const sentences = segmentSentences(script)
  assert.equal(sentences[0].isHeading, true)
  const listItems = sentences.filter((s) => s.isListItem)
  assert.equal(listItems.length, 3)
  assert.equal(listItems[0].text, 'Cartão de crédito')
})

test('marca os parágrafos em sequência', () => {
  const sentences = segmentSentences('Um. Dois.\n\nTres. Quatro.\n\nCinco.')
  assert.equal(sentences[0].paragraph, 0)
  assert.equal(sentences[2].paragraph, 1)
  assert.equal(sentences[4].paragraph, 2)
})

test('contagem de palavras ignora pontuação', () => {
  assert.equal(countWords('Olá, mundo! Tudo bem?'), 4)
  assert.equal(countWords('   '), 0)
})

test('estatísticas do roteiro estimam duração e cenas', () => {
  const script = Array.from({ length: 30 }, () => 'Uma frase com exatamente sete palavras aqui.').join(' ')
  const stats = scriptStats(script, 150)
  assert.equal(stats.words, 210)
  assert.ok(stats.estimatedSeconds > 80 && stats.estimatedSeconds < 86)
  assert.ok(stats.estimatedScenes >= 3)
})

test('roteiro vazio não quebra', () => {
  const stats = scriptStats('', 150)
  assert.equal(stats.words, 0)
  assert.equal(stats.estimatedScenes, 0)
  assert.deepEqual(segmentSentences(''), [])
})
