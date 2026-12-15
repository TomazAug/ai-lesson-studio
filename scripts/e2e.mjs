/**
 * End-to-end exercise of the whole pipeline against a running dev stack.
 *
 *   node scripts/e2e.mjs [--long] [--keep]
 *
 * Creates a voice, creates a lesson, generates it, and verifies the produced
 * MP4/MP3/SRT/thumbnail with ffprobe. Requires the API (8797) and the web dev
 * server (5173) to be running.
 */
import fs from 'node:fs'
import fsp from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import { spawn, spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
import { createClient } from './lib/client.mjs'

const API = process.env.E2E_API ?? 'http://127.0.0.1:8797'
const LONG = process.argv.includes('--long')
const KEEP = process.argv.includes('--keep')

import { createRequire } from 'node:module'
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
  return client.call(pathname, init)
}

function probe(file) {
  const out = spawnSync(ffprobe, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', file], {
    encoding: 'utf8',
  })
  if (out.status !== 0) throw new Error(`ffprobe falhou: ${out.stderr}`)
  return JSON.parse(out.stdout)
}

/** Voice sample generated locally so the test needs no fixture file. */
async function makeVoiceSample() {
  const out = path.join(os.tmpdir(), `e2e-voice-${Date.now()}.wav`)
  const text =
    'Ola, esta e uma amostra de voz gravada apenas para servir de referencia ' +
    'nas aulas em video que eu vou produzir com este sistema. Falo de forma clara e pausada.'
  await new Promise((resolve, reject) => {
    const script =
      'Add-Type -AssemblyName System.Speech; ' +
      '$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; ' +
      `$s.SetOutputToWaveFile('${out}'); $s.Speak([Console]::In.ReadToEnd()); $s.Dispose();`
    const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], { windowsHide: true })
    child.on('error', reject)
    child.on('close', (code) => (code === 0 ? resolve() : reject(new Error(`sapi code ${code}`))))
    child.stdin.end(text)
  })
  return out
}

const SHORT_SCRIPT = `Como medir uma campanha

Se você já publicou conteúdo mas nunca soube dizer se deu certo, esta aula é para você. Vamos partir do zero e chegar até a métrica que realmente importa.

Alcance e engajamento

Uma das maiores confusões de quem começa é acreditar que alcance e engajamento são exatamente a mesma coisa. Na prática, alcance normalmente mede quantas pessoas viram e engajamento fica com quem realmente interagiu. Essa diferença parece pequena, mas muda completamente a leitura do resultado.

Do visitante ao cliente

Primeiro a pessoa visita o site. O formulário transforma essa visita em cadastro. Depois você envia a proposta para a lista de contatos. A partir daí ela passa a ser cliente, e só então a campanha se pagou.

Existem basicamente três grandes fatores que influenciam o resultado de uma campanha: demanda, qualidade da oferta e disponibilidade de orçamento naquele período.

O custo real

Uma campanha alcançou 50.000 pessoas e custou R$ 87 por dia. Por isso vale sempre comparar o retorno antes de decidir aumentar o investimento.

Para finalizar, lembre-se de que métrica sem decisão é só enfeite. Escolha um número principal e acompanhe ele de verdade.`

const LONG_SCRIPT = buildLongScript()

