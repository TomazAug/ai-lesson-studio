import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enforceSceneShape, repairRanges } from './index.js'
import { heuristicPlan } from './heuristic.js'
import { sanitizeScene, scriptDigitSet } from './guard.js'
import { extractJson } from '../llm/index.js'
import type { PlanInput } from '../../types/lesson.js'

const SCRIPT = `Introdução ao Marketing Digital

Uma das maiores confusões de quem começa é acreditar que alcance e engajamento são exatamente a mesma coisa. Na prática, alcance normalmente mede quantas pessoas viram e engajamento fica com quem realmente interagiu.

O funil de vendas

Primeiro a pessoa visita o site. O formulário transforma essa visita em cadastro. Depois você envia a proposta para a lista de contatos. A partir daí ela passa a ser cliente.

Existem basicamente três grandes fatores que influenciam o resultado de uma campanha: demanda, qualidade da oferta e disponibilidade de orçamento naquele período.

Uma campanha alcançou 50.000 pessoas e custou R$ 87 por dia. Por isso vale comparar antes de aumentar o investimento.`

const INPUT: PlanInput = {
  title: 'Introdução ao Marketing Digital',
  script: SCRIPT,
  audience: 'Alunos iniciantes',
  contentType: 'aula',
  stylePreset: 'educacional',
  aspect: '16:9',
  language: 'pt-BR',
}

/* --------------------------------------------------------- cobertura */

test('repairRanges cobre todas as frases sem buracos nem sobreposição', () => {
  const { items } = repairRanges(
    [
      { fromSentence: 0, toSentence: 2 },
      { fromSentence: 5, toSentence: 8 }, // pula 3 e 4
      { fromSentence: 7, toSentence: 11 }, // sobrepõe
    ],
    14,
  )
  assert.equal(items[0].from, 0)
  for (let i = 1; i < items.length; i++) {
    assert.equal(items[i].from, items[i - 1].to + 1, `cena ${i} não continua a anterior`)
  }
  assert.equal(items[items.length - 1].to, 13, 'a última cena deve terminar na última frase')
})

test('repairRanges nunca ultrapassa o total de frases', () => {
  const { items } = repairRanges([{ fromSentence: 0, toSentence: 999 }], 5)
  assert.equal(items[0].to, 4)
})

test('repairRanges lida com resposta vazia do modelo', () => {
  const { items } = repairRanges([], 7)
  assert.equal(items.length, 1)
  assert.deepEqual([items[0].from, items[0].to], [0, 6])
})

/* -------------------------------------------------------- planejamento */

test('o planejamento heurístico preserva o roteiro palavra por palavra', () => {
  const plan = heuristicPlan(INPUT)
  const narrated = plan.scenes.map((s) => s.narration).join(' ')
  for (const phrase of [
    'alcance e engajamento são exatamente a mesma coisa',
    'transforma essa visita em cadastro',
    '50.000 pessoas',
  ]) {
    assert.ok(narrated.includes(phrase), `frase perdida: ${phrase}`)
  }
})

test('o planejamento heurístico cria cenas de abertura e encerramento', () => {
  const plan = heuristicPlan(INPUT)
  assert.ok(plan.scenes.length >= 3)
  assert.equal(plan.scenes[0].type, 'opening')
  assert.equal(plan.scenes[plan.scenes.length - 1].type, 'closing')
})

test('o planejamento heurístico detecta capítulos pelos títulos', () => {
  const plan = heuristicPlan(INPUT)
  assert.ok(plan.chapters.some((c) => c.title === 'O funil de vendas'))
})

test('nenhum slide recebe o parágrafo inteiro', () => {
  const plan = heuristicPlan(INPUT)
  for (const scene of plan.scenes) {
    const visible = [scene.title, scene.subtitle, scene.highlight, ...(scene.bullets ?? [])]
      .filter(Boolean)
      .join(' ')
    assert.ok(
      visible.split(/\s+/).filter(Boolean).length <= 45,
      `slide com texto demais: ${visible.slice(0, 80)}`,
    )
    if (scene.type !== 'opening') {
      assert.notEqual(scene.title, scene.narration, 'o título não pode ser a narração inteira')
    }
  }
})

/* ---------------------------------------------------------- formato */

