import assert from 'node:assert/strict'
import { test } from 'node:test'
import {
  colonList,
  extractComparison,
  extractDefinition,
  extractNumbers,
  extractSteps,
  phrase,
  stripMarkers,
  trimDangling,
} from './distill.js'

test('nunca termina numa preposição ou artigo', () => {
  assert.equal(trimDangling('Transfere o cadastro para um'), 'Transfere o cadastro')
  assert.equal(trimDangling('O preço de uma'), 'O preço')
  assert.equal(trimDangling('Programas de fidelidade'), 'Programas de fidelidade')
})

test('remove marcadores de discurso do começo', () => {
  assert.equal(stripMarkers('Primeiro você define o público'), 'você define o público')
  assert.equal(stripMarkers('Na prática, o alcance mede exposição'), 'o alcance mede exposição')
  assert.equal(stripMarkers('Uma das maiores confusões'), 'maiores confusões')
})

test('phrase corta no limite sem deixar palavra solta', () => {
  const out = phrase('Depois você transfere o cadastro para uma lista de e-mails segmentada', 5)
  assert.ok(!/\b(para|de|um|uma|o|a)$/i.test(out), `terminou solto: ${out}`)
  assert.ok(out.split(/\s+/).length <= 5)
})

test('phrase prefere cortar numa vírgula', () => {
  const out = phrase('Marketing digital é medível, previsível e escalável em qualquer canal', 8)
  assert.ok(!out.endsWith(','))
  assert.ok(out.length > 0)
})

test('phrase devolve o texto inteiro quando já cabe', () => {
  assert.equal(phrase('Taxa de conversão', 6), 'Taxa de conversão')
})

/* --------------------------------------------------- regra de ouro dos slides */

test('lista com dois-pontos vira título curto + itens curtos', () => {
  const out = colonList(
    'Existem basicamente três grandes fatores que influenciam o resultado de uma campanha: demanda, qualidade da oferta e disponibilidade de orçamento naquele período.',
  )
  assert.ok(out, 'deveria detectar a lista')
  assert.ok(out!.items.length >= 3, `itens: ${JSON.stringify(out!.items)}`)
  assert.deepEqual(out!.items.slice(0, 2), ['Demanda', 'Qualidade da oferta'])
  for (const item of out!.items) {
    assert.ok(item.split(/\s+/).length <= 5, `item longo demais: ${item}`)
  }
  assert.ok(out!.lead.split(/\s+/).length <= 7)
})

test('não inventa lista quando não há enumeração', () => {
  assert.equal(colonList('Uma frase comum sem lista nenhuma.'), null)
  assert.equal(colonList('Atenção: isto é importante.'), null)
})

/* ------------------------------------------------------------------ processo */

test('extrai etapas limpas de um processo', () => {
  const steps = extractSteps(
    'Primeiro a pessoa visita o site. O formulário transforma essa visita em cadastro. Depois você envia a proposta para a lista de contatos. A partir daí ela passa a ser cliente.',
  )
  assert.ok(steps.length >= 3)
  for (const step of steps) {
    assert.ok(step.split(/\s+/).length <= 5, `etapa longa: ${step}`)
    assert.ok(!/\b(para|de|em|um|uma|o|a|no|na)$/i.test(step), `etapa solta: ${step}`)
  }
})

test('respeita setas explícitas no roteiro', () => {
  const steps = extractSteps('Visita → Cadastro → Nutrição → Proposta → Cliente')
  assert.deepEqual(steps, ['Visita', 'Cadastro', 'Nutrição', 'Proposta', 'Cliente'])
})

/* ---------------------------------------------------------------- comparação */

test('extrai os dois lados de uma comparação real', () => {
  const out = extractComparison(
    'Uma das maiores confusões de quem começa é acreditar que alcance e engajamento são exatamente a mesma coisa. Na prática, alcance normalmente mede quantas pessoas viram e engajamento fica com quem realmente interagiu.',
  )
  assert.ok(out, 'deveria detectar a comparação')
  assert.equal(out!.left.label, 'Alcance')
  assert.equal(out!.right.label, 'Engajamento')
  assert.ok(out!.left.items.length >= 1)
  assert.ok(out!.right.items.length >= 1)
  assert.ok(out!.left.items[0].toLowerCase().includes('mede'), out!.left.items[0])
})

test('não fabrica comparação quando não há contraste nomeado', () => {
  assert.equal(
    extractComparison('Este é um parágrafo comum que fala de um assunto só, sem contrastar nada com nada.'),
    null,
  )
})

/* ------------------------------------------------------------------- números */

test('extrai números sem quebrar o valor nem a unidade', () => {
  const stats = extractNumbers('Uma campanha alcançou 50.000 pessoas e custou R$ 87 por dia.')
  assert.equal(stats[0].value, '50.000')
  assert.equal(stats[0].label, 'Pessoas')
  assert.equal(stats[1].value, 'R$ 87')
  assert.ok(!stats.some((s) => /^soas/.test(s.label)), 'unidade foi cortada ao meio')
})

test('não repete o mesmo número', () => {
  const stats = extractNumbers('Foram 30 dias, exatamente 30 dias de trabalho.')
  assert.equal(stats.length, 1)
})

test('entende porcentagem', () => {
  const stats = extractNumbers('A taxa de conversão foi de 12% no trimestre.')
  assert.equal(stats[0].value, '12%')
})

/* ---------------------------------------------------------------- definição  */

test('separa termo e definição', () => {
  const out = extractDefinition(
    'Taxa de conversão é a proporção de visitantes que realizam a ação que você espera deles.',
  )
  assert.ok(out)
  assert.equal(out!.term, 'Taxa de conversão')
  assert.ok(out!.definition.toLowerCase().startsWith('a proporção'))
})

test('não força definição em texto que não define nada', () => {
  assert.equal(extractDefinition('Vamos começar pelo básico agora mesmo.'), null)
})
