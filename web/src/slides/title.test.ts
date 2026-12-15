import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildCoverContent, COVER_AUX_WORD_BUDGET, parseLessonTitle } from './title.js'

const w = (t?: string) => (t ? t.trim().split(/\s+/).filter(Boolean).length : 0)

/* --------------------------------------------------- decomposicao do titulo */

test('decompoe nome, subtitulo e parte', () => {
  const out = parseLessonTitle('Crônica: os olhares do cotidiano — Parte 1')
  assert.equal(out.title, 'Crônica')
  assert.equal(out.subtitle, 'Os olhares do cotidiano')
  assert.equal(out.part, 'PARTE 1')
})

test('aceita hifen simples e parenteses como marcador de parte', () => {
  assert.equal(parseLessonTitle('Crônica: os olhares - Parte 2').part, 'PARTE 2')
  assert.equal(parseLessonTitle('Crônica: os olhares (Parte 3)').part, 'PARTE 3')
  assert.equal(parseLessonTitle('Álgebra — Módulo II').part, 'MÓDULO II')
  assert.equal(parseLessonTitle('Rotina de estudos — Aula 4').part, 'AULA 4')
})

test('usa travessao como separador de subtitulo quando nao ha dois-pontos', () => {
  const out = parseLessonTitle('Crônica — os olhares do cotidiano')
  assert.equal(out.title, 'Crônica')
  assert.equal(out.subtitle, 'Os olhares do cotidiano')
})

test('titulo simples permanece intacto', () => {
  const out = parseLessonTitle('Introdução ao Marketing Digital')
  assert.equal(out.title, 'Introdução ao Marketing Digital')
  assert.equal(out.subtitle, undefined)
  assert.equal(out.part, undefined)
})

test('parte sozinha nao rouba o titulo', () => {
  const out = parseLessonTitle('Crônica — Parte 1')
  assert.equal(out.title, 'Crônica')
  assert.equal(out.subtitle, undefined)
  assert.equal(out.part, 'PARTE 1')
})

test('titulo vazio nao quebra', () => {
  assert.equal(parseLessonTitle('').title, '')
  assert.equal(parseLessonTitle('   ').title, '')
})

/* -------------------------------------------------------- conteudo da capa */

test('a capa monta eyebrow, titulo, subtitulo e parte', () => {
  const cover = buildCoverContent({
    title: 'Crônica: os olhares do cotidiano — Parte 1',
    lessonTitle: 'Crônica: os olhares do cotidiano — Parte 1',
    eyebrow: 'Língua Portuguesa · 3ª série',
  })
  assert.equal(cover.eyebrow, 'Língua Portuguesa · 3ª série')
  assert.equal(cover.title, 'Crônica')
  assert.equal(cover.subtitle, 'Os olhares do cotidiano')
  assert.equal(cover.part, 'PARTE 1')
})

test('descarta subtitulo que e uma frase, nao um subtitulo', () => {
  const cover = buildCoverContent({
    title: 'Crônica',
    lessonTitle: 'Crônica',
    subtitle: 'Nesta aula vamos entender como o cronista observa o cotidiano e transforma isso em texto.',
  })
  assert.equal(cover.subtitle, undefined)
})

test('descarta subtitulo que e o publico-alvo', () => {
  const cover = buildCoverContent({
    title: 'Crônica',
    lessonTitle: 'Crônica',
    subtitle: 'Para alunos da 3ª série do ensino médio de escolas públicas',
  })
  assert.equal(cover.subtitle, undefined)
})

test('respeita o orcamento de palavras auxiliares', () => {
  const cover = buildCoverContent({
    title: 'Crônica: os olhares do cotidiano — Parte 1',
    lessonTitle: 'Crônica: os olhares do cotidiano — Parte 1',
    eyebrow: 'Língua Portuguesa · 3ª série',
    presenter: 'Professor Convidado',
  })
  const aux = w(cover.eyebrow) + w(cover.subtitle) + w(cover.part) + w(cover.presenter)
  assert.ok(aux <= COVER_AUX_WORD_BUDGET, `orcamento estourado: ${aux}`)
})

test('eyebrow longo demais e descartado', () => {
  const cover = buildCoverContent({
    title: 'Crônica',
    lessonTitle: 'Crônica',
    eyebrow: 'Uma aula sobre o gênero textual crônica para o ensino médio',
  })
  assert.equal(cover.eyebrow, undefined)
})

test('nenhum texto da capa vira paragrafo', () => {
  const cover = buildCoverContent({
    title: 'Crônica: os olhares do cotidiano — Parte 1',
    lessonTitle: 'Crônica: os olhares do cotidiano — Parte 1',
    eyebrow: 'Língua Portuguesa · 3ª série',
  })
  for (const text of [cover.eyebrow, cover.subtitle, cover.part, cover.presenter]) {
    if (!text) continue
    assert.ok(w(text) <= 8, `texto longo demais na capa: ${text}`)
    assert.ok(!/[.!?]$/.test(text), `texto da capa parece frase: ${text}`)
  }
})

test('subtitulo explicito e curto tem prioridade sobre o do titulo', () => {
  const cover = buildCoverContent({
    title: 'Crônica: os olhares do cotidiano',
    lessonTitle: 'Crônica: os olhares do cotidiano',
    subtitle: 'O gênero do dia a dia',
  })
  assert.equal(cover.subtitle, 'O gênero do dia a dia')
})