function buildLongScript() {
  const blocks = [
    ['Introdução ao Marketing Digital', `Se você está começando agora no marketing digital, esta aula vai te dar o mapa completo do território. A ideia não é esgotar cada assunto, e sim mostrar como as peças se encaixam. Ao final você vai entender o que é cada canal, para que ele serve e quando faz sentido usá-lo.`],
    ['O que é marketing digital', `Marketing digital é o conjunto de estratégias usadas para promover produtos e serviços através de canais online. A diferença fundamental em relação ao marketing tradicional não é apenas o meio, é a possibilidade de medir quase tudo. Quando você coloca um anúncio em um outdoor, você não sabe quantas pessoas realmente olharam. Quando você coloca um anúncio online, você sabe quantas pessoas viram, quantas clicaram e quantas compraram.

Essa capacidade de medição muda a forma como decisões são tomadas. Em vez de apostar em uma campanha inteira de uma vez, você testa pequeno, mede o resultado e amplia o que funcionou. Esse ciclo de testar, medir e ajustar é o coração do marketing digital.`],
    ['Os principais canais', `Existem quatro grandes grupos de canais que você precisa conhecer. O primeiro é a busca, que envolve tanto o resultado orgânico quanto os anúncios pagos. O segundo são as redes sociais, onde a lógica é de descoberta e relacionamento. O terceiro é o e-mail, que continua sendo o canal com melhor retorno sobre investimento. E o quarto são as parcerias, que incluem afiliados, influenciadores e conteúdo patrocinado.

Cada canal tem um papel diferente na jornada do cliente. A busca captura quem já está procurando uma solução. As redes sociais criam demanda em quem ainda não sabe que tem um problema. O e-mail nutre quem já demonstrou interesse. E as parcerias emprestam a confiança de alguém que a audiência já respeita.

Um erro muito comum de quem começa é tentar estar em todos os canais ao mesmo tempo. O resultado costuma ser presença fraca em todos e forte em nenhum. É melhor dominar um canal antes de abrir o próximo.`],
    ['O funil de vendas', `O funil de vendas é a forma mais simples de organizar o que acontece entre alguém conhecer a sua marca e virar cliente. Ele costuma ser dividido em três etapas. No topo está a atração, onde o objetivo é ser descoberto. No meio está a consideração, onde a pessoa avalia se você resolve o problema dela. E na base está a conversão, onde ela decide comprar.

O que muda entre as etapas não é só o conteúdo, é também a métrica. No topo você mede alcance e visitas. No meio você mede cadastros e engajamento. Na base você mede vendas e receita. Usar a métrica errada para a etapa errada leva a conclusões erradas sobre o que está funcionando.

Imagine uma loja de material esportivo. No topo, ela publica um vídeo sobre como escolher o tênis certo para corrida. No meio, ela oferece um guia comparativo em troca do e-mail. Na base, ela envia um cupom de primeira compra. É o mesmo público em três momentos diferentes de maturidade.`],
    ['Conteúdo e SEO', `Conteúdo é o combustível de praticamente todos os canais. Um bom artigo alimenta a busca orgânica, vira post em rede social, vira assunto de e-mail e ainda serve de argumento de venda. Produzir conteúdo sem pensar nesse reaproveitamento é desperdiçar esforço.

SEO, ou otimização para mecanismos de busca, é o trabalho de fazer esse conteúdo ser encontrado. Ele se apoia em três pilares. O primeiro é técnico, e trata de velocidade, estrutura e indexação. O segundo é o conteúdo em si, que precisa responder de verdade à intenção de quem buscou. O terceiro é a autoridade, construída principalmente por links de outros sites.

O SEO é um investimento de prazo mais longo. Não espere resultado em duas semanas. Mas quando o resultado chega, ele tende a se sustentar sem custo por clique, ao contrário da mídia paga.`],
    ['Mídia paga', `A mídia paga é o caminho mais rápido para gerar tráfego, e também o mais fácil de desperdiçar dinheiro. A lógica é simples: você paga para aparecer. A complexidade está em decidir para quem aparecer, com qual mensagem e a que custo.

Três números controlam quase toda decisão em mídia paga. O custo por clique, que é quanto você paga para trazer uma visita. A taxa de conversão, que é quantas dessas visitas viram clientes. E o ticket médio, que é quanto cada cliente gasta. Se o custo de aquisição ficar acima da margem que você tem no ticket médio, a campanha destrói valor mesmo vendendo muito.

Por isso, antes de aumentar o orçamento de uma campanha, verifique se a conta fecha. Escalar uma campanha que dá prejuízo apenas aumenta o prejuízo.`],
    ['E-mail e automação', `O e-mail é frequentemente subestimado por quem está começando, e isso é um erro. Ele é o único canal em que você realmente é dono da audiência. Se uma rede social muda o algoritmo, o seu alcance cai da noite para o dia. A sua lista de e-mails continua sendo sua.

Automação é o que torna o e-mail escalável. Em vez de escrever para cada pessoa, você define sequências que disparam a partir de comportamentos. Alguém baixou o guia comparativo? Começa uma sequência de três e-mails sobre aquele tema. Alguém abandonou o carrinho? Um lembrete em duas horas e outro no dia seguinte.

A regra aqui é relevância. Automação sem segmentação vira spam disfarçado, e o custo disso é a pessoa deixar de abrir os seus e-mails para sempre.`],
    ['Métricas que importam', `Existe uma armadilha muito comum chamada métrica de vaidade. São números que sobem, dão uma sensação boa e não dizem nada sobre o negócio. Número de seguidores é o exemplo clássico.

As métricas que realmente importam se ligam a dinheiro ou a decisão. Custo de aquisição de cliente diz quanto você gasta para conquistar alguém. Valor do tempo de vida do cliente diz quanto ele traz de volta ao longo do relacionamento. A relação entre esses dois números define se o seu marketing é sustentável.

Um bom hábito é escolher uma única métrica principal por trimestre. Ela dá foco à equipe e evita que todo mundo otimize coisas diferentes ao mesmo tempo.`],
    ['Colocando em prática', `Se você está começando do zero, comece pequeno e sequencial. Defina para quem você fala. Escolha um único canal. Produza conteúdo com constância por noventa dias. Só então avalie e decida se abre um segundo canal.

Marketing digital não é um truque, é um sistema. O resultado vem da soma de decisões pequenas e consistentes, medidas ao longo do tempo. Quem entende isso desde o começo evita a frustração de trocar de estratégia a cada duas semanas.

Na próxima aula vamos aprofundar o primeiro canal do funil e montar um calendário editorial completo. Até lá.`],
  ]
  return blocks.map(([title, body]) => `${title}\n\n${body}`).join('\n\n')
}

