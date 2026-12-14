# Vigor Fit

Aplicativo de treinamento em português brasileiro para adultos. Funciona como site responsivo e PWA, com ficha individualizada, cronômetro, histórico de cargas e recomendações locais. O primeiro acesso abre um painel de demonstração. Escolha **Criar meu perfil** para registrar seus próprios dados.

## Executar e testar

Use Node.js 24 e pnpm 11.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

O modo de desenvolvimento abre em [localhost:5173](http://localhost:5173). Para testar o cache offline e a hospedagem em subpasta, use o build de produção.

```sh
pnpm test
pnpm build
pnpm run preview:pages
```

Abra [localhost:4173/vigor-fit/](http://127.0.0.1:4173/vigor-fit/) e aguarde o primeiro carregamento online. Depois, abra uma aba interna como Treinos, coloque o navegador offline e recarregue a página.

Para executar os cenários de navegador depois do build:

```sh
pnpm exec playwright install chromium webkit
pnpm run test:browser
```

A suíte inclui Chromium e WebKit com configuração de iPhone. Instalação pela tela inicial e comportamento com o iPhone bloqueado ainda exigem teste no aparelho.

## Publicar no GitHub Pages

O projeto está em [Lk7pee/VIGORFIT](https://github.com/Lk7pee/VIGORFIT), com publicação em [Vigor Fit no GitHub Pages](https://lk7pee.github.io/VIGORFIT/).

1. Para publicar uma cópia, escolha um repositório público e selecione **GitHub Actions** em **Settings → Pages → Build and deployment**.
2. Envie as alterações à branch `main` e acompanhe **Actions → Publicar Vigor Fit**. O workflow instala as dependências pelo lockfile, roda os testes da lógica, gera `dist/` e publica o site. O endereço aparece no ambiente `github-pages`. [Configuração da origem de publicação](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

O Vite usa base relativa e as rotas ficam após `#`. O manifesto e o service worker ficam no mesmo diretório do app, com escopo restrito à subpasta em que foram publicados. Conteúdo e fontes essenciais são incluídos no cache durante o primeiro acesso online. Depois de uma atualização, feche as abas e reabra o app para que o novo cache seja ativado. [Guia de publicação do Vite](https://vite.dev/guide/static-deploy.html).

## Instalar no iPhone

Abra o endereço publicado no Safari. Use **Compartilhar → Adicionar à Tela de Início**, habilite **Abrir como App da Web** quando a opção estiver disponível e toque em **Adicionar**. Abra o Vigor Fit pelo novo ícone ainda conectado para preparar o cache. O cronômetro calcula o tempo pelo relógio ao voltar do segundo plano. O término é anunciado na tela e pode vibrar em navegadores compatíveis quando a sessão está aberta. [Instruções da Apple](https://support.apple.com/en-lamr/guide/iphone/iphea86e5236/ios).

## Fichas e progressão

- O gerador usa experiência, frequência, duração, objetivo, disponibilidade, foco, idade, afastamento e histórico para escolher divisão, volume, descanso e margem de esforço. Altura e peso dão contexto ao acompanhamento corporal. A carga inicial é registrada pelo usuário.
- A lista de exercícios cruza equipamentos confirmados, movimentos excluídos, barras livres e os grupos musculares a evitar, incluindo os secundários. As máquinas da academia são selecionadas individualmente.
- O retorno recebe uma fase de readaptação. **Treinos → Recalcular ficha** incorpora as informações de esforço e técnica do histórico recente. O perfil em demonstração tem dados fictícios, academia Selfit, máquinas e polias e barras bloqueadas. No perfil pessoal, marque Halteres apenas se quiser incluí-los.
- As sugestões de aumento de carga exigem duas sessões no topo da faixa, com a mesma carga, margem de esforço e técnica confirmada. A sugestão aparece na ficha e na execução, e o usuário decide a carga real. [Diretrizes de treino resistido para adultos do ACSM](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/).
- A ficha automática fica suspensa quando o usuário informa dor, lesão ou outra restrição que exige avaliação. Peça validação de um profissional habilitado quando houver limitações. O Vigor AI consulta regras locais para responder a perguntas sobre a ficha, esforço, trocas e retorno.

## Dados e privacidade

O perfil pessoal tem um armazenamento IndexedDB no navegador, versionado e separado pelo caminho de publicação. Quem pode abrir o mesmo perfil do navegador pode acessar os dados. A demonstração tem dados temporários em memória. O app pede autorização no cadastro e armazena somente as informações preenchidas e as atividades registradas. Fotos são opcionais e permanecem no dispositivo. A hospedagem entrega arquivos estáticos e as funções do aplicativo funcionam sem telemetria ou envio de registros.

**Perfil → Seus dados** permite exportar, restaurar ou apagar os dados locais. Guarde o backup em um local privado, pois o arquivo JSON inclui as fotos. Limpar os dados de navegação, trocar o navegador ou mudar o endereço de publicação pode exigir restauração manual. O armazenamento depende dos limites e das permissões do navegador. [Lei Geral de Proteção de Dados](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

## Estrutura

| Arquivos | Responsabilidade |
| --- | --- |
| `src/model.ts` e `src/storage.ts` | Validação dos modelos e persistência IndexedDB com controle de revisão |
| `src/catalog.ts` e `src/training.ts` | Catálogo extensível, elegibilidade, montagem, execução e progressão |
| `src/Recommend.tsx` | Assistente baseado em regras e histórico local |
| `src/App.tsx` e páginas | Navegação, cadastro, registros, gráficos e treinamento ao vivo |
| `public/` e `scripts/` | Manifesto, ícones, arte, cache offline e servidor de teste |
| `.github/workflows/deploy.yml` | Build e deploy por GitHub Actions |

As interfaces `LocalDataRepository` e `RecommendationService` definem os pontos de integração para uma futura camada de contas e sincronização com Supabase ou um provedor de IA com backend. A versão atual usa IndexedDB e o assistente local.

## Arte

A imagem de destaque `public/hero-treino.jpg` foi criada pela ferramenta integrada de geração de imagens. A referência visual do briefing foi interpretada a partir da descrição textual. O ícone usa um raio com um arco de progresso e está disponível nos tamanhos de instalação do manifesto.

Prompt da arte:

> Wide photorealistic editorial gym photography for an original Brazilian training dashboard hero, 2:1 landscape. A fit young adult man in a plain black athletic T-shirt, shown from a 3/4 rear angle on the RIGHT half only, leaning forward gripping a low dumbbell, eyes down focused, shoulders and muscular right arm picked out by dark saturated violet rim light. The body extends toward the lower right edge, head around x=74%. Moody black gym, a quiet violet haze behind him with a few fine indistinct equipment rails. Left half mostly near-black as intentional negative space for HTML copy. Premium low-key sports campaign photography, charcoal blacks, deep purple atmosphere, natural anatomy, accurate gym pose. No text, no logos, no UI, no watermark.
