# AI Lesson Studio

Transforme um roteiro em uma aula pronta para assistir.

Você cola o texto que quer narrar, escolhe a sua voz clonada e clica em **Gerar aula**.
O Studio interpreta o conteúdo, divide em capítulos e cenas, cria os slides, gera a
narração cena por cena com a sua voz, mede a duração real de cada áudio, sincroniza
tudo e entrega um MP4 — mais o MP3, as legendas e a thumbnail.

```
ÁUDIO MODELO + ROTEIRO  ->  GERAR  ->  AULA PRONTA
```

---

## Sumário

- [O que ele faz](#o-que-ele-faz)
- [Início rápido](#início-rápido)
- [Variáveis de ambiente](#variáveis-de-ambiente)
- [Arquitetura](#arquitetura)
- [O pipeline, passo a passo](#o-pipeline-passo-a-passo)
- [Design instrucional](#design-instrucional)
- [Slides](#slides)
- [Vídeo e áudio](#vídeo-e-áudio)
- [Armazenamento](#armazenamento)
- [API](#api)
- [Testes](#testes)
- [Deploy](#deploy)
- [Solução de problemas](#solução-de-problemas)
- [Custo](#custo)

---

## O que ele faz

| | |
|---|---|
| **Minhas vozes** | Cadastra a sua voz uma vez (10–30 s de fala limpa), cria o clone no Fish Audio, guarda o `reference_id` e reutiliza em todas as aulas. Consentimento obrigatório e registrado. |
| **Nova aula** | Assistente em 4 passos: conteúdo → voz → estilo → gerar. Mostra palavras, caracteres, duração estimada e número estimado de cenas enquanto você digita. |
| **Planejamento** | Um módulo de design instrucional lê o roteiro, detecta capítulos, agrupa frases em cenas de 10–25 s e escolhe o layout de cada uma (comparação, processo, números, lista, definição…). |
| **Narração** | Um arquivo de áudio por cena. Falhou a cena 14? As 13 primeiras continuam salvas. |
| **Slides** | Componentes React renderizados em Chromium a 1920×1080. O sistema controla o design; a IA escolhe só o layout e o conteúdo. |
| **Sincronização** | A duração **real** de cada áudio (medida com FFprobe) define a duração da cena. Nada é estimado depois que o arquivo existe. |
| **Editor** | Lista de cenas com arrastar-e-soltar, prévia do slide, inspetor da cena, timeline e player de revisão. Salva sozinho. |
| **Regeneração barata** | Mudou a narração de uma cena? Só aquele áudio é regerado. Mudou o slide? O áudio é reaproveitado. |
| **Entrega** | MP4 (H.264/AAC, 1920×1080, 30 fps), MP3 da aula inteira, SRT/VTT, thumbnail, ZIP dos slides e capítulos com timestamps. |

---

## Início rápido

**Pré-requisitos:** Node.js 20.11+ (recomendado 22+) e FFmpeg. Sem FFmpeg no PATH, o
projeto usa os pacotes `ffmpeg-static` / `ffprobe-static` instalados via npm.

```bash
npm run setup
```

Isso instala as dependências e baixa o Chromium do Playwright.

```bash
cp .env.example .env
```

Abra o `.env` e coloque a sua `FISH_API_KEY` (veja [Narração](#narração)).

```bash
npm run dev
```

- App: http://127.0.0.1:5273
- API: http://127.0.0.1:8797

Confira se está tudo no lugar:

```bash
npm run doctor
```

### Primeiro uso

1. **Minhas vozes → Adicionar voz.** Envie 10–30 s de fala limpa, marque o consentimento e crie o clone.
2. **Criar nova aula.** Título + roteiro.
3. Escolha a voz, o tipo de conteúdo, o estilo e o formato.
4. **Gerar aula.** Acompanhe o progresso real (narração x/y, slides x/y, encoder).
5. Assista, baixe ou edite uma cena e regenere só ela.

---

## Variáveis de ambiente

Tudo fica no `.env` da raiz — ele é lido tanto pelo backend quanto pelo Vite.
**Nenhuma chave é enviada ao navegador.**

### Narração

| Variável | Padrão | Para que serve |
|---|---|---|
| `FISH_API_KEY` | — | Chave do Fish Audio. **Obrigatória** para clonar a voz e gerar narração. |
| `FISH_TTS_MODEL` | `s2.1-pro-free` | Modelo de TTS. |
| `FISH_ALLOW_PAID_MODEL` | `false` | Trava de segurança: um modelo fora da lista de gratuitos só roda se isto for `true`. Nada é cobrado em silêncio. |
| `FISH_FREE_MODELS` | `s2.1-pro-free,speech-1.5-free` | Lista de modelos considerados gratuitos. |
| `FISH_API_BASE` | `https://api.fish.audio` | Endpoint da API. |
| `FISH_MOCK` | `false` | **Só desenvolvimento.** Gera a narração com a voz do sistema operacional em vez do Fish. Não é um clone. |

### Planejamento com IA

| Variável | Padrão | Para que serve |
|---|---|---|
| `LESSON_LLM_PROVIDER` | `auto` | `auto`, `gemini`, `anthropic`, `openai` ou `heuristic`. Em `auto` a ordem é Gemini → Anthropic → OpenAI. |
| `GEMINI_API_KEY` | — | Preferido quando disponível. |
| `ANTHROPIC_API_KEY` / `ANTHROPIC_MODEL` | — / `claude-sonnet-4-5` | |
| `OPENAI_API_KEY` / `OPENAI_MODEL` | — / `gpt-4.1-mini` | |

Sem nenhuma chave o Studio **continua funcionando** no modo heurístico (veja
[Design instrucional](#design-instrucional)).

### Mídia e render

| Variável | Padrão | Para que serve |
|---|---|---|
| `FFMPEG_PATH` / `FFPROBE_PATH` | — | Caminho explícito. Vazio = procura no PATH e depois nos pacotes npm. |
| `LESSON_RENDER_CONCURRENCY` | `1` | Quantas aulas renderizam ao mesmo tempo. |
| `LESSON_VIDEO_FPS` | `30` | |
| `LESSON_VIDEO_CRF` | `20` | Menor = melhor qualidade e arquivo maior. |
| `LESSON_VIDEO_PRESET` | `medium` | `veryfast` corta o tempo de render pela metade com pouca perda visual em slides. |
| `LESSON_AUDIO_BITRATE` | `192k` | |
| `LESSON_TRANSITION_SEC` | `0.45` | Duração do cross-dissolve entre cenas. |
| `LESSON_SCENE_GAP_MS` | `180` | Pausa natural no fim de cada cena. |
| `LESSON_TTS_CONCURRENCY` | `2` | Cenas narradas em paralelo. |
| `LESSON_SLIDE_CONCURRENCY` | `2` | Abas do Chromium renderizando slides em paralelo. |

### Servidor

| Variável | Padrão | Para que serve |
|---|---|---|
| `PORT` | `8797` | API. |
| `WEB_PORT` | `5273` | Frontend em desenvolvimento. |
| `WEB_ORIGIN` | — | Origem que o Chromium abre para renderizar slides. Vazio = deduz sozinho. |
| `STORAGE_DIR` | `storage` | Onde ficam áudios, slides, renders. |

---

## Arquitetura

```
web/                     React + TypeScript + Vite + Tailwind
  src/slides/            Sistema de design dos slides (16 layouts)
  src/pages/RenderPage   Alvo headless do Chromium
  src/pages/EditorPage   Editor de cenas
server/                  Node + TypeScript + Express
  src/services/planner/  LessonPlanner (design instrucional)
  src/services/fish.ts   Fish Audio (TTS + voz persistente)
  src/services/tts.ts    Narração cena por cena, com cache
  src/services/slides.ts Renderização via Playwright
  src/services/timeline  Timeline a partir das durações reais
  src/services/captions  SRT / VTT
  src/services/video.ts  Composição FFmpeg
  src/services/pipeline  Orquestrador de jobs
  src/db/                SQLite (node:sqlite, sem dependência nativa)
storage/                 Arquivos gerados (fora do banco)
```

**Decisões que valem explicação:**

- **Sem Remotion.** O pipeline é React → HTML → Chromium → PNG → FFmpeg, controlado
  por nós. Nenhuma dependência com licença comercial.
- **`node:sqlite`** em vez de `better-sqlite3`: zero compilação nativa, nada para
  quebrar no `npm install`.
- **O mesmo componente `<Slide>`** desenha a prévia no editor e o frame que vira
  vídeo. A prévia é pixel-idêntica ao render.
- **A IA nunca escreve HTML.** Ela escolhe *layout + conteúdo + propriedades*; o
  design é do sistema. Isso é o que mantém a aula consistente.

---

## O pipeline, passo a passo

```
QUEUED -> PLANNING -> GENERATING_AUDIO -> GENERATING_SLIDES
       -> CREATING_CAPTIONS -> RENDERING -> COMPLETE
```

Cada estado é persistido em `lesson_renders` e transmitido ao navegador por SSE
(`GET /api/lessons/:id/events`). O progresso é real: durante a codificação o
percentual acompanha a posição do encoder, não um contador de passos.

1. **Planejamento.** O roteiro é dividido em frases numeradas. O LLM devolve
   *intervalos de frases* + layout + texto do slide. A narração é remontada a
   partir das frases originais — por construção, ela nunca é reescrita.
2. **Narração.** Uma requisição ao Fish por cena, em WAV, com no máximo 2 em
   paralelo e retry com backoff. Cada arquivo é gravado como `.part` e renomeado,
   então uma queda nunca deixa meio áudio no lugar.
3. **Medição.** FFprobe lê a duração real de cada arquivo.
4. **Slides.** Uma aba do Chromium fica parada em `/render`; cada cena é injetada
   via `window.__renderSlide(payload)`, que só resolve depois que fontes e imagens
   carregaram. Screenshot em PNG.
5. **Timeline.** `duração da cena = áudio medido + pausa`, quantizada em frames
   inteiros para o A/V não desalinhar ao longo de uma aula de 20 minutos.
6. **Legendas.** Blocos por cena, com quebra de linha equilibrada. A estrutura já
   é a de um alinhamento por palavra, então trocar por Whisper depois mexe só nessa função.
7. **Vídeo.** Um clipe por cena (com o cross-dissolve embutido no início) e depois
   concatenação. Sem legenda, a concatenação é *stream copy* — instantânea.

### Idempotência

Nada é regerado à toa.

| Recurso | Chave de cache |
|---|---|
| Áudio da cena | hash de `narração + voz + modelo + velocidade + estilo` |
| Slide da cena | hash de todo o payload (conteúdo + tema + formato + branding) |
| Clipe de vídeo | hash de `slide + áudio + slide anterior + duração + parâmetros` |

Trocar o estilo visual regenera só os slides. Editar a narração de uma cena
regenera só aquele áudio. Replanejar reaproveita o áudio de toda cena cuja
narração continuar idêntica.

---

## Design instrucional

O `LessonPlanner` (`server/src/services/planner/`) é o coração do produto.

### A regra de ouro

O slide **nunca** repete a narração. Ele a complementa.

> **Narração:** "Existem basicamente três grandes fatores que influenciam o resultado
> de uma campanha: demanda, qualidade da oferta e disponibilidade de orçamento naquele
> período."

vira

> **Três grandes fatores que influenciam o resultado**
> `01` Demanda `02` Qualidade da oferta `03` Disponibilidade de orçamento

Limites aplicados no servidor (`guard.ts`), independentemente do que o modelo devolver:
título ≤ 9 palavras, bullets ≤ 8 palavras, no máximo 5 bullets, no máximo ~40 palavras
visíveis por slide.

### O campo "Para quem é este conteúdo?"

O público-alvo é **contexto interno de planejamento**. Ele calibra vocabulário, nível de
complexidade, escolha de exemplos, densidade de informação por slide e linguagem visual —
e **nunca é renderizado**, em nenhum slide.

Isso é garantido em três camadas, não só no prompt:

1. o planejador nunca deriva texto de capa a partir do público;
2. o `guard.ts` descarta qualquer texto de slide que reutilize um trecho de 3 palavras do
   público (`leaksAudience`), venha ele do modelo ou de uma edição manual;
3. o componente da capa impõe um orçamento de palavras e joga fora o que parecer frase.

A única coisa que o público pode contribuir é um **token de nível normalizado** —
`3ª série`, `9º ano`, `iniciantes` — usado no eyebrow junto da disciplina. Se o texto não
casar com um desses formatos controlados, nada é aproveitado.

### A capa

A capa é uma composição, não um documento. Ela mostra no máximo:

| | |
|---|---|
| **Eyebrow** | disciplina · nível — `LÍNGUA PORTUGUESA · 3ª SÉRIE` |
| **Título** | o nome curto da aula — `Crônica` |
| **Subtítulo** | opcional, muito curto — `Os olhares do cotidiano` |
| **Parte** | quando o título traz um marcador — `PARTE 1` |

Nunca leva descrição, objetivos, público-alvo ou parágrafo. Além do título, todo o texto
auxiliar cabe em ~12 palavras; o que passa disso é reduzido ou removido.

O título é **decomposto automaticamente** (`web/src/slides/title.ts`), então o professor
continua escrevendo uma linha só:

```
"Crônica: os olhares do cotidiano — Parte 1"
   ->  título "Crônica"
       subtítulo "Os olhares do cotidiano"
       parte "PARTE 1"
```

Reconhece `:` e `—` como separador de subtítulo, e `Parte/Módulo/Aula/Unidade/Capítulo/
Volume/Semana N` (também entre parênteses, e em algarismos romanos) como marcador de parte.

A composição usa tipografia grande, bastante espaço negativo e um **motivo em traço**
discreto escolhido pelo assunto (janela para crônica/cotidiano, relógio para história,
formas para matemática…), com fallback abstrato. Nenhuma foto é buscada.

### Nada é cortado

Os layouts são dimensionados para caber, mas o texto vem de um roteiro real e pode
estourar. Como `.slide-content` centraliza verticalmente, o excesso seria cortado nas
**duas pontas** — foi assim que um título já apareceu decapitado.

`useFitContent` mede o tamanho natural do conteúdo e, se não couber, aplica um `scale`
no bloco inteiro. Encolher um pouco é sempre melhor do que cortar. O limite é 0,62×:
abaixo disso o problema é excesso de texto, e o lugar de resolver é o planejador, não o
CSS — por isso `slides:stress` avisa quando o ajuste passa de 25%.

**Cuidado com `ch` em container.** A unidade `ch` mede o tamanho de fonte do próprio
elemento. Num cartão sem `font-size`, ela cai para os 16px herdados: um
`max-width: 32ch` virava ~250px, e o parágrafo de 40px dentro dele quebrava a cada duas
palavras. Larguras de container ficam em px; `ch` só direto no elemento de texto.

### O que a IA não pode fazer

- Inventar números, estatísticas ou datas. Todo número com 2+ dígitos que aparece no
  slide precisa existir no roteiro; se não existir, é removido e registrado um aviso.
- Reescrever a narração. Ela só escolhe intervalos de frases.
- Copiar frases inteiras para o slide.

### Modo sem IA

Sem nenhuma chave de LLM o planejamento continua funcionando por estrutura e pistas
de texto: parágrafos, títulos, listas, dois-pontos, marcadores de processo
("primeiro… depois…"), contrastes nomeados ("alcance **e** engajamento **são**…") e números
com unidade. O resultado é menos inteligente, mas nunca sujo — um layout rico só é
usado quando a extração realmente encontrou conteúdo para ele; caso contrário a cena
vira um `concept` limpo.

---

## Slides

16 layouts, escolhidos conforme o conteúdo:

`opening` `section` `concept` `definition` `example` `comparison` `process`
`timeline` `numbers` `list` `quote` `diagram` `image` `question` `recap` `closing`

**Estilos:** Educacional Moderno (padrão), Minimalista, Moderno, Corporativo, Dark e
Personalizado. Cada um é um conjunto de tokens (`web/src/slides/theme.ts`): fundo,
superfície, texto, primária, secundária, tipografia, raio, sombra e tratamento de fundo.

**Branding:** logo, cor principal, cor secundária, fonte, nome e rodapé. O logo entra
discreto no rodapé — nunca gigante em todo slide. Quando você define uma cor de marca,
a cor do texto sobre ela é calculada por contraste.

**Formatos:** 16:9 (1920×1080) e 9:16 (1080×1920). Os layouts se reorganizam sozinhos
no vertical (comparação empilha, fluxo vira vertical, tipografia diminui).

**Área segura:** 130 px nas laterais e 96 px em cima/embaixo no 16:9.

---

## Vídeo e áudio

**Saída:** MP4, H.264 `yuv420p`, 1920×1080, 30 fps, AAC 48 kHz estéreo, `+faststart`.
Compatível com YouTube, Drive, WhatsApp, navegadores e players comuns.

**Transições:** cross-dissolve real entre cenas. Ele é embutido no início de cada
clipe, o que permite concatenar os clipes com stream copy e ainda assim ter dissolve
em todas as viradas.

**Volume:** cada cena é medida com `volumedetect` e recebe um **ganho estático** para
chegar ao mesmo nível médio. Sem compressão — a voz mantém a dinâmica. O ganho é
limitado para não clipar nem amplificar silêncio.

**Pausas:** 180 ms no fim de cada cena (configurável), com micro-fades que eliminam os
estalos das emendas.

**`aula-completa.mp3`:** os mesmos áudios normalizados, na mesma ordem e com as mesmas
pausas — o MP3 tem exatamente a duração do vídeo.

---

## Armazenamento

Arquivos grandes nunca vão para o banco.

```
storage/
  db/lesson-studio.db
  voices/                     amostras originais e testes
  library/                    imagens do usuário sem aula associada
  projects/{projectId}/
    audio/     scene-000.wav ...
    slides/    scene-000.png ...
    assets/    imagens da aula
    captions/  {slug}.srt, {slug}.vtt
    renders/   {slug}.mp4, {slug}.mp3, {slug}-thumb.jpg
    tmp/       intermediários (clips/ é o cache de render)
```

Os downloads saem com nome amigável: `introducao-ao-marketing-digital.mp4`.

Para usar S3/R2, substitua `server/src/lib/storage.ts` — todo o resto passa por ele.

---

## API

| Método | Rota | O que faz |
|---|---|---|
| `GET` | `/api/status` | Diagnóstico completo (FFmpeg, Chromium, Fish, LLM). Nunca devolve chave inteira. |
| `POST` | `/api/script/stats` | Palavras, caracteres, duração e cenas estimadas. |
| `GET POST` | `/api/voices` | Lista / cria voz (multipart, exige consentimento). |
| `POST` | `/api/voices/:id/test` | Gera uma amostra com a voz clonada. |
| `POST` | `/api/voices/:id/clone` | Tenta o clone de novo. |
| `GET POST` | `/api/lessons` | Lista / cria aula. |
| `PATCH` | `/api/lessons/:id` | Autosave. |
| `POST` | `/api/lessons/:id/plan` | Só planeja (aceita `withoutAi`). |
| `POST` | `/api/lessons/:id/generate` | Dispara o pipeline. Responde `202` na hora. |
| `GET` | `/api/lessons/:id/events` | SSE com o progresso. |
| `POST` | `/api/lessons/:id/cancel` | Cancela e mata os processos FFmpeg. |
| `PATCH` | `/api/lessons/:id/scenes/:sceneId` | Edita a cena; responde o que ficou desatualizado. |
| `POST` | `/api/lessons/:id/scenes/:sceneId/regenerate` | Regenera só aquela cena. |
| `POST` | `/api/lessons/:id/regenerate-visuals` | Só os slides. |
| `POST` | `/api/lessons/:id/regenerate-narration` | Só a narração. |
| `GET` | `/api/lessons/:id/download/:kind` | `video` `audio` `captions` `thumbnail`. |
| `GET` | `/api/lessons/:id/download/slides.zip` | PNGs em ZIP. |

O render nunca depende de uma requisição HTTP aberta: `generate` responde na hora e o
progresso chega por SSE.

---

## Testes

```bash
npm test
```

67 testes cobrindo o que quebra em silêncio: segmentação de frases (decimais,
abreviações, reticências), cobertura das cenas sobre o roteiro, destilação de texto
para o slide, remoção de números inventados, timeline (encadeamento, pausas,
quantização por frame, capítulos), legendas (sem sobreposição, sem palavra perdida,
formato SRT/VTT) e utilitários de FFmpeg (progresso do encoder, ganho, lista de concat).

### Teste end-to-end

Com o `npm run dev` rodando:

```bash
node scripts/e2e.mjs           # roteiro curto
node scripts/e2e.mjs --long    # roteiro de ~10 minutos
node scripts/e2e.mjs --keep    # não apaga os artefatos no fim
```

Ele cadastra uma voz, cria a aula, gera tudo, confere o MP4/MP3/SRT/thumbnail com
FFprobe, edita uma cena e verifica que **só aquele** áudio foi regerado.

```bash
npm run test:cancel
```

Confere que cancelar no meio do render mata os processos FFmpeg (sem órfãos), devolve a
aula para rascunho e preserva o que já tinha sido gerado.

```bash
npm run test:fish
```

Testa só a integração com o Fish Audio, passo a passo: cria um clone de voz de verdade,
sintetiza uma frase, confere o áudio com FFprobe e apaga o clone no fim. É o primeiro
comando a rodar quando algo relacionado a voz parar de funcionar — a saída diz
exatamente qual chamada falhou.

Para rodar sem gastar créditos do Fish, use `FISH_MOCK=true` — a narração sai pela voz
do sistema operacional, com durações realistas.

### Galeria de slides

Para revisar o design sem gerar uma aula inteira:

```bash
npm run slides:preview                              # 16:9, Educacional
node scripts/slide-preview.mjs --aspect 9:16
node scripts/slide-preview.mjs --style dark
```

Renderiza um exemplo de cada um dos 16 layouts em `storage/preview/` e **avisa** quando
algum elemento passa da área segura — é assim que erros de layout são pegos antes de
virarem vídeo.

```bash
npm run slides:stress
```

Renderiza cada layout com **texto longo de verdade** — o tipo que um roteiro real
produz — e falha se algo for cortado, vazar da área útil ou cair numa coluna estreita
demais para a própria fonte. Aceita `--extremo` (texto ao dobro do limite), `--aspect`,
`--style` e `--save`.

O preview normal usa conteúdo curto e bem-comportado, então não pega essa classe de
defeito. Este pega.

```bash
npm run covers:preview
```

Renderiza variações de capa (com e sem parte, título curto e longo, e dois casos em que o
público-alvo e um parágrafo tentam vazar) mostrando exatamente o que foi pintado.

```bash
npm run test:audience
```

Planeja uma aula real com público definido e confirma que ele não aparece em nenhuma cena
nem na capa renderizada.

---

## Deploy

### Instância em produção

| | |
|---|---|
| URL | `https://SEU-DOMINIO.duckdns.org:8443` |
| Host | VPS Linux (Ubuntu 24.04) |
| Diretório | `/opt/ai-lesson-studio` |
| Projeto Compose | `ai-lesson-studio` |
| Acesso | senha em `APP_PASSWORD` (`deploy/.env` no servidor) |

Redeploy:

```bash
ssh usuario@SEU_SERVIDOR 'cd /opt/ai-lesson-studio && ./deploy/remote-deploy.sh deploy'
```

Também aceita `logs`, `status` e `stop`.

### Isolamento de outras stacks no mesmo host

Este servidor roda outro sistema (`bellas-crm`), cujo Caddy é dono das portas
**80 e 443**. O requisito é que um redeploy do Lesson Studio **não afete esse sistema,
nem por um instante**. Como isso é garantido:

- **Projeto Compose próprio** (`name: ai-lesson-studio` no compose). Todo comando
  `docker compose` aqui é filtrado por esse label — containers de outros projetos são
  invisíveis para ele.
- **Porta própria** (`8443`). As portas 80/443 não são tocadas, então o proxy do outro
  sistema nunca é recarregado nem reiniciado.
- **Rede e volumes próprios** (`als-net`, `als-*`).
- **Limites de recurso** no container (`ALS_CPU_LIMIT`, `ALS_MEM_LIMIT`), para o render
  de vídeo não competir pelo host.
- **Verificação automática**: `remote-deploy.sh` tira uma foto dos containers de
  terceiros antes e depois, e falha se algum tiver mudado de estado.

O script **nunca** usa `docker compose down` sem escopo, `--remove-orphans` ou
`docker system prune` — qualquer um deles poderia atingir outra stack.

Medido durante um redeploy real, sondando o outro sistema a cada 0,5 s:
**17/17 respostas 200, nenhuma falha.**

### Certificado

As portas 80 e 443 pertencem à outra stack, então os desafios ACME **HTTP-01** e
**TLS-ALPN-01** não estão disponíveis. A instância usa **DNS-01**, que valida por
registro TXT no DNS e não depende de porta nenhuma — Let's Encrypt legítimo, sem
encostar no proxy do outro sistema.

- Provedor: DuckDNS (gratuito)
- Imagem do Caddy recompilada com o plugin (`deploy/Dockerfile.caddy`), porque o
  binário oficial não traz provedores de DNS
- Renovação automática pelo Caddy

Alternar entre certificado interno e Let's Encrypt é uma variável no `deploy/.env`:

| `ALS_CADDYFILE` | Efeito |
|---|---|
| `Caddyfile.internal` | CA interna do Caddy, funciona sem token (aviso no navegador) |
| `Caddyfile.duckdns` | Let's Encrypt via DNS-01 (exige `DUCKDNS_TOKEN`) |

**Manutenção do DNS.** `deploy/duckdns-sync.sh` roda no cron a cada 5 minutos e
reafirma o IP do domínio. Sem isso, abrir o painel do DuckDNS de outra rede e clicar
em "update ip" reaponta o domínio para o IP daquele navegador e derruba o acesso.
Chamado do próprio servidor, o endpoint usa o IP de origem — o correto.

### Deploy manual (sem Docker)

O backend serve o frontend já compilado:

```bash
npm run build
NODE_ENV=production npm start
```

Nesse modo o Chromium abre a própria origem da API para renderizar os slides — não é
preciso subir dois serviços.

**Docker:** a imagem precisa de FFmpeg e das bibliotecas do Chromium. O caminho mais
curto é partir de `mcr.microsoft.com/playwright:v1.50.1-jammy`, instalar `ffmpeg` e
rodar `npx playwright install chromium`.

**Cuidados:**

- `STORAGE_DIR` precisa ser um volume persistente. Disco efêmero apaga as aulas.
- Render de vídeo é intensivo em CPU. Mantenha `LESSON_RENDER_CONCURRENCY=1` ou `2`.
- Chromium usa bastante memória compartilhada — `--shm-size=1g` no Docker.
- Nenhum timeout de HTTP importa: a geração roda em job interno.

---

## Solução de problemas

**"FFmpeg não encontrado"** — instale o FFmpeg ou defina `FFMPEG_PATH`/`FFPROBE_PATH`.
`npm run doctor` mostra o que foi encontrado.

**"Não consegui abrir a página de render"** — o frontend não está no ar ou está em
outra porta. Confira `WEB_PORT`/`WEB_ORIGIN`. Em produção, rode `npm run build` antes.
Se outro projeto já ocupa a porta, o Vite falha explicitamente (`strictPort`).

**"Chromium não encontrado"** — `npx playwright install chromium`.

**"FISH_API_KEY não configurada"** — pegue a chave em https://fish.audio/go-api/ e
ponha no `.env` da raiz como `FISH_API_KEY=...`. Reinicie o servidor.

**Narração falhou no meio** — as cenas anteriores continuam salvas. Clique em
**Tentar novamente**: só o que falta é gerado.

**Render demorado** — o custo está na codificação. `LESSON_VIDEO_PRESET=veryfast`
reduz bastante. Desligar as legendas evita a segunda passagem (sem elas a
concatenação é stream copy).

**Slides feios ou repetitivos** — quase sempre é falta de LLM. Configure
`GEMINI_API_KEY` e use **Recriar visual**, que refaz só os slides e preserva o áudio.

---

## Custo

O objetivo é operar perto de zero:

- Fish Audio no modelo gratuito por padrão, com trava contra modelo pago.
- FFmpeg e Chromium locais — nenhum serviço de render pago.
- Nenhuma geração de imagem por IA por padrão.
- LLM opcional; sem ele o sistema continua funcionando.

O único item que pode gerar cobrança é o LLM de planejamento (o de menor custo é
suficiente) e o Fish, caso você troque conscientemente para um modelo pago.

---

## Estado atual e próximos passos

**Pronto:** voz persistente, planejamento com e sem IA, narração cena por cena,
16 layouts, dois formatos, timeline por duração real, legendas, MP4/MP3/SRT/ZIP,
editor com regeneração por cena, cancelamento, versões de planejamento, duplicação.

**Preparado, ainda não construído:** agrupar aulas em cursos e módulos (tabelas já
existem), quizzes (o planner já tem o campo), legendas por palavra (a estrutura de
blocos já é a certa), provedores de imagem externos (biblioteca do usuário já funciona)
e animações internas dentro da cena.

---

## Autor

Tomáz Silva — [LinkedIn](https://www.linkedin.com/in/tomazsilvati) · [GitHub](https://github.com/TomazAug)
