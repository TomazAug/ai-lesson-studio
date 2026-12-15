import { Router } from 'express'
import multer from 'multer'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { z } from 'zod'
import { config } from '../config.js'
import { voices as voicesRepo, voiceToDTO, projects as projectsRepo } from '../db/repo.js'
import { probeMedia } from '../lib/ffmpeg.js'
import { newId } from '../lib/ids.js'
import { createLogger } from '../lib/logger.js'
import { safeFilename } from '../lib/slug.js'
import { ensureDirSync, removeIfExists, storagePath } from '../lib/storage.js'
import {
  createVoiceModel,
  DEFAULT_TEST_TEXT,
  deleteVoiceModel,
  fishConfigured,
  FishError,
  synthesize,
} from '../services/fish.js'
import { asyncHandler, HttpError } from './helpers.js'

const log = createLogger('voices')

const ACCEPTED_MIME = new Set([
  'audio/mpeg', 'audio/mp3', 'audio/wav', 'audio/x-wav', 'audio/wave', 'audio/vnd.wave',
  'audio/mp4', 'audio/x-m4a', 'audio/m4a', 'audio/aac', 'video/mp4',
])
const ACCEPTED_EXT = new Set(['.mp3', '.wav', '.m4a', '.mp4', '.aac'])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.limits.voiceUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase()
    if (ACCEPTED_MIME.has(file.mimetype) || ACCEPTED_EXT.has(ext)) return cb(null, true)
    cb(new HttpError(415, 'Formato nao suportado. Envie MP3, WAV ou M4A.'))
  },
})

export const CONSENT_TEXT =
  'Declaro que esta voz e minha ou que possuo autorizacao para utiliza-la.'

const createSchema = z.object({
  name: z.string().trim().min(1, 'Informe um nome para a voz.').max(80),
  consent: z.union([z.literal('true'), z.literal(true), z.literal('on'), z.literal('1')]),
  makeDefault: z.union([z.string(), z.boolean()]).optional(),
})

