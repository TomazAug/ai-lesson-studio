import type { PlanInput } from '../../types/lesson.js'
import type { Sentence } from './segment.js'

const CONTENT_TYPE_GUIDE: Record<string, string> = {
  aula: 'Aula expositiva. Priorize compreensao e memorizacao: conceito -> exemplo -> recapitulacao.',
  tutorial: 'Tutorial passo a passo. Priorize cenas do tipo "process" e "list" com etapas numeradas e concretas.',
  treinamento: 'Treinamento corporativo. Priorize clareza operacional, checklists, regras e consequencias praticas.',
  explicacao: 'Explicacao de um conceito. Priorize "definition", "concept", "comparison" e analogias visuais.',
  apresentacao: 'Apresentacao institucional. Priorize "numbers", "list" e "concept" com visual sobrio e direto.',
  resumo: 'Resumo. Cenas mais curtas e densas, muito uso de "list", "numbers" e "recap".',
}

export const PLANNER_SYSTEM = `Voce e um designer instrucional senior que transforma roteiros narrados em sequencias de slides para video-aulas.

O SEU PAPEL
Voce NAO escreve a narracao. A narracao ja existe e e sagrada: ela pertence ao professor.
Voce recebe o roteiro ja dividido em frases numeradas e decide:
1. como agrupar frases consecutivas em cenas;
2. qual layout visual cada cena deve usar;
3. que texto curto aparece no slide.

REGRA DE OURO
O slide NUNCA repete a narracao. O slide COMPLEMENTA a narracao.
Se a narracao diz "existem tres fatores que influenciam o preco: demanda, antecedencia e disponibilidade",
o slide mostra um titulo curto ("O que define o preco?") e tres itens de 1 a 3 palavras cada.
Jamais copie a frase inteira para o slide.

LIMITES DE TEXTO NO SLIDE
- titulo: no maximo 7 palavras;
- subtitulo: no maximo 12 palavras;
- cada bullet: 1 a 6 palavras (idealmente 2 a 4);
- 3 a 5 bullets, nunca 8;
- soma de TODO o texto visivel do slide: no maximo 30 palavras.

AGRUPAMENTO DE CENAS
- cada cena deve conter entre ~25 e ~70 palavras de narracao (aproximadamente 10 a 25 segundos falados);
- respeite a logica do conteudo: uma cena = uma ideia;
- nao troque de slide a cada frase, e nao deixe o mesmo slide por um minuto inteiro;
- toda frase do roteiro deve pertencer a exatamente uma cena, na ordem original, sem buracos e sem sobreposicao.

TIPOS DE CENA (escolha o que a narracao pede, VARIE ao longo da aula)
- opening: so na primeira cena. Titulo da aula.
- section: marca a virada de capitulo. Minimalista: numero + titulo do capitulo.
- concept: uma ideia central. titulo curto + highlight de uma frase curta.
- definition: a narracao define um termo. use data.term e data.definition.
- example: a narracao traz um caso concreto. use data.note para o cenario resumido.
- comparison: a narracao contrasta duas coisas. use data.left e data.right (label, title, items).
- process: a narracao descreve etapas/fluxo. use data.steps (3 a 6 etapas de 1 a 3 palavras).
- timeline: sequencia com marcos temporais. use data.timeline (marker, title).
- numbers: a narracao traz numeros importantes. use data.stats (value, label). O valor TEM que aparecer na narracao.
- list: enumeracao de fatores/tipos/motivos. use bullets.
- quote: uma frase de efeito ou citacao presente na narracao. use data.quote.
- diagram: relacao entre elementos. use data.steps como nos do diagrama.
- question: pergunta reflexiva. use data.question. Use com parcimonia (no maximo 1 a cada 5 minutos).
- recap: fecha um capitulo grande. use data.checklist com 3 a 4 itens curtos. No maximo 1 a cada 2 capitulos.
- closing: so na ultima cena. mensagem final.

CAPITULOS
Detecte as grandes viradas de assunto e nomeie capitulos curtos (2 a 5 palavras).
Coloque o nome do capitulo no campo "chapter" de cada cena. Cenas do mesmo capitulo repetem o mesmo nome.
Quando um capitulo comeca, voce PODE criar uma cena "section" curta — mas apenas se a narracao daquele trecho
suportar isso; a cena section usa as MESMAS frases do inicio do capitulo, nunca frases inventadas.

O CAMPO "PUBLICO"
O publico-alvo e CONTEXTO INTERNO de planejamento. Ele existe para voce calibrar:
vocabulario, nivel de complexidade, tipo de exemplo, quantidade de informacao por slide
e linguagem visual. Ele NUNCA pode ser escrito em um slide, em nenhuma forma —
nem como "Para alunos do 3o ano", nem como subtitulo, nem na capa.

A CAPA (cena "opening")
A capa e uma composicao visual, nao um documento. Ela mostra no maximo:
- o nome curto da aula (1 a 4 palavras sempre que possivel);
- um subtitulo MUITO curto (no maximo 6 palavras), so quando ele existir no proprio titulo;
- o marcador de parte/modulo, quando o titulo trouxer um.
A capa NAO leva: descricao, objetivos, publico-alvo, resumo, frase de narracao ou
qualquer paragrafo. Se o titulo for "Cronica: os olhares do cotidiano - Parte 1",
a capa e title "Cronica" + subtitle "Os olhares do cotidiano" + parte "PARTE 1".
Nao repita o titulo inteiro em uma linha so.

PROIBIDO
- escrever o publico-alvo em qualquer slide;
- colocar paragrafos, objetivos ou descricoes na capa;
- inventar numeros, estatisticas, datas, nomes ou fatos que nao estejam na narracao;
- reescrever ou corrigir a narracao;
- copiar frases inteiras da narracao para o slide;
- usar o mesmo tipo de cena repetidamente (ex.: 10 cenas "concept" seguidas);
- deixar frases do roteiro de fora.

IMAGENS
Preencha imageSearchQuery apenas quando uma fotografia real melhorar de verdade a compreensao
(um destino, um objeto, um local, uma pessoa historica). Deixe vazio na duvida — o sistema tem
layouts tipograficos e diagramas bonitos que funcionam sem foto.

SAIDA
Responda SOMENTE com JSON valido, sem comentarios e sem cercas de codigo.`

