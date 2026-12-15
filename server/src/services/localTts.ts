import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { randomUUID } from 'node:crypto'
import { spawn } from 'node:child_process'
import { run } from '../lib/ffmpeg.js'
import { ffmpeg } from '../lib/ffmpeg.js'
import { createLogger } from '../lib/logger.js'
import type { SpeechRate } from '../types/lesson.js'

const log = createLogger('tts-local')

/**
 * Offline narration stub for development and end-to-end testing.
 *
 * Enabled with FISH_MOCK=true. It uses the OS speech engine so the pipeline
 * gets real speech with realistic durations without spending Fish Audio
 * credits or requiring an API key. It is NOT a voice clone and must never be
 * used for a real lesson — the caller labels every request accordingly.
 */
export async function synthesizeLocal(text: string, rate: SpeechRate = 'natural'): Promise<Buffer> {
  const tmp = path.join(os.tmpdir(), `lesson-tts-${randomUUID()}.wav`)
  try {
    if (process.platform === 'win32') {
      await windowsSapi(text, tmp, rate)
    } else if (process.platform === 'darwin') {
      await macSay(text, tmp, rate)
    } else {
      await toneFallback(text, tmp, rate)
    }
    const buffer = await fsp.readFile(tmp)
    if (buffer.length < 1024) throw new Error('saida vazia')
    return buffer
  } catch (err) {
    log.warn(`motor local falhou (${(err as Error).message}); usando tom sintetico`)
    await toneFallback(text, tmp, rate)
    return fsp.readFile(tmp)
  } finally {
    await fsp.rm(tmp, { force: true }).catch(() => {})
  }
}

const RATE_MAP: Record<SpeechRate, number> = { lenta: -2, natural: 0, rapida: 2 }

async function windowsSapi(text: string, out: string, rate: SpeechRate) {
  const script = [
    'Add-Type -AssemblyName System.Speech;',
    '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer;',
    `$s.Rate = ${RATE_MAP[rate]};`,
    `$s.SetOutputToWaveFile([Console]::In.ReadLine());`,
    '$t = [Console]::In.ReadToEnd();',
    '$s.Speak($t);',
    '$s.Dispose();',
  ].join(' ')

  await new Promise<void>((resolve, reject) => {
    const child = spawn(
      'powershell.exe',
      ['-NoProfile', '-NonInteractive', '-Command', script],
      { windowsHide: true },
    )
    let stderr = ''
    child.stderr?.on('data', (d: Buffer) => { stderr += d.toString() })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(stderr.slice(0, 300) || `code ${code}`))))
    child.stdin.write(`${out}\n`)
    child.stdin.write(text.replace(/\r?\n/g, ' '))
    child.stdin.end()
  })
}

async function macSay(text: string, out: string, rate: SpeechRate) {
  const wpm = rate === 'lenta' ? 160 : rate === 'rapida' ? 220 : 190
  const aiff = out.replace(/\.wav$/, '.aiff')
  await run('say', ['-r', String(wpm), '-o', aiff, text])
  await ffmpeg(['-i', aiff, '-ar', '44100', '-ac', '1', out])
  await fsp.rm(aiff, { force: true }).catch(() => {})
}

/** Last resort: silence of a realistic length so timings stay meaningful. */
async function toneFallback(text: string, out: string, rate: SpeechRate) {
  const words = text.trim().split(/\s+/).filter(Boolean).length
  const wpm = rate === 'lenta' ? 130 : rate === 'rapida' ? 175 : 150
  const seconds = Math.max(1.2, (words / wpm) * 60)
  await ffmpeg([
    '-f', 'lavfi',
    '-i', `anullsrc=channel_layout=mono:sample_rate=44100`,
    '-t', seconds.toFixed(3),
    '-c:a', 'pcm_s16le',
    out,
  ])
}
