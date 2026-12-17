# Vigor Fit

Aplicativo de treinamento em português brasileiro para adultos. Funciona como site responsivo e PWA, com ficha individualizada, cronômetro, histórico de cargas e recomendações locais. A entrada da versão 1.1 oferece cadastro, login e demonstração independente. Contas usam Supabase Auth e uma cópia offline por usuário.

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

Abra [localhost:4173/VIGORFIT/](http://127.0.0.1:4173/VIGORFIT/) e aguarde o primeiro carregamento online. Depois, abra uma aba interna como Treinos, coloque o navegador offline e recarregue a página.

Para executar os cenários de navegador depois do build:

```sh
pnpm exec playwright install chromium webkit
pnpm run test:browser
```

A suíte inclui Chromium e WebKit com configuração de iPhone. A integração completa é executada em CI com Supabase CLI 3.6, PostgreSQL, Auth, Storage e Edge Runtime. O cadastro e a sessão não dependem de envio de e-mail. Instalação pela tela inicial e comportamento com o iPhone bloqueado ainda exigem teste no aparelho.

## Publicar no GitHub Pages

O projeto está em [Lk7pee/VIGORFIT](https://github.com/Lk7pee/VIGORFIT), com produção em [Vigor Fit no GitHub Pages](https://lk7pee.github.io/VIGORFIT/). A branch `release/v1.1` valida a atualização sem alterar o site.

1. Para publicar uma cópia, escolha um repositório público e selecione **GitHub Actions** em **Settings → Pages → Build and deployment**.
2. O workflow **Validar e publicar Vigor Fit** roda testes unitários, testes de navegador com e sem Supabase de integração e gera `dist/`. O deploy exige a URL HTTPS e a chave publicável reais do Supabase nas variáveis do repositório. O endereço aparece no ambiente `github-pages`. [Configuração da origem de publicação](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

O workflow publica o aplicativo depois que os testes passam. O deploy não depende de serviço de e-mail.

O Vite usa base relativa e as rotas ficam após `#`. O manifesto e o service worker ficam no mesmo diretório do app, com escopo restrito à subpasta em que foram publicados. Conteúdo e fontes essenciais são incluídos no cache durante o primeiro acesso online. Depois de uma atualização, feche as abas e reabra o app para que o novo cache seja ativado. [Guia de publicação do Vite](https://vite.dev/guide/static-deploy.html).

## Instalar no iPhone

Abra o endereço publicado no Safari. Use **Compartilhar → Adicionar à Tela de Início**, habilite **Abrir como App da Web** quando a opção estiver disponível e toque em **Adicionar**. Abra o Vigor Fit pelo novo ícone ainda conectado para preparar o cache. O cronômetro calcula o tempo pelo relógio ao voltar do segundo plano. O término é anunciado na tela e pode vibrar em navegadores compatíveis quando a sessão está aberta. [Instruções da Apple](https://support.apple.com/en-lamr/guide/iphone/iphea86e5236/ios).

## Fichas e progressão

- O gerador usa experiência, frequência, duração, objetivo, disponibilidade, foco, idade, afastamento e histórico para escolher divisão, volume, descanso e margem de esforço. Altura e peso dão contexto ao acompanhamento corporal. A carga inicial é registrada pelo usuário.
- A lista de exercícios cruza equipamentos confirmados, movimentos excluídos, barras livres e os grupos musculares a evitar, incluindo os secundários. As máquinas da academia são selecionadas individualmente.
- O retorno recebe uma fase de readaptação. **Treinos → Recalcular ficha** incorpora as informações de esforço e técnica do histórico recente. O perfil em demonstração tem dados fictícios, academia Selfit, máquinas e polias e barras bloqueadas. No perfil pessoal, marque Halteres apenas se quiser incluí-los.
- As sugestões de aumento de carga exigem duas sessões no topo da faixa, com a mesma carga, margem de esforço e técnica confirmada. A sugestão aparece na ficha e na execução, e o usuário decide a carga real. [Diretrizes de treino resistido para adultos do ACSM](https://pmc.ncbi.nlm.nih.gov/articles/PMC12965823/).
- A ficha automática fica suspensa quando o usuário informa dor, lesão ou outra restrição que exige avaliação. Peça validação de um profissional habilitado quando houver limitações.

## Vigor AI

O chat usa WebLLM e WebGPU em um Web Worker, com respostas em português baseadas na ficha, nos equipamentos e nas séries registradas. O primeiro envio elegível inicia o carregamento do Qwen2.5 1,5B (cerca de 880 MB). Se houver limitação de GPU ou espaço, o app tenta o Qwen2.5 0,5B (cerca de 290 MB). O WebLLM grava os arquivos no armazenamento privado do navegador (OPFS onde disponível, com IndexedDB como alternativa). Quando o WebGPU está indisponível ou o carregamento falha, o assistente usa as regras locais de treino.

O IndexedDB guarda as últimas 50 trocas, com limite local de 10 perguntas por dia para cada conta e 3 na demonstração. Mensagens e dados de treino são processados no aparelho. A opção **Limpar conversa** apaga o histórico local sem renovar a cota. O chat sugere mudanças que o atleta pode confirmar na ficha.

Os testes de navegador simulam o carregamento e o streaming por padrão. Para testar o download real e a reabertura offline, defina `VIGOR_REAL_AI=1` em um ambiente com WebGPU e execute `pnpm run test:browser --project=chromium --headed -g "modelo real"` após o build.

## Supabase e autenticação

O build recebe `VITE_SUPABASE_URL` e `VITE_SUPABASE_PUBLISHABLE_KEY`. A chave publicável pode ir ao navegador. Credenciais privilegiadas pertencem ao ambiente das Edge Functions e nunca ao build. Sem a configuração pública, o aplicativo informa que a autenticação está indisponível.

- A migração `supabase/migrations/20261214090000_vigor_snapshots.sql` cria o registro versionado por usuário, as políticas RLS para leitura, criação, edição e exclusão e a função de gravação com controle de concorrência. O bucket `vigor-photos` é privado. As políticas limitam os objetos ao diretório do usuário e as fotos são baixadas com autorização, sem links públicos.
- A migração `supabase/migrations/20261214130000_private_two_account_auth.sql` registra a política inicial de cadastro privado. A migração `supabase/migrations/20261214152819_allow_unlimited_signup.sql` remove o limite de novas contas sem apagar contas existentes; o gancho do Supabase Auth passa a permitir cadastros e continua restrito ao servidor.
- A confirmação de e-mail fica desativada. O cadastro retorna uma sessão e leva direto ao perfil; o SDK mantém a sessão no navegador. Cada registro continua protegido por RLS e pertence ao `auth.uid()` da conta.
- A URL do aplicativo em produção é `https://lk7pee.github.io/VIGORFIT/`. Não há envio de e-mails de cadastro ou recuperação. Cada pessoa pode alterar a própria senha em Perfil. Para senha esquecida, a pessoa responsável redefine a senha do usuário pelo painel administrativo do Supabase; depois, o usuário deve alterá-la dentro do aplicativo.
- A Edge Function `delete-account` verifica a sessão e a senha atual antes de remover fotos e excluir a conta Auth. A exclusão do registro do atleta ocorre por chave estrangeira. O frontend envia apenas a solicitação do titular e não recebe credenciais privilegiadas.

## Dados e privacidade

Os registros ficam no Supabase e em uma cópia IndexedDB separada por conta e pelo caminho do app. Alterações locais entram na próxima sincronização. Se dois aparelhos editarem a mesma revisão, o aplicativo pede a escolha da versão. A exportação permite salvar a cópia local antes da escolha. O app pode mostrar uma cópia offline a um usuário cuja sessão real foi validada neste aparelho nos últimos sete dias. O servidor volta a verificar a sessão quando houver conexão.

Ao entrar com a primeira conta, o app oferece a importação de dados locais antigos. Quando já existe um perfil na nuvem, o usuário pode mesclar atividades e medidas preservando esse perfil e sua ficha. A demonstração tem dados fictícios temporários em memória e não participa da sincronização. As respostas do Vigor AI são calculadas no aparelho.

**Perfil → Seus dados** permite exportar, restaurar ou apagar os registros da conta. Guarde o backup em um local privado, pois o JSON inclui fotos. Sair da conta preserva os registros. A exclusão definitiva exige conexão e confirmação da senha. Os registros de outro dispositivo deixam de estar acessíveis no próximo acesso verificado ao servidor. Dados salvos apenas no aparelho, antes de sincronizar, dependem da preservação do armazenamento do navegador. [Lei Geral de Proteção de Dados](https://planalto.gov.br/ccivil_03/_ato2015-2018/2018/lei/l13709compilado.htm).

## Estrutura

| Arquivos | Responsabilidade |
| --- | --- |
| `src/model.ts`, `src/storage.ts`, `src/cloud.ts` e `src/useAccountData.ts` | Validação, IndexedDB por conta, armazenamento privado e sincronização versionada |
| `src/AuthPage.tsx`, `src/useAccess.ts` e `src/AccountPanel.tsx` | Entrada, sessão real do Supabase, configuração e gerenciamento da conta |
| `src/catalog.ts` e `src/training.ts` | Catálogo extensível, elegibilidade, montagem, execução e progressão |
| `src/Recommend.tsx`, `src/vigorChat.ts`, `src/vigorContext.ts` e `src/vigorEngine*.ts` | Chat, contingência por regras, contexto de treino, histórico local e inferência em Web Worker |
| `src/App.tsx` e páginas | Navegação, cadastro, registros, gráficos e treinamento ao vivo |
| `public/` e `scripts/` | Manifesto, ícones, arte, cache offline e servidor de teste |
| `supabase/` | Migração PostgreSQL, RLS, templates de e-mail e função de exclusão de conta |
| `.github/workflows/deploy.yml` | Build e deploy por GitHub Actions |

O service worker só responde por arquivos estáticos do próprio escopo. Requisições de sessão, dados e fotos vão diretamente ao Supabase.

## Arte

A imagem de destaque `public/hero-treino.jpg` foi criada pela ferramenta integrada de geração de imagens. A referência visual do briefing foi interpretada a partir da descrição textual. O ícone usa um raio com um arco de progresso e está disponível nos tamanhos de instalação do manifesto.

Prompt da arte:

> Wide photorealistic editorial gym photography for an original Brazilian training dashboard hero, 2:1 landscape. A fit young adult man in a plain black athletic T-shirt, shown from a 3/4 rear angle on the RIGHT half only, leaning forward gripping a low dumbbell, eyes down focused, shoulders and muscular right arm picked out by dark saturated violet rim light. The body extends toward the lower right edge, head around x=74%. Moody black gym, a quiet violet haze behind him with a few fine indistinct equipment rails. Left half mostly near-black as intentional negative space for HTML copy. Premium low-key sports campaign photography, charcoal blacks, deep purple atmosphere, natural anatomy, accurate gym pose. No text, no logos, no UI, no watermark.
