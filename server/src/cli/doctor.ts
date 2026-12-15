import { config, redact } from '../config.js'
import { ffmpegStatus } from '../lib/ffmpeg.js'
import { fishStatus, getCredit } from '../services/fish.js'
import { llmStatus } from '../services/llm/index.js'
import { slidesRendererStatus } from '../services/slides.js'

const ok = (v: boolean) => (v ? 'OK  ' : 'FALTA')

async function main() {
  console.log('AI Lesson Studio — diagnostico\n')

  const ff = await ffmpegStatus()
  console.log(`[${ok(Boolean(ff.ffmpeg.path))}] ffmpeg   ${ff.ffmpeg.path ?? '(nao encontrado)'}`)
  console.log(`[${ok(Boolean(ff.ffprobe.path))}] ffprobe  ${ff.ffprobe.path ?? '(nao encontrado)'}`)

  const slides = await slidesRendererStatus()
  console.log(`[${ok(slides.available)}] chromium ${slides.executablePath ?? '(rode: npx playwright install chromium)'}`)
  console.log(`        pagina de render: ${slides.origin}/render`)

  const fish = fishStatus()
  console.log(`[${ok(fish.configured)}] fish     ${fish.configured ? redact(config.fish.apiKey) : '(defina FISH_API_KEY no .env)'}`)
  console.log(`        modelo: ${fish.model} ${fish.isFreeModel ? '(gratuito)' : '(PAGO — exige FISH_ALLOW_PAID_MODEL=true)'}`)
  if (fish.configured) {
    const credit = await getCredit()
    console.log(`        credito: ${credit === null ? 'indisponivel' : credit}`)
  }

  const llm = llmStatus()
  console.log(`[${ok(llm.configured)}] llm      ${llm.configured ? `${llm.provider} (${llm.model})` : 'nenhum — sera usado o modo heuristico'}`)

  console.log(`\nstorage: ${config.storageDir}`)
  console.log(`renders simultaneos: ${config.render.concurrency}`)

  const blocking = !ff.ffmpeg.path || !ff.ffprobe.path || !slides.available
  console.log(
    blocking
      ? '\nHa dependencias faltando para gerar video.'
      : '\nTudo pronto para gerar aulas' + (fish.configured ? '.' : ' (falta apenas a FISH_API_KEY para a narracao).'),
  )
  // Set the code and let the loop drain: calling process.exit() here races with
  // the still-closing child-process handles and crashes libuv on Windows.
  process.exitCode = blocking ? 1 : 0
}

main().catch((err) => {
  console.error(`\nFalha no diagnostico: ${(err as Error).message}`)
  process.exitCode = 1
})