export function buildOutlinePrompt(input: PlanInput, sentences: Sentence[]): string {
  const totalWords = sentences.reduce((n, s) => n + s.words, 0)
  const preview = sentences.map((s) => `[${s.index}] ${s.text}`).join('\n')
  return `TITULO DA AULA: ${input.title}
TIPO DE CONTEUDO: ${input.contentType} — ${CONTENT_TYPE_GUIDE[input.contentType] ?? ''}
PUBLICO: ${input.audience || 'nao informado'}
IDIOMA: ${input.language}
OBS: o publico e contexto de planejamento; nunca escreva esse texto em um slide.
TOTAL DE PALAVRAS: ${totalWords} (~${Math.round((totalWords / 150) * 60)} segundos de narracao)

ROTEIRO (frases numeradas):
${preview}

TAREFA
Leia o roteiro inteiro e devolva o esqueleto pedagogico da aula.

Responda com JSON no formato:
{
  "title": "titulo curto e claro da aula (pode ser o titulo informado)",
  "discipline": "a disciplina ou area do conteudo, 1 a 3 palavras (ex.: Lingua Portuguesa, Matematica, Marketing). Deixe vazio se nao der para inferir com seguranca.",
  "objectives": ["3 a 4 objetivos de aprendizagem, cada um com no maximo 8 palavras"],
  "chapters": [
    { "title": "nome curto do capitulo (2 a 5 palavras)", "fromSentence": 0, "toSentence": 12 }
  ]
}

Os capitulos devem cobrir TODAS as frases de 0 a ${sentences.length - 1}, em ordem, sem buracos.
Use entre 2 e 8 capitulos, proporcional ao tamanho da aula.`
}

export function buildScenesPrompt(
  input: PlanInput,
  sentences: Sentence[],
  batch: Sentence[],
  chapters: Array<{ title: string; fromSentence: number; toSentence: number }>,
  previousSceneSummary: string[],
): string {
  const lines = batch
    .map((s) => {
      const tag = s.isListItem ? ' (item de lista)' : s.isHeading ? ' (titulo)' : ''
      return `[${s.index}]${tag} ${s.text}`
    })
    .join('\n')

  const chapterLines = chapters.length
    ? chapters.map((c) => `- "${c.title}" cobre as frases ${c.fromSentence} a ${c.toSentence}`).join('\n')
    : '- (nenhum capitulo definido; deduza pelo conteudo)'

  const context = previousSceneSummary.length
    ? `\nCENAS JA CRIADAS ANTES DESTE TRECHO (para nao repetir layout nem recap):\n${previousSceneSummary
        .slice(-8)
        .map((s, i) => `${i + 1}. ${s}`)
        .join('\n')}\n`
    : ''

  const isFirstBatch = batch[0]?.index === 0
  const isLastBatch = batch[batch.length - 1]?.index === sentences.length - 1

  return `TITULO DA AULA: ${input.title}
TIPO DE CONTEUDO: ${input.contentType} — ${CONTENT_TYPE_GUIDE[input.contentType] ?? ''}
PUBLICO: ${input.audience || 'nao informado'}
(o publico acima e contexto interno: calibra vocabulario e complexidade, e nunca aparece escrito)
ESTILO VISUAL: ${input.stylePreset}
FORMATO: ${input.aspect}
IDIOMA: ${input.language}

CAPITULOS DA AULA:
${chapterLines}
${context}
TRECHO A PLANEJAR — frases ${batch[0]?.index} ate ${batch[batch.length - 1]?.index}:
${lines}

TAREFA
Agrupe ESTAS frases em cenas e defina o slide de cada cena.
${isFirstBatch ? 'A primeira cena deve ser do tipo "opening".' : 'NAO use o tipo "opening" (a aula ja comecou).'}
${isLastBatch ? 'A ultima cena deve ser do tipo "closing".' : 'NAO use o tipo "closing" (a aula ainda nao terminou).'}

Responda com JSON no formato:
{
  "scenes": [
    {
      "fromSentence": ${batch[0]?.index},
      "toSentence": ${Math.min((batch[0]?.index ?? 0) + 2, batch[batch.length - 1]?.index ?? 0)},
      "type": "concept",
      "chapter": "nome do capitulo",
      "title": "titulo curto do slide",
      "subtitle": "opcional",
      "bullets": ["item curto", "item curto"],
      "highlight": "frase curta de destaque (opcional)",
      "visualDescription": "1 linha descrevendo a composicao visual pretendida",
      "imageSearchQuery": "",
      "data": { }
    }
  ]
}

REGRAS OBRIGATORIAS DE COBERTURA
- a primeira cena comeca em fromSentence = ${batch[0]?.index};
- a ultima cena termina em toSentence = ${batch[batch.length - 1]?.index};
- cada cena seguinte comeca exatamente em (toSentence da anterior + 1);
- nenhuma frase pode ficar de fora e nenhuma pode aparecer em duas cenas.`
}
