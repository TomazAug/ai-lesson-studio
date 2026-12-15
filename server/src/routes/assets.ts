import { Router } from 'express'
import multer from 'multer'
import fsp from 'node:fs/promises'
import path from 'node:path'
import { config } from '../config.js'
import { assets as assetsRepo, assetToDTO, projects as projectsRepo } from '../db/repo.js'
import { newId } from '../lib/ids.js'
import { safeFilename } from '../lib/slug.js'
import { ensureDirSync, projectDir, removeIfExists, storagePath } from '../lib/storage.js'
import { asyncHandler, HttpError } from './helpers.js'

const ACCEPTED = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml', 'image/gif'])

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.limits.assetUploadBytes, files: 1 },
  fileFilter: (_req, file, cb) => {
    if (ACCEPTED.has(file.mimetype)) return cb(null, true)
    cb(new HttpError(415, 'Envie uma imagem PNG, JPG, WEBP ou SVG.'))
  },
})

/**
 * The user's own media library. This is priority #1 of the MediaProvider
 * chain described in the brief; external providers can be added behind the
 * same route without changing the slide renderer.
 */
export function assetsRouter(userId: () => string) {
  const router = Router()

  router.get(
    '/',
    asyncHandler(async (req, res) => {
      const projectId = typeof req.query.lessonId === 'string' ? req.query.lessonId : null
      res.json({ assets: assetsRepo.list(userId(), projectId).map(assetToDTO) })
    }),
  )

  router.post(
    '/',
    upload.single('file'),
    asyncHandler(async (req, res) => {
      if (!req.file) throw new HttpError(400, 'Envie um arquivo.')
      const lessonId = typeof req.body?.lessonId === 'string' && req.body.lessonId ? req.body.lessonId : null
      if (lessonId) {
        const project = projectsRepo.get(lessonId)
        if (!project || project.user_id !== userId()) throw new HttpError(404, 'Aula nao encontrada.')
      }

      const id = newId('asset')
      const original = safeFilename(req.file.originalname, 'imagem.png')
      const ext = path.extname(original).toLowerCase() || '.png'
      const dir = lessonId ? ensureDirSync(projectDir(lessonId, 'assets')) : ensureDirSync(storagePath('library'))
      const target = path.join(dir, `${id}${ext}`)
      await fsp.writeFile(target, req.file.buffer)

      const asset = assetsRepo.create({
        id,
        user_id: userId(),
        project_id: lessonId,
        kind: req.body?.kind === 'logo' ? 'logo' : 'image',
        name: original,
        path: target,
        mime: req.file.mimetype,
        width: null,
        height: null,
        size_bytes: req.file.size,
        meta_json: '{}',
      })
      res.status(201).json({ asset: assetToDTO(asset) })
    }),
  )

  router.delete(
    '/:id',
    asyncHandler(async (req, res) => {
      const asset = assetsRepo.get(req.params.id)
      if (!asset || asset.user_id !== userId()) throw new HttpError(404, 'Arquivo nao encontrado.')
      await removeIfExists(asset.path)
      assetsRepo.remove(asset.id)
      res.json({ ok: true })
    }),
  )

  return router
}
