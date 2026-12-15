import assert from 'node:assert/strict'
import { test } from 'node:test'
import { buildEyebrow, inferDiscipline, inferLevelToken, leaksAudience } from './cover.js'
import { heuristicPlan } from './heuristic.js'
import { sanitizeScene, scriptDigitSet } from './guard.js'
import type { PlanInput } from '../../types/lesson.js'

const AUDIENCE = 'Alunos da 3ª série do ensino médio'

const INPUT: PlanInput = {
  title: 'Crônica: os olhares do cotidiano — Parte 1',
  script: `Crônica: os olhares do cotidiano

A crônica é um gênero que nasce do dia a dia. O cronista olha para uma cena banal, uma fila de banco, uma conversa no ônibus, e encontra ali algo que merece ser contado.

O olhar do cronista

Primeiro o cronista observa uma cena comum. Depois ele escolhe um detalhe que a maioria ignorou. A partir daí ele transforma esse detalhe em texto.

Para finalizar, lembre-se de que a crônica vive do olhar, não do acontecimento.`,
  audience: AUDIENCE,
  contentType: 'aula',
  stylePreset: 'educacional',
  aspect: '16:9',
  language: 'pt-BR',
}

/* ------------------------------------------------------------- disciplina */

test('infere a disciplina pelo titulo', () => {
  assert.equal(inferDiscipline('Crônica: os olhares do cotidiano', ''), 'Língua Portuguesa')
  assert.equal(inferDiscipline('Funções do segundo grau', ''), 'Matemática')
  assert.equal(inferDiscipline('Como medir uma campanha', ''), 'Marketing')
})

test('nao chuta disciplina quando nao ha sinal', () => {
  assert.equal(inferDiscipline('Reunião de segunda', 'Um texto qualquer sem assunto reconhecível.'), null)
})

/* ------------------------------------------------------------------ nivel */

test('extrai um token de nivel compacto do publico', () => {
  assert.equal(inferLevelToken('Alunos da 3ª série do ensino médio'), '3ª série')
  assert.equal(inferLevelToken('turma do 9º ano'), '9º ano')
  assert.equal(inferLevelToken('Iniciantes sem conhecimento técnico'), 'iniciantes')
})

test('publico sem nivel reconhecivel nao vira token', () => {
  assert.equal(inferLevelToken('pessoas curiosas que gostam de aprender'), null)
  assert.equal(inferLevelToken(null), null)
})

test('o eyebrow combina disciplina e nivel, sem a frase do publico', () => {
  const eyebrow = buildEyebrow({ discipline: 'Língua Portuguesa', audience: AUDIENCE, contentType: 'aula' })
  assert.equal(eyebrow, 'Língua Portuguesa · 3ª série')
  assert.ok(!eyebrow.toLowerCase().includes('alunos'))
})

test('sem disciplina o eyebrow cai para o tipo de conteudo', () => {
  assert.equal(buildEyebrow({ discipline: null, audience: null, contentType: 'tutorial' }), 'Tutorial')
})

/* ------------------------------------------------------- firewall do publico */

test('detecta o publico reproduzido literalmente', () => {
  assert.equal(leaksAudience('Para alunos da 3ª série do ensino médio', AUDIENCE), true)
  assert.equal(leaksAudience('Alunos da 3ª série', AUDIENCE), true)
  assert.equal(leaksAudience('conteúdo para o ensino médio hoje', AUDIENCE), false)
})

test('o token de nivel controlado nao e confundido com vazamento', () => {
  assert.equal(leaksAudience('Língua Portuguesa · 3ª série', AUDIENCE), false)
})

test('texto legitimo do roteiro nao e bloqueado', () => {
  assert.equal(leaksAudience('O olhar do cronista', AUDIENCE), false)
  assert.equal(leaksAudience(null, AUDIENCE), false)
  assert.equal(leaksAudience('qualquer coisa', null), false)
})

/* ------------------------------------------------------------ integracao */

test('o guard remove qualquer slide que repita o publico', () => {
  const { scene, warnings } = sanitizeScene(
    {
      type: 'opening',
      narration: 'x',
      title: 'Crônica',
      subtitle: 'Para alunos da 3ª série do ensino médio',
      bullets: ['Alunos da 3ª série', 'Item legítimo'],
    },
    new Set(),
    { audience: AUDIENCE },
  )
  assert.equal(scene.subtitle, undefined)
  assert.deepEqual(scene.bullets, ['Item legítimo'])
  assert.ok(warnings.some((w) => w.includes('publico')))
})

test('o planejamento heuristico nunca coloca o publico na capa', () => {
  const plan = heuristicPlan(INPUT)
  const cover = plan.scenes[0]
  assert.equal(cover.type, 'opening')
  const visible = [cover.title, cover.subtitle, cover.highlight, cover.data?.kicker, ...(cover.bullets ?? [])]
    .filter(Boolean)
    .join(' ')
  assert.equal(leaksAudience(visible, AUDIENCE), false, `capa vazou o publico: ${visible}`)
  assert.ok(!visible.toLowerCase().includes('alunos'))
})

test('a capa recebe o eyebrow de disciplina e nao um subtitulo de narracao', () => {
  const plan = heuristicPlan(INPUT)
  const cover = plan.scenes[0]
  assert.equal(cover.data?.kicker, 'Língua Portuguesa · 3ª série')
  // O subtitulo da capa vem do titulo, decomposto no componente do slide.
  assert.equal(cover.subtitle, undefined)
})

test('nenhuma cena da aula inteira repete o publico', () => {
  const plan = heuristicPlan(INPUT)
  const digits = scriptDigitSet(INPUT.script)
  for (const [i, raw] of plan.scenes.entries()) {
    const { scene } = sanitizeScene(raw, digits, { audience: AUDIENCE })
    const visible = [scene.title, scene.subtitle, scene.highlight, ...(scene.bullets ?? [])]
      .filter(Boolean)
      .join(' ')
    assert.equal(leaksAudience(visible, AUDIENCE), false, `cena ${i + 1} vazou o publico`)
  }
})