export function voicesRouter(userId: () => string) {
  const router = Router()

  router.get(
    '/',
    asyncHandler(async (_req, res) => {
      res.json({ voices: voicesRepo.list(userId()).map(voiceToDTO), fishConfigured: fishConfigured() })
    }),
  )

  router.post(
    '/',
    upload.single('audio'),
    asyncHandler(async (req, res) => {
      const parsed = createSchema.safeParse(req.body)
      if (!parsed.success) {
        throw new HttpError(400, parsed.error.issues[0]?.message ?? 'Dados invalidos.')
      }
      if (!req.file) throw new HttpError(400, 'Envie um arquivo de audio.')

      // Consent is a hard gate — a voice is never cloned without it.
      const consented = ['true', 'on', '1', true].includes(parsed.data.consent as never)
      if (!consented) throw new HttpError(400, 'E necessario confirmar o consentimento de uso da voz.')

      const dir = ensureDirSync(storagePath('voices'))
      const id = newId('voice')
      const ext = path.extname(safeFilename(req.file.originalname, 'audio.wav')).toLowerCase() || '.wav'
      const target = path.join(dir, `${id}${ext}`)
      await fsp.writeFile(target, req.file.buffer)

      let info
      try {
        info = await probeMedia(target)
      } catch (err) {
        await removeIfExists(target)
        throw new HttpError(400, `Nao consegui ler o arquivo de audio: ${(err as Error).message}`)
      }
      if (!info.hasAudio || info.durationSec <= 0) {
        await removeIfExists(target)
        throw new HttpError(400, 'O arquivo enviado nao contem audio valido.')
      }
      if (info.durationSec < config.limits.voiceMinSec) {
        await removeIfExists(target)
        throw new HttpError(
          400,
          `O audio tem apenas ${info.durationSec.toFixed(1)}s. Envie pelo menos ${config.limits.voiceMinSec}s ` +
            '(o ideal sao 10 a 30 segundos de fala limpa).',
        )
      }
      if (info.durationSec > config.limits.voiceMaxSec) {
        await removeIfExists(target)
        throw new HttpError(400, `O audio tem ${Math.round(info.durationSec)}s, acima do limite de ${config.limits.voiceMaxSec}s.`)
      }

      const isFirst = voicesRepo.list(userId()).length === 0
      const wantsDefault = ['true', 'on', '1', true].includes(parsed.data.makeDefault as never)

      let voice = voicesRepo.create({
        id,
        user_id: userId(),
        name: parsed.data.name,
        status: fishConfigured() ? 'processing' : 'pending',
        source_path: target,
        source_mime: req.file.mimetype,
        source_name: safeFilename(req.file.originalname, `voz${ext}`),
        duration_sec: info.durationSec,
        size_bytes: req.file.size,
        consent_at: new Date().toISOString(),
        consent_text: CONSENT_TEXT,
        is_default: isFirst || wantsDefault ? 1 : 0,
      })
      if (isFirst || wantsDefault) voicesRepo.setDefault(userId(), voice.id)

      if (!fishConfigured()) {
        voice = voicesRepo.update(voice.id, {
          status: 'pending',
          error: 'FISH_API_KEY nao configurada. O clone sera criado assim que a chave estiver disponivel.',
        })!
        return res.status(201).json({ voice: voiceToDTO(voice), fishConfigured: false })
      }

      try {
        const { referenceId } = await createVoiceModel({
          title: parsed.data.name,
          audioPath: target,
          audioMime: req.file.mimetype,
          audioFilename: req.file.originalname,
          description: 'Voz criada pelo AI Lesson Studio',
        })
        voice = voicesRepo.update(voice.id, { fish_reference_id: referenceId, status: 'ready', error: null })!
        log.info(`voz "${voice.name}" pronta`)
      } catch (err) {
        const message = (err as Error).message
        voice = voicesRepo.update(voice.id, { status: 'error', error: message })!
        log.error(`falha ao clonar a voz: ${message}`)
      }

      res.status(201).json({ voice: voiceToDTO(voice), fishConfigured: true })
    }),
  )

  /** Retry the clone for a voice whose upload succeeded but whose clone failed. */
  router.post(
    '/:id/clone',
    asyncHandler(async (req, res) => {
      const voice = mustOwn(req.params.id, userId())
      if (!voice.source_path) throw new HttpError(400, 'Esta voz nao tem audio de origem.')
      if (!voice.consent_at) throw new HttpError(400, 'Consentimento ausente para esta voz.')
      if (!fishConfigured()) throw new HttpError(400, 'FISH_API_KEY nao configurada.')
      if (voice.fish_reference_id) {
        return res.json({ voice: voiceToDTO(voice), message: 'Esta voz ja possui um clone. Reutilizando.' })
      }

      voicesRepo.update(voice.id, { status: 'processing', error: null })
      try {
        const { referenceId } = await createVoiceModel({
          title: voice.name,
          audioPath: voice.source_path,
          audioMime: voice.source_mime ?? 'audio/wav',
          audioFilename: voice.source_name ?? 'voz.wav',
        })
        const updated = voicesRepo.update(voice.id, { fish_reference_id: referenceId, status: 'ready', error: null })!
        res.json({ voice: voiceToDTO(updated) })
      } catch (err) {
        const updated = voicesRepo.update(voice.id, { status: 'error', error: (err as Error).message })!
        throw new HttpError(502, (err as Error).message, { voice: voiceToDTO(updated) })
      }
    }),
  )

  router.post(
    '/:id/test',
    asyncHandler(async (req, res) => {
      const voice = mustOwn(req.params.id, userId())
      if (!voice.fish_reference_id) throw new HttpError(400, 'Esta voz ainda nao possui um clone pronto.')
      const text = String(req.body?.text ?? '').trim().slice(0, 500) || DEFAULT_TEST_TEXT
      const rate = ['lenta', 'natural', 'rapida'].includes(req.body?.speechRate) ? req.body.speechRate : 'natural'

      try {
        const { buffer } = await synthesize({
          text,
          referenceId: voice.fish_reference_id,
          format: 'mp3',
          speechRate: rate,
        })
        const dir = ensureDirSync(storagePath('voices', 'samples'))
        const target = path.join(dir, `${voice.id}-${Date.now()}.mp3`)
        await fsp.writeFile(target, buffer)
        await removeIfExists(voice.sample_path)
        const updated = voicesRepo.update(voice.id, { sample_path: target })!
        res.json({ voice: voiceToDTO(updated), text })
      } catch (err) {
        if (err instanceof FishError) throw new HttpError(err.code === 'no_key' ? 400 : 502, err.message)
        throw err
      }
    }),
  )

  router.patch(
    '/:id',
    asyncHandler(async (req, res) => {
      const voice = mustOwn(req.params.id, userId())
      const patch: Record<string, unknown> = {}
      if (typeof req.body?.name === 'string' && req.body.name.trim()) patch.name = req.body.name.trim().slice(0, 80)
      const updated = voicesRepo.update(voice.id, patch)!
      if (req.body?.isDefault === true) voicesRepo.setDefault(userId(), voice.id)
      res.json({ voice: voiceToDTO(voicesRepo.get(updated.id)!) })
    }),
  )

  router.post(
    '/:id/default',
    asyncHandler(async (req, res) => {
      const voice = mustOwn(req.params.id, userId())
      voicesRepo.setDefault(userId(), voice.id)
      res.json({ voices: voicesRepo.list(userId()).map(voiceToDTO) })
    }),
  )

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const voice = mustOwn(req.params.id, userId())
      const inUse = projectsRepo.list(userId()).filter((p) => p.voice_id === voice.id)
      if (inUse.length && req.query.force !== 'true') {
        throw new HttpError(409, `Esta voz esta em uso por ${inUse.length} aula(s).`, {
          lessons: inUse.map((p) => ({ id: p.id, title: p.title })),
        })
      }
      if (voice.fish_reference_id) await deleteVoiceModel(voice.fish_reference_id)
      await removeIfExists(voice.source_path)
      await removeIfExists(voice.sample_path)
      voicesRepo.remove(voice.id)
      res.json({ ok: true })
    }),
  )

  return router
}

function mustOwn(id: string, userId: string) {
  const voice = voicesRepo.get(id)
  if (!voice || voice.user_id !== userId) throw new HttpError(404, 'Voz nao encontrada.')
  return voice
}
