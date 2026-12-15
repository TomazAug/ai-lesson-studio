import cors from 'cors'
import express from 'express'
import fs from 'node:fs'
import path from 'node:path'
import { config, resolveWebOrigin } from './config.js'
import { closeDb, initDb } from './db/index.js'
import { ffmpegStatus } from './lib/ffmpeg.js'
import { createLogger } from './lib/logger.js'
import { initStorage } from './lib/storage.js'
import { assetsRouter } from './routes/assets.js'
import { HttpError } from './routes/helpers.js'
import { lessonsRouter } from './routes/lessons.js'
import { systemRouter } from './routes/system.js'
import { voicesRouter } from './routes/voices.js'
import { fishStatus } from './services/fish.js'
import { llmStatus } from './services/llm/index.js'
import { closeBrowser } from './services/slides.js'
import { handleLogin, handleLogout, handleSession, requireAuth } from './lib/auth.js'

const log = createLogger('server')

/**
 * Single-tenant for now. Swapping this for a real session lookup is the only
 * change needed to run the studio inside a multi-user app.
 */
const currentUser = () => config.singleUserId

export async function createApp() {
  const app = express()
  app.disable('x-powered-by')
  if (config.auth.trustProxy) app.set('trust proxy', 1)
  app.use(cors({ origin: true, credentials: true }))
  app.use(express.json({ limit: '4mb' }))
  app.use(express.urlencoded({ extended: true, limit: '4mb' }))

  // Auth endpoints are the only ones reachable while logged out.
  app.get('/api/health', (_req, res) => res.json({ ok: true }))
  app.get('/api/session', handleSession)
  app.post('/api/login', handleLogin)
  app.post('/api/logout', handleLogout)

  app.use('/api', requireAuth)
  app.use('/files', requireAuth)

  app.use('/api', systemRouter())
  app.use('/api/voices', voicesRouter(currentUser))
  app.use('/api/lessons', lessonsRouter(currentUser))
  app.use('/api/assets', assetsRouter(currentUser))

  // Generated media. Static + read-only; storagePath() already blocks traversal.
  app.use(
    '/files',
    express.static(config.storageDir, {
      index: false,
      dotfiles: 'deny',
      setHeaders: (res, filePath) => {
        if (/\.(png|jpg|jpeg|mp4|mp3|wav)$/i.test(filePath)) {
          res.setHeader('Cache-Control', 'public, max-age=60')
        }
        res.setHeader('X-Content-Type-Options', 'nosniff')
      },
    }),
  )

  // In production the API also serves the built SPA (and the render page).
  const indexHtml = path.join(config.webDistDir, 'index.html')
  if (fs.existsSync(indexHtml)) {
    app.use(express.static(config.webDistDir, { index: false }))
    app.get(/^(?!\/api|\/files).*/, (_req, res) => res.sendFile(indexHtml))
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (err instanceof HttpError) {
      return res.status(err.status).json({ error: err.message, details: err.details ?? null })
    }
    const anyErr = err as { code?: string; message?: string }
    if (anyErr?.code === 'LIMIT_FILE_SIZE') {
      return res.status(413).json({ error: 'Arquivo maior que o limite permitido.' })
    }
    log.error(`erro nao tratado: ${anyErr?.message ?? String(err)}`)
    res.status(500).json({ error: anyErr?.message ?? 'Erro interno.' })
  })

  return app
}

async function startupChecks() {
  const ff = await ffmpegStatus()
  if (!ff.ffmpeg.path || !ff.ffprobe.path) {
    log.error('--------------------------------------------------------------')
    log.error('FFmpeg/FFprobe nao encontrados.')
    log.error(`  ffmpeg : ${ff.ffmpeg.path ?? 'NAO ENCONTRADO'}`)
    log.error(`  ffprobe: ${ff.ffprobe.path ?? 'NAO ENCONTRADO'}`)
    log.error('Instale o FFmpeg (https://ffmpeg.org/download.html) ou defina')
    log.error('FFMPEG_PATH / FFPROBE_PATH no arquivo .env. Sem eles a geracao')
    log.error('de video e a medicao de duracao nao funcionam.')
    log.error('--------------------------------------------------------------')
  } else {
    log.info(`ffmpeg: ${ff.ffmpeg.version ?? ff.ffmpeg.path}`)
    log.info(`ffprobe: ${ff.ffprobe.path}`)
  }

  const fish = fishStatus()
  if (!fish.configured) {
    log.warn('FISH_API_KEY nao configurada — cadastro de voz e narracao ficam indisponiveis.')
    log.warn('Obtenha a chave em https://fish.audio/go-api/ e coloque em .env como FISH_API_KEY=...')
  } else {
    log.info(`Fish Audio configurado (modelo ${fish.model}${fish.isFreeModel ? ', gratuito' : ', PAGO'})`)
  }

  const llm = llmStatus()
  log.info(
    llm.configured
      ? `Planejamento com IA: ${llm.provider} (${llm.model})`
      : 'Nenhum LLM configurado — o planejamento usara o modo heuristico.',
  )
}

async function main() {
  initStorage()
  initDb()

  // Refusing to boot is the right call: an open instance on a public host
  // exposes the cloned voice and burns the operator's TTS quota.
  if (!config.auth.enabled && config.env === 'production') {
    log.error('--------------------------------------------------------------')
    log.error('APP_PASSWORD nao definida em producao.')
    log.error('Sem senha, qualquer pessoa com a URL usaria a sua voz clonada')
    log.error('e a sua cota do Fish Audio. Defina APP_PASSWORD no .env.')
    log.error('--------------------------------------------------------------')
    process.exit(1)
  }
  if (!config.auth.enabled) {
    log.warn('APP_PASSWORD nao definida — a aplicacao esta aberta (ok em desenvolvimento local).')
  }

  await startupChecks()

  const app = await createApp()
  const server = app.listen(config.port, config.host, () => {
    log.info(`API em http://${config.host}:${config.port}`)
    log.info(`Render de slides via ${resolveWebOrigin()}/render`)
  })

  const shutdown = async (signal: string) => {
    log.info(`${signal} recebido, encerrando...`)
    server.close()
    await closeBrowser()
    closeDb()
    process.exit(0)
  }
  process.on('SIGINT', () => void shutdown('SIGINT'))
  process.on('SIGTERM', () => void shutdown('SIGTERM'))
}

const isDirectRun = process.argv[1] && import.meta.url.endsWith(path.basename(process.argv[1]))
if (isDirectRun) {
  main().catch((err) => {
    log.error(`falha ao iniciar: ${(err as Error).message}`)
    process.exit(1)
  })
}
