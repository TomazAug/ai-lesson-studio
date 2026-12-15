/**
 * Verifies that cancelling a generation stops the pipeline and leaves no
 * orphan FFmpeg process behind (requisito 85).
 *
 *   node scripts/cancel-check.mjs
 */
import { execSync } from 'node:child_process'
import { spawn } from 'node:child_process'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'

import { createClient } from './lib/client.mjs'

const API = process.env.E2E_API ?? 'http://127.0.0.1:8797'

let client
async function call(pathname, init = {}) {
  return client.call(pathname, init)
}

function ffmpegCount() {
  if (process.platform !== 'win32') {
    try {
      return execSync('pgrep -c ffmpeg', { encoding: 'utf8' }).trim()
    } catch {
      return 0
    }
  }
  try {
    const out = execSync('tasklist /FI "IMAGENAME eq ffmpeg.exe" /NH', { encoding: 'utf8' })
    return (out.match(/ffmpeg\.exe/g) ?? []).length
  } catch {
    return 0
  }
}

async function makeVoiceSample() {
  const out = path.join(os.tmpdir(), `cancel-voice-${Date.now()}.wav`)
  await new Promise((resolve, reject) => {
    const script =
      'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
      `$s.SetOutputToWaveFile('${out}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose();`
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true })
    child.on('error', reject)
    child.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`sapi ${c}`))))
    child.stdin.end(
      'Esta e uma amostra de voz usada apenas para testar o cancelamento da geracao de uma aula em video.',
    )
  })
  return out
}

const SCRIPT = Array.from(
  { length: 14 },
  (_, i) =>
    `Este e o paragrafo numero ${i + 1} da aula de teste. Ele existe para que a geracao demore o suficiente ` +
    `para que o cancelamento aconteca no meio do processo, e nao antes dele comecar de verdade.`,
).join('\n\n')

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}

async function main() {
  client = await createClient(API)
  const before = ffmpegCount()
  console.log(`ffmpeg em execucao antes: ${before}`)

  const samplePath = await makeVoiceSample()
  const form = new FormData()
  form.append('name', 'Voz de teste (cancelamento)')
  form.append('consent', 'true')
  form.append('audio', new Blob([await fsp.readFile(samplePath)], { type: 'audio/wav' }), 'voz.wav')
  const { voice } = await call('/api/voices', { method: 'POST', body: form })
  await fsp.rm(samplePath, { force: true })

  const { lesson } = await call('/api/lessons', {
    method: 'POST',
    body: JSON.stringify({ title: 'Teste de cancelamento', script: SCRIPT, voiceId: voice.id }),
  })

  await call(`/api/lessons/${lesson.id}/generate`, { method: 'POST', body: JSON.stringify({ replan: true }) })
  console.log('geracao iniciada; aguardando entrar na renderizacao...')

  let reachedRender = false
  for (let i = 0; i < 240; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    const { lesson: cur } = await call(`/api/lessons/${lesson.id}`)
    const stage = cur.progress?.stage
    if (stage === 'rendering') {
      reachedRender = true
      break
    }
    if (cur.status === 'ready' || cur.status === 'error') break
  }
  check('a geracao chegou na etapa de render', reachedRender)

  const during = ffmpegCount()
  console.log(`ffmpeg durante o render: ${during}`)

  const { cancelled } = await call(`/api/lessons/${lesson.id}/cancel`, { method: 'POST', body: JSON.stringify({}) })
  check('o cancelamento foi aceito', cancelled === true)

  await new Promise((r) => setTimeout(r, 4000))
  const after = ffmpegCount()
  console.log(`ffmpeg depois do cancelamento: ${after}`)
  check('nenhum processo ffmpeg orfao', after <= before, `antes=${before} depois=${after}`)

  const { lesson: final } = await call(`/api/lessons/${lesson.id}`)
  check('a aula voltou para rascunho', final.status === 'draft', `status=${final.status}`)
  check('a aula nao ficou marcada como em execucao', final.isRunning === false)
  const keptAudio = final.scenes.filter((s) => s.audioReady).length
  check('o que ja tinha sido gerado foi preservado', keptAudio > 0, `${keptAudio} cena(s) com audio`)

  await call(`/api/lessons/${lesson.id}`, { method: 'DELETE' })
  await call(`/api/voices/${voice.id}?force=true`, { method: 'DELETE' })

  console.log(failures ? `\n${failures} verificacao(oes) FALHARAM.` : '\nTODAS as verificacoes passaram.')
  process.exit(failures ? 1 : 0)
}

main().catch((err) => {
  console.error(`ERRO: ${err.message}`)
  process.exit(1)
})
