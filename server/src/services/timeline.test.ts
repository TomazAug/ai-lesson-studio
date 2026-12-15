import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildTimeline, timelineComplete } from './timeline.js'

const scene = (id: string, order: number, durationSec: number | null, chapterTitle?: string) => ({
  id,
  order,
  durationSec,
  chapterId: chapterTitle ? `chap-${chapterTitle}` : null,
  chapterTitle: chapterTitle ?? null,
})

test('encadeia as cenas a partir da duração real do áudio', () => {
  const t = buildTimeline([scene('a', 0, 8.42), scene('b', 1, 12.29), scene('c', 2, 13.84)], 0)
  assert.equal(t.entries[0].startSec, 0)
  assert.equal(t.entries[0].endSec, 8.42)
  assert.equal(t.entries[1].startSec, 8.42)
  assert.equal(t.entries[1].endSec, 20.71)
  assert.equal(t.entries[2].endSec, 34.55)
  assert.equal(t.totalSec, 34.55)
})

test('a pausa entre cenas entra na duração visual, não na falada', () => {
  const t = buildTimeline([scene('a', 0, 10), scene('b', 1, 10)], 0.2)
  assert.equal(t.entries[0].audioSec, 10)
  assert.equal(t.entries[0].visualSec, 10.2)
  assert.equal(t.entries[1].startSec, 10.2)
  assert.equal(t.totalSec, 20.4)
})

test('ordena pelas posições mesmo com entrada fora de ordem', () => {
  const t = buildTimeline([scene('c', 2, 5), scene('a', 0, 5), scene('b', 1, 5)], 0)
  assert.deepEqual(t.entries.map((e) => e.id), ['a', 'b', 'c'])
})

test('quantiza para frames inteiros para não acumular drift', () => {
  const fps = 30
  const t = buildTimeline([scene('a', 0, 8.4137), scene('b', 1, 9.9992)], 0.18, fps)
  for (const entry of t.entries) {
    const frames = entry.visualSec * fps
    assert.ok(Math.abs(frames - Math.round(frames)) < 1e-6, `${entry.id} não está alinhada ao frame`)
  }
  assert.equal(t.entries[1].startSec, t.entries[0].endSec)
})

test('cenas sem áudio ficam com duração zero e não avançam o cursor', () => {
  const t = buildTimeline([scene('a', 0, 10), scene('b', 1, null), scene('c', 2, 5)], 0)
  assert.equal(t.entries[1].visualSec, 0)
  assert.equal(t.entries[2].startSec, 10)
  assert.equal(timelineComplete(t), false)
})

test('capítulos recebem o início da primeira cena que os contém', () => {
  const t = buildTimeline(
    [
      scene('a', 0, 10, 'Introdução'),
      scene('b', 1, 10, 'Introdução'),
      scene('c', 2, 20, 'Como acumular'),
      scene('d', 3, 5, 'Como acumular'),
    ],
    0,
  )
  assert.deepEqual(
    t.chapters.map((c) => ({ title: c.title, start: c.start })),
    [
      { title: 'Introdução', start: 0 },
      { title: 'Como acumular', start: 20 },
    ],
  )
})

test('timeline vazia é segura', () => {
  const t = buildTimeline([], 0.2)
  assert.equal(t.totalSec, 0)
  assert.equal(timelineComplete(t), false)
})
