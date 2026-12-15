/**
 * Smoke test for the Fish Audio integration, one step at a time, so a failure
 * points at exactly which call broke.
 *
 *   node scripts/fish-check.mjs [--keep]
 *
 * Creates a voice clone, synthesizes a sample, and removes both again unless
 * --keep is passed. Uses the free model, so it should not consume credit.
 */
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
import { createClient } from './lib/client.mjs'

const API = process.env.E2E_API ?? 'http://127.0.0.1:8797'
const KEEP = process.argv.includes('--keep')

const requireFromRoot = createRequire(path.join(ROOT, 'package.json'))
const ffprobe = (() => {
  try {
    return requireFromRoot('ffprobe-static').path
  } catch {
    return 'ffprobe'
  }
})()

let failures = 0
const check = (label, ok, detail = '') => {
  console.log(`${ok ? '  PASS' : '  FAIL'}  ${label}${detail ? ` — ${detail}` : ''}`)
  if (!ok) failures++
}
const step = (n, label) => console.log(`\n[${n}] ${label}`)

let client
async function call(pathname, init = {}) {
  return client.raw(pathname, init)
}

function probe(file) {
  const out = spawnSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], {
    encoding: 'utf8',
  })
  if (out.status !== 0) throw new Error(`ffprobe falhou: ${out.stderr}`)
  return JSON.parse(out.stdout)
}

async function makeVoiceSample() {
  const out = path.join(os.tmpdir(), `fish-check-${Date.now()}.wav`)
  const text =
    'Ola, esta e uma amostra de voz gravada apenas para testar a integracao com o servico de sintese. ' +
    'Falo de forma clara e pausada para servir de referencia.'
  await new Promise((resolve, reject) => {
    const script =
      'Add-Type -AssemblyName System.Speech; $s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
      `$s.SetOutputToWaveFile('${out}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose();`
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true })
    child.on('error', reject)
    child.on('close', (c) => (c === 0 ? resolve() : reject(new Error(`sapi ${c}`))))
    child.stdin.end(text)
  })
  return out
}

async function main() {
  client = await createClient(API)
  console.log('=== Verificacao da integracao com o Fish Audio ===')
  console.log(`API: ${API}\n`)

  step(1, 'Configuracao')
  const status = await call('/api/status')
  if (!status.ok) throw new Error('a API nao respondeu; rode "npm run dev"')
  const fish = status.data.fish
  check('chave configurada', fish.configured, fish.keyPreview ?? '')
  check('modelo gratuito', fish.isFreeModel, fish.model)
  check('modo mock desligado', fish.mock === false)
  if (!fish.configured) {
    console.log('\nDefina FISH_API_KEY no .env e reinicie o servidor.')
    process.exitCode = 1
    return
  }

  step(2, 'Credito da conta')
  const credit = await call('/api/fish/credit')
  console.log(`  credito reportado: ${credit.data?.credit ?? 'indisponivel'}`)
  console.log('  (o modelo gratuito nao deve consumir credito)')

  step(3, 'Criando o clone de voz (chamada real ao Fish)')
  const samplePath = await makeVoiceSample()
  const info = probe(samplePath)
  console.log(`  amostra local: ${Number(info.format.duration).toFixed(1)}s`)

  const form = new FormData()
  form.append('name', 'Verificacao Fish')
  form.append('consent', 'true')
  form.append('audio', new Blob([await fsp.readFile(samplePath)], { type: 'audio/wav' }), 'voz.wav')
  const created = await call('/api/voices', { method: 'POST', body: form })
  await fsp.rm(samplePath, { force: true })

  if (!created.ok) {
    check('voz criada', false, `HTTP ${created.status}: ${created.data?.error}`)
    console.log('\nA chamada ao Fish falhou. Detalhe acima.')
    process.exitCode = 1
    return
  }
  const voice = created.data.voice
  check('voz criada', Boolean(voice.id))
  check('clone pronto no Fish', voice.status === 'ready', `status=${voice.status}${voice.error ? ` erro=${voice.error}` : ''}`)
  check('reference_id persistido', Boolean(voice.referenceId), voice.referenceId ?? '(nenhum)')
  check('visibilidade privada', voice.visibility === 'private')
  check('consentimento registrado', Boolean(voice.consentAt))

  if (voice.status !== 'ready') {
    console.log(`\nO clone nao ficou pronto: ${voice.error ?? 'sem detalhe'}`)
    process.exitCode = 1
    return
  }

  step(4, 'Sintetizando com a voz clonada (chamada real ao Fish)')
  const started = Date.now()
  const tested = await call(`/api/voices/${voice.id}/test`, {
    method: 'POST',
    body: JSON.stringify({ text: 'Este e um teste da minha voz para as proximas aulas.' }),
  })
  if (!tested.ok) {
    check('TTS respondeu', false, `HTTP ${tested.status}: ${tested.data?.error}`)
    if (!KEEP) await call(`/api/voices/${voice.id}?force=true`, { method: 'DELETE' })
    process.exitCode = 1
    return
  }
  check('TTS respondeu', true, `${((Date.now() - started) / 1000).toFixed(1)}s`)

  const sampleUrl = tested.data.voice.sampleUrl
  check('amostra salva', Boolean(sampleUrl), sampleUrl ?? '')
  if (sampleUrl) {
    const rel = decodeURIComponent(sampleUrl.replace(/^\/files\//, ''))
    const abs = path.join(ROOT, 'storage', rel)
    const audio = probe(abs)
    const dur = Number(audio.format.duration)
    const stream = audio.streams.find((s) => s.codec_type === 'audio')
    check('audio real gerado', dur > 1, `${dur.toFixed(2)}s, ${stream?.codec_name}, ${(Number(audio.format.size) / 1024).toFixed(0)} KB`)
    check('duracao plausivel para a frase', dur > 1.5 && dur < 12, `${dur.toFixed(2)}s`)
    console.log(`  ouvir: ${abs}`)
  }

  if (!KEEP) {
    step(5, 'Removendo o clone de teste')
    const removed = await call(`/api/voices/${voice.id}?force=true`, { method: 'DELETE' })
    check('clone removido do Fish e do disco', removed.ok)
  } else {
    console.log(`\nClone mantido: ${voice.id} (${voice.referenceId})`)
  }

  console.log(
    failures === 0
      ? '\nIntegracao com o Fish Audio funcionando de ponta a ponta.'
      : `\n${failures} verificacao(oes) FALHARAM.`,
  )
  process.exitCode = failures === 0 ? 0 : 1
}

main().catch((err) => {
  console.error(`\nERRO: ${err.message}`)
  process.exitCode = 1
})