async function main() {
  client = await createClient(API)
  console.log('=== AI Lesson Studio — teste end-to-end ===')
  console.log(`API: ${API}`)
  console.log(`Roteiro: ${LONG ? 'longo (~10 min)' : 'curto'}\n`)

  step(1, 'Verificando dependencias do ambiente')
  const status = await call('/api/status')
  check('ffmpeg + ffprobe disponiveis', status.ready.ffmpeg, status.ffmpeg.ffmpeg.path ?? '')
  check('chromium disponivel', status.ready.renderer)
  check('narracao configurada', status.ready.voice, status.fish.mock ? 'MODO MOCK (voz do sistema)' : status.fish.model)
  console.log(`  planejamento: ${status.llm.configured ? `${status.llm.provider} (${status.llm.model})` : 'heuristico (sem LLM)'}`)

  step(2, 'Cadastrando a voz')
  const samplePath = await makeVoiceSample()
  const sampleInfo = probe(samplePath)
  console.log(`  amostra: ${Number(sampleInfo.format.duration).toFixed(1)}s`)
  const form = new FormData()
  form.append('name', 'Voz principal')
  form.append('consent', 'true')
  form.append('audio', new Blob([await fsp.readFile(samplePath)], { type: 'audio/wav' }), 'voz.wav')
  const { voice } = await call('/api/voices', { method: 'POST', body: form })
  check('voz criada e pronta', voice.status === 'ready', `status=${voice.status} ref=${voice.referenceId ?? '-'}`)
  check('consentimento registrado', Boolean(voice.consentAt))
  check('voz e privada', voice.visibility === 'private')
  await fsp.rm(samplePath, { force: true })

  step(3, 'Criando a aula')
  const script = LONG ? LONG_SCRIPT : SHORT_SCRIPT
  const words = script.split(/\s+/).filter(Boolean).length
  console.log(`  roteiro: ${words} palavras`)
  const { lesson: created } = await call('/api/lessons', {
    method: 'POST',
    body: JSON.stringify({
      title: LONG ? 'Introdução ao Marketing Digital' : 'Como medir uma campanha',
      script,
      audience: 'Alunos iniciantes, sem conhecimento técnico',
      contentType: 'aula',
      stylePreset: 'educacional',
      aspect: '16:9',
      voiceId: voice.id,
      captionsEnabled: true,
      captionMode: 'discreta',
    }),
  })
  check('aula criada', Boolean(created.id))
  check('duracao estimada calculada', created.stats.estimatedSeconds > 0, `~${created.stats.estimatedLabel}`)

  step(4, 'Gerando (planejar -> narrar -> slides -> legendas -> video)')
  const started = Date.now()
  await call(`/api/lessons/${created.id}/generate`, { method: 'POST', body: JSON.stringify({ replan: true }) })

  let lesson = created
  let lastStage = ''
  for (let i = 0; i < 1800; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    lesson = (await call(`/api/lessons/${created.id}`)).lesson
    const p = lesson.progress
    if (p && `${p.stage}|${p.audio.done}|${p.slides.done}` !== lastStage) {
      lastStage = `${p.stage}|${p.audio.done}|${p.slides.done}`
      const bits = [`${String(Math.round(p.percent)).padStart(3)}%`, p.label]
      if (p.audio.total) bits.push(`audio ${p.audio.done}/${p.audio.total}`)
      if (p.slides.total) bits.push(`slides ${p.slides.done}/${p.slides.total}`)
      console.log(`  ${bits.join('  ')}`)
    }
    if (lesson.status === 'ready' || lesson.status === 'error') break
  }
  const elapsed = ((Date.now() - started) / 1000).toFixed(1)
  if (lesson.status !== 'ready') {
    check('geracao concluida', false, lesson.error ?? `status=${lesson.status}`)
    console.log(`\n${failures} verificacao(oes) falharam.`)
    process.exit(1)
  }
  console.log(`  concluido em ${elapsed}s`)

  step(5, 'Verificando o planejamento')
  check('gerou multiplas cenas', lesson.scenes.length >= 5, `${lesson.scenes.length} cenas`)
  check('detectou capitulos', lesson.chapters.length >= 2, `${lesson.chapters.length} capitulos`)
  const types = new Set(lesson.scenes.map((s) => s.type))
  check('variou os layouts', types.size >= 3, [...types].join(', '))
  check('primeira cena e abertura', lesson.scenes[0].type === 'opening')
  check('ultima cena e encerramento', lesson.scenes[lesson.scenes.length - 1].type === 'closing')

  const narrated = lesson.scenes.map((s) => s.narration).join(' ')
  const sampleSentences = script
    .split('\n')
    .filter((l) => l.trim().length > 60)
    .slice(0, 6)
    .map((l) => l.trim().split(/(?<=\.)\s/)[0].trim())
  const missing = sampleSentences.filter((s) => !narrated.includes(s.slice(0, Math.min(50, s.length))))
  check('a narracao preserva o roteiro original', missing.length === 0, missing.length ? `faltou: ${missing[0].slice(0, 60)}` : '')

  const tooMuchText = lesson.scenes.filter((s) => {
    const visible = [s.title, s.subtitle, s.highlight, ...(s.bullets ?? [])].filter(Boolean).join(' ')
    return visible.split(/\s+/).filter(Boolean).length > 45
  })
  check('nenhum slide copia o paragrafo inteiro', tooMuchText.length === 0, `${tooMuchText.length} slide(s) acima do limite`)

  step(6, 'Verificando a timeline')
  const gaps = []
  let cursor = 0
  for (const s of [...lesson.scenes].sort((a, b) => a.order - b.order)) {
    if (Math.abs((s.startSec ?? 0) - cursor) > 0.002) gaps.push(`cena ${s.order + 1}`)
    cursor += s.visualDurationSec ?? 0
  }
  check('cenas encadeadas sem buraco', gaps.length === 0, gaps.slice(0, 3).join(', '))
  check('toda cena tem duracao medida', lesson.scenes.every((s) => (s.durationSec ?? 0) > 0))
  check('toda cena tem audio', lesson.scenes.every((s) => s.audioReady))
  check('toda cena tem slide', lesson.scenes.every((s) => s.slideReady))

  step(7, 'Verificando os arquivos gerados')
  // Baixa pela API em vez de ler o disco: assim o mesmo teste vale para uma
  // instancia local e para o deploy, e ainda exercita a rota de download.
  const work = await fsp.mkdtemp(path.join(os.tmpdir(), 'als-e2e-'))
  const grab = async (kind, ext) => {
    const dest = path.join(work, `${kind}.${ext}`)
    try {
      const res = await fetch(`${API}/api/lessons/${created.id}/download/${kind}`, { headers: client.headers() })
      if (!res.ok) return null
      await fsp.writeFile(dest, Buffer.from(await res.arrayBuffer()))
      const size = (await fsp.stat(dest)).size
      return size > 0 ? { path: dest, size } : null
    } catch {
      return null
    }
  }

  const mp4 = await grab('video', 'mp4')
  const mp3 = await grab('audio', 'mp3')
  const jpg = await grab('thumbnail', 'jpg')
  const srt = await grab('captions', 'srt')

  check('MP4 disponivel para download', Boolean(mp4), mp4 ? `${(mp4.size / 1048576).toFixed(1)} MB` : '')
  check('MP3 disponivel para download', Boolean(mp3), mp3 ? `${(mp3.size / 1048576).toFixed(1)} MB` : '')
  check('thumbnail disponivel', Boolean(jpg), jpg ? `${(jpg.size / 1024).toFixed(0)} KB` : '')
  check('SRT disponivel', Boolean(srt), srt ? `${(srt.size / 1024).toFixed(1)} KB` : '')

  const expectedDuration = lesson.scenes.reduce((n, s) => n + (s.visualDurationSec ?? 0), 0)

  if (mp4) {
    const info = probe(mp4.path)
    const v = info.streams.find((s) => s.codec_type === 'video')
    const a = info.streams.find((s) => s.codec_type === 'audio')
    const duration = Number(info.format.duration)
    check('video H.264', v?.codec_name === 'h264', v?.codec_name)
    check('audio AAC', a?.codec_name === 'aac', a?.codec_name)
    check('resolucao 1920x1080', v?.width === 1920 && v?.height === 1080, `${v?.width}x${v?.height}`)
    check('yuv420p (compatibilidade ampla)', v?.pix_fmt === 'yuv420p', v?.pix_fmt)
    check('30 fps', v?.r_frame_rate === '30/1', v?.r_frame_rate)
    check(
      'duracao do MP4 bate com a timeline',
      Math.abs(duration - expectedDuration) < 0.6,
      `mp4=${duration.toFixed(2)}s timeline=${expectedDuration.toFixed(2)}s`,
    )
    console.log(`  tamanho: ${(Number(info.format.size) / 1024 / 1024).toFixed(1)} MB`)
    console.log(`  duracao: ${Math.floor(duration / 60)}:${String(Math.round(duration % 60)).padStart(2, '0')}`)
  }

  if (mp3) {
    const info = probe(mp3.path)
    check('MP3 tem a mesma duracao do video', Math.abs(Number(info.format.duration) - expectedDuration) < 1.0,
      `${Number(info.format.duration).toFixed(2)}s`)
  }

  if (srt) {
    const body = await fsp.readFile(srt.path, 'utf8')
    const blocks = body.trim().split(/\n\n+/)
    check('SRT com blocos', blocks.length >= lesson.scenes.length, `${blocks.length} blocos`)
    check('SRT no formato correto', /^1\r?\n\d{2}:\d{2}:\d{2},\d{3} --> /.test(body.trim()))
  }

  // Um slide por cena, conferido pela URL que a API publica.
  const withSlide = lesson.scenes.filter((s) => s.slideUrl)
  check('um slide por cena', withSlide.length === lesson.scenes.length, `${withSlide.length}/${lesson.scenes.length}`)
  if (withSlide.length) {
    const res = await fetch(`${API}${withSlide[0].slideUrl}`, { headers: client.headers() })
    const buf = res.ok ? Buffer.from(await res.arrayBuffer()) : Buffer.alloc(0)
    const isPng = buf.length > 8 && buf[0] === 0x89 && buf.toString('latin1', 1, 4) === 'PNG'
    check('o slide baixa e e um PNG valido', isPng, `${(buf.length / 1024).toFixed(0)} KB`)
  }

  await fsp.rm(work, { recursive: true, force: true })

  step(8, 'Editando uma cena e regenerando apenas ela')
  const target = lesson.scenes[Math.min(2, lesson.scenes.length - 1)]
  const untouched = lesson.scenes.filter((s) => s.id !== target.id)
  const before = new Map(untouched.map((s) => [s.id, s.durationSec]))
  const beforeDuration = target.durationSec

  await call(`/api/lessons/${created.id}/scenes/${target.id}`, {
    method: 'PATCH',
    body: JSON.stringify({ narration: `${target.narration} Este trecho foi acrescentado durante o teste automatizado.` }),
  })
  await call(`/api/lessons/${created.id}/scenes/${target.id}/regenerate`, {
    method: 'POST',
    body: JSON.stringify({ audio: true, slide: true }),
  })

  let after = lesson
  for (let i = 0; i < 900; i++) {
    await new Promise((r) => setTimeout(r, 1000))
    after = (await call(`/api/lessons/${created.id}`)).lesson
    if (after.status === 'ready' || after.status === 'error') break
  }
  check('regeneracao concluida', after.status === 'ready', after.error ?? '')
  const newTarget = after.scenes.find((s) => s.id === target.id)
  check('o audio da cena editada mudou', (newTarget?.durationSec ?? 0) > (beforeDuration ?? 0),
    `${beforeDuration?.toFixed(2)}s -> ${newTarget?.durationSec?.toFixed(2)}s`)
  const reused = after.scenes.filter((s) => s.id !== target.id).every((s) => before.get(s.id) === s.durationSec)
  check('as demais cenas reaproveitaram o audio', reused)
  const shifted = after.scenes.find((s) => s.order === (newTarget?.order ?? 0) + 1)
  check('a timeline foi recalculada', shifted ? (shifted.startSec ?? 0) > (target.startSec ?? 0) : true)

  if (!KEEP) {
    step(9, 'Limpando')
    await call(`/api/lessons/${created.id}`, { method: 'DELETE' })
    await call(`/api/voices/${voice.id}?force=true`, { method: 'DELETE' })
    console.log('  removido')
  } else {
    console.log(`\nAula preservada: ${created.id}`)
  }

  console.log(`\n${failures === 0 ? 'TODAS as verificacoes passaram.' : `${failures} verificacao(oes) FALHARAM.`}`)
  process.exit(failures === 0 ? 0 : 1)
}

main().catch((err) => {
  console.error(`\nERRO: ${err.message}`)
  process.exit(1)
})
