import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCues, chunkNarration, cuesForScene, toSrt, toVtt } from './captions.js'
import type { TimelineEntry } from './timeline.js'

const entry = (start: number, audio: number): TimelineEntry => ({
  id: 's',
  order: 0,
  audioSec: audio,
  visualSec: audio + 0.2,
  startSec: start,
  endSec: start + audio + 0.2,
  chapterId: null,
  chapterTitle: null,
})

test('as legendas ficam dentro do trecho falado da cena', () => {
  const cues = cuesForScene('Uma frase. Outra frase um pouco maior aqui. E a terceira.', entry(10, 12), 1)
  assert.ok(cues.length >= 2)
  assert.ok(cues[0].start >= 10)
  assert.ok(cues[cues.length - 1].end <= 22.001, 'a última legenda não pode invadir a pausa')
})

test('as legendas não se sobrepõem', () => {
  const cues = cuesForScene('Primeira. Segunda. Terceira. Quarta. Quinta frase final.', entry(0, 20), 1)
  for (let i = 1; i < cues.length; i++) {
    assert.ok(cues[i].start >= cues[i - 1].end - 1e-6, `bloco ${i} sobrepõe o anterior`)
  }
})

test('quebra textos longos em blocos legíveis', () => {
  const long = 'Esta é uma frase bastante longa que precisa ser dividida em blocos, porque senão ela não caberia na tela em duas linhas de legenda confortáveis para leitura.'
  const chunks = chunkNarration(long)
  assert.ok(chunks.length > 1)
  for (const chunk of chunks) assert.ok(chunk.length <= 84, `bloco longo demais: ${chunk.length}`)
})

test('cada bloco tem no máximo duas linhas', () => {
  const cues = cuesForScene(
    'Esta é uma frase bastante longa que deve ser quebrada em linhas curtas o suficiente para caber na tela do vídeo.',
    entry(0, 14),
    1,
  )
  for (const cue of cues) assert.ok(cue.lines.length <= 2)
})

test('cena sem áudio não gera legenda', () => {
  assert.deepEqual(cuesForScene('Texto qualquer.', entry(0, 0), 1), [])
  assert.deepEqual(cuesForScene('', entry(0, 10), 1), [])
})

test('a numeração é contínua entre cenas', () => {
  const cues = buildCues([
    { narration: 'Uma. Duas.', entry: { ...entry(0, 6), id: 'a' } },
    { narration: 'Tres. Quatro.', entry: { ...entry(6.2, 6), id: 'b' } },
  ])
  assert.deepEqual(cues.map((c) => c.index), cues.map((_, i) => i + 1))
})

test('o SRT tem o formato esperado', () => {
  const srt = toSrt([{ index: 1, start: 0, end: 2.5, lines: ['Olá mundo'] }])
  assert.equal(srt, '1\n00:00:00,000 --> 00:00:02,500\nOlá mundo\n')
})

test('o VTT começa com o cabeçalho WEBVTT e usa ponto', () => {
  const vtt = toVtt([{ index: 1, start: 61.25, end: 63, lines: ['Linha'] }])
  assert.ok(vtt.startsWith('WEBVTT'))
  assert.ok(vtt.includes('00:01:01.250 --> 00:01:03.000'))
})

test('as duas linhas do bloco ficam equilibradas', () => {
  const cues = cuesForScene(
    'Se você está começando agora no marketing digital hoje mesmo.',
    entry(0, 6),
    1,
  )
  const twoLine = cues.filter((c) => c.lines.length === 2)
  for (const cue of twoLine) {
    const diff = Math.abs(cue.lines[0].length - cue.lines[1].length)
    assert.ok(diff <= 18, `linhas desequilibradas (${cue.lines[0].length}/${cue.lines[1].length})`)
  }
})

test('nenhuma palavra é perdida na quebra de linha', () => {
  const text = 'Marketing digital é o conjunto de estratégias usadas para promover produtos e serviços online.'
  const cues = cuesForScene(text, entry(0, 12), 1)
  const rebuilt = cues.flatMap((c) => c.lines).join(' ').replace(/\s+/g, ' ').trim()
  assert.equal(rebuilt, text)
})
