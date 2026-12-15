import assert from 'node:assert/strict'
import { test } from 'node:test'
import { formatClock, formatTimecode, gainForTarget, parseEncodeTime, writeConcatList } from './ffmpeg.js'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

test('lê a posição do encoder na saída do ffmpeg', () => {
  assert.equal(parseEncodeTime('frame= 120 fps=30 q=22.0 size=1kB time=00:01:23.45 bitrate=1.0kbits/s'), 83.45)
  assert.equal(parseEncodeTime('time=01:00:00.000'), 3600)
})

test('usa a última posição quando o chunk traz várias', () => {
  assert.equal(parseEncodeTime('time=00:00:01.00 x time=00:00:09.50'), 9.5)
})

test('devolve null quando não há posição no chunk', () => {
  assert.equal(parseEncodeTime('Stream mapping: ...'), null)
  assert.equal(parseEncodeTime(''), null)
})

test('ganho estático normaliza o nível sem estourar', () => {
  assert.equal(gainForTarget({ meanDb: -25, maxDb: -8 }, -19), 6)
  // limitado pelo teto para não clipar
  assert.equal(gainForTarget({ meanDb: -25, maxDb: -2 }, -19, -1.5), 0.5)
  // silêncio não é amplificado
  assert.equal(gainForTarget({ meanDb: -91, maxDb: -85 }), 0)
  assert.equal(gainForTarget({ meanDb: null, maxDb: null }), 0)
})

test('o ganho é limitado a 12 dB para não amplificar ruído', () => {
  assert.equal(gainForTarget({ meanDb: -60, maxDb: -50 }, -19), 12)
})

test('timecode SRT usa vírgula e VTT usa ponto', () => {
  assert.equal(formatTimecode(83.45, true), '00:01:23,450')
  assert.equal(formatTimecode(83.45), '00:01:23.450')
  assert.equal(formatTimecode(0, true), '00:00:00,000')
})

test('relógio curto omite a hora quando não é necessária', () => {
  assert.equal(formatClock(95), '1:35')
  assert.equal(formatClock(3725), '1:02:05')
})

test('a lista de concat usa barras normais e escapa aspas', async () => {
  const dir = await fsp.mkdtemp(path.join(os.tmpdir(), 'concat-'))
  try {
    const listPath = path.join(dir, 'list.txt')
    await writeConcatList([path.join(dir, "a'b.mp4"), path.join(dir, 'c.mp4')], listPath)
    const body = await fsp.readFile(listPath, 'utf8')
    // Separators must be forward slashes; the only backslash allowed is the
    // one that escapes a literal quote.
    assert.ok(!/[A-Za-z]:\\/.test(body), 'separador de caminho ficou como barra invertida')
    assert.ok(body.includes(dir.replace(/\\/g, '/')), 'o diretório deve aparecer com barras normais')
    assert.ok(body.includes("'\\''"), 'aspas simples precisam ser escapadas')
    assert.equal(body.trim().split('\n').length, 2)
  } finally {
    await fsp.rm(dir, { recursive: true, force: true })
  }
})