test('enforceSceneShape junta cenas curtas demais', () => {
  const scenes = enforceSceneShape(
    [
      { type: 'opening', narration: 'Bem-vindo à aula de hoje sobre um assunto realmente interessante para você.' },
      { type: 'concept', narration: 'Sim.' },
      { type: 'closing', narration: 'Até a próxima aula, um abraço e bons estudos para todos vocês agora.' },
    ],
    INPUT,
  )
  assert.equal(scenes.length, 2)
  assert.ok(scenes[0].narration.includes('Sim.'))
})

test('enforceSceneShape divide cenas longas demais', () => {
  const long = Array.from({ length: 12 }, (_, i) => `Esta é a frase número ${i} com algumas palavras extras aqui dentro.`).join(' ')
  const scenes = enforceSceneShape([{ type: 'concept', narration: long }], INPUT)
  assert.ok(scenes.length > 1)
  for (const scene of scenes) {
    assert.ok(scene.narration.split(/\s+/).length <= 100)
  }
})

test('enforceSceneShape garante opening e closing únicos', () => {
  const scenes = enforceSceneShape(
    [
      { type: 'concept', narration: 'Uma introdução razoavelmente longa para abrir esta aula com calma agora.' },
      { type: 'opening', narration: 'Um trecho no meio que veio marcado como abertura por engano do modelo.' },
      { type: 'concept', narration: 'Um fechamento razoavelmente longo para encerrar a aula com tranquilidade.' },
    ],
    INPUT,
  )
  assert.equal(scenes[0].type, 'opening')
  assert.equal(scenes[scenes.length - 1].type, 'closing')
  assert.equal(scenes.filter((s) => s.type === 'opening').length, 1)
  assert.equal(scenes.filter((s) => s.type === 'closing').length, 1)
})

/* ----------------------------------------------------------- guard */

test('remove números que não existem no roteiro', () => {
  const digits = scriptDigitSet(SCRIPT)
  const { scene, warnings } = sanitizeScene(
    {
      type: 'numbers',
      narration: 'Uma campanha alcançou 50.000 pessoas e custou R$ 87 por dia.',
      title: 'Resultado real',
      data: {
        stats: [
          { value: '50.000', label: 'pessoas' },
          { value: '92%', label: 'de economia' }, // inventado
        ],
      },
    },
    digits,
  )
  const values = (scene.data?.stats ?? []).map((s) => s.value)
  assert.deepEqual(values, ['50.000'])
  assert.ok(warnings.some((w) => w.includes('92')))
})

test('mantém números que existem no roteiro mesmo com formatação diferente', () => {
  const digits = scriptDigitSet('São 50000 pessoas no total.')
  const { scene } = sanitizeScene(
    { type: 'numbers', narration: 'São 50000 pessoas no total.', data: { stats: [{ value: '50.000', label: 'pessoas' }] } },
    digits,
  )
  assert.equal(scene.data?.stats?.[0]?.value, '50.000')
})

test('corta títulos e bullets acima do limite', () => {
  const { scene } = sanitizeScene(
    {
      type: 'list',
      narration: 'x',
      title: 'Um título absurdamente longo que jamais deveria aparecer inteiro dentro de um slide de aula',
      bullets: [
        'Um item de lista que também é longo demais para caber bem no slide sem quebrar o layout',
        'Curto',
        'Outro',
        'Mais um',
        'Sexto',
        'Sétimo',
      ],
    },
    new Set(),
  )
  assert.ok((scene.title ?? '').split(/\s+/).length <= 9)
  assert.ok((scene.bullets ?? []).length <= 5)
  for (const b of scene.bullets ?? []) assert.ok(b.split(/\s+/).length <= 8)
})

test('tipo de cena desconhecido vira concept', () => {
  const { scene } = sanitizeScene({ type: 'inventado' as never, narration: 'x' }, new Set())
  assert.equal(scene.type, 'concept')
})

/* ------------------------------------------------------------ json */

test('extractJson lê JSON puro, com cercas e com prosa em volta', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 })
  assert.deepEqual(extractJson('```json\n{"a":2}\n```'), { a: 2 })
  assert.deepEqual(extractJson('Claro! Aqui está:\n{"a":3}\nEspero ter ajudado.'), { a: 3 })
})

test('extractJson falha de forma explícita quando não há JSON', () => {
  assert.throws(() => extractJson('sem json aqui'), /JSON/)
})
