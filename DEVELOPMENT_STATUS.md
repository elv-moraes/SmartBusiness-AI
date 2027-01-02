# Business AI — Estado do desenvolvimento

Atualizado em 01/01/2027 na branch `feat/appointment-billing` de `elv-moraes/SmartBusiness-AI`. Consultar também o [protocolo de trabalho](AGENTS.md).

## Último checkpoint — PR #14 aberto para revisão — 01/01/2027

Na `feat/appointment-billing`, após [`0631027`](https://github.com/elv-moraes/SmartBusiness-AI/commit/0631027a1a4745688bef3f75ac413a548d4aee45), abri o [PR #14 — Cobrança de serviços vinculada aos atendimentos concluídos](https://github.com/elv-moraes/SmartBusiness-AI/pull/14) para a `main` em `5f1c5c6`. O GitHub confirmou a origem `feat/appointment-billing`, o destino `main`, os 28 arquivos da entrega e a descrição. O PR está aberto para revisão, sem conflitos na conferência inicial e com integração automática desativada. Este registro entra no próprio PR.

O último commit de código e testes permanece [`1e11dd1`](https://github.com/elv-moraes/SmartBusiness-AI/commit/1e11dd1f7a00d92145acc3fdf0d7634433abd9d8). `git diff --name-only 1e11dd1 HEAD` mostrou apenas este arquivo. `git diff --check main HEAD` passou. O GitHub não listou execuções de Actions para o push ou a abertura no SHA inicial. As validações foram locais. Dos 800 testes distintos aprovados na revisão, os 565 unitários foram repetidos antes da abertura. Os 235 E2E e o build não foram repetidos nesta etapa documental. Persistem os 11 alertas moderados das ferramentas de desenvolvimento e a necessidade de avaliar o tempo da migration em bases grandes.

Este checkpoint altera `DEVELOPMENT_STATUS.md`. Sem merge ou deploy.

## Histórico — Preparação do PR de cobrança de atendimentos — 01/01/2027

Na `feat/appointment-billing`, após [`cfd2e1b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/cfd2e1bb4893d688ab9e3e350533e3e965268013), confirmei no GitHub a base `main` em `5f1c5c6` e a branch com 15 commits à frente, nenhum atrás e 28 arquivos na comparação. A busca pela origem e pelo destino não encontrou outro PR. O último commit de código e testes é [`1e11dd1`](https://github.com/elv-moraes/SmartBusiness-AI/commit/1e11dd1f7a00d92145acc3fdf0d7634433abd9d8). O conteúdo de `backend` coincide com o da revisão.

Passaram `git status -sb` com árvore limpa, `git diff --check main HEAD`, `git diff --exit-code 1e11dd1 HEAD -- backend` e `git fsck --no-dangling --no-reflogs`. Repeti `npm test -- --runInBand` sem credenciais externas. Passaram 565 unitários em 38 suítes. Os 235 E2E e o build foram validados na revisão anterior do mesmo código. Mantêm-se os 11 alertas moderados de desenvolvimento e a necessidade de avaliar o tempo do índice e da chave estrangeira em bases grandes.

Este checkpoint altera `DEVELOPMENT_STATUS.md`. Sem merge ou deploy.

## Histórico — Revisão — Cobrança de atendimentos revisada e validada — 01/01/2027

Na `feat/appointment-billing`, após [`945bed8`](https://github.com/elv-moraes/SmartBusiness-AI/commit/945bed8da87a4c8d3807a1cd298bd1a099a34cdf), a revisão da diferença entre a `main` (`5f1c5c6`) e a entrega inicial (`e2bd5a5`) foi concluída. Último commit de código e testes [`1e11dd1`](https://github.com/elv-moraes/SmartBusiness-AI/commit/1e11dd1f7a00d92145acc3fdf0d7634433abd9d8). A revisão criou `backend/src/common/json-body.ts` e modificou oito arquivos, incluindo este registro. O [diff da branch](https://github.com/elv-moraes/SmartBusiness-AI/compare/main...feat/appointment-billing) inclui também o desenvolvimento original.

**800 testes distintos passaram**, com 565 unitários em 38 suítes e 235 E2E em 13 suítes. O acréscimo desde a entrega inicial foi de seis testes unitários e nove E2E. Os ensaios extras, a base anterior e as repetições não entram nessa soma.

- Corrigidos o registro indevido de uma cobrança padrão quando faltava um objeto JSON e os cancelamentos com motivos que o PostgreSQL não poderia preservar. Para cobrar apenas o serviço, enviar `{}` com `Content-Type: application/json`. Foram mantidos o cliente, o preço da reserva, a escolha explícita de materiais, a quantidade já consumida e o vínculo único inclusive depois de cancelar. A [especificação](docs/especificacoes/05-vendas.md) detalha a API. Pagamentos continuam separados.
- Revisados o acesso por perfis e empresa, a chave compartilhada com vendas diretas, a ordem das travas e o vínculo com a baixa original. `npm run test:e2e -- --runInBand`, as execuções aleatórias (20270101 e 1801) e `--maxWorkers=2 --randomize --seed=1305` passaram nas quatro bases de regressão. Após a atualização com dados, os 235 E2E também passaram em série. Passaram separadamente as suítes de cobrança (25), Vendas com Agenda e isolamento (69), Vendas com Agenda, permissões e Clientes (81) e os unitários de Vendas e Fornecedores (170).
- As quatro bases de regressão e as duas auxiliares passaram em `prisma migrate status` e `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. Conferidos os 18 checksums, o proprietário e a RLS das 13 tabelas de negócio, seis políticas de Vendas, quatro gatilhos, privilégios mínimos, bloqueio do histórico de migrations, `btree_gist` 1.8 e duas restrições de exclusão da Agenda. As tabelas de negócio ficaram vazias. Servidor encerrado e bases, cópias, registros de teste e credenciais descartáveis removidos.
- Os 165 arquivos rastreados do backend coincidem com a cópia limpa testada. Passaram `git diff --check main HEAD`, `git fsck --no-dangling --no-reflogs` e a conferência de 97 links relativos e 11 exemplos JSON antes do fechamento. Sem indícios de credenciais nos padrões verificados. Nenhuma mudança de dependências, schema ou migrations durante a revisão.
- Produção sem alertas na auditoria. Persistem 11 alertas moderados nas dependências de desenvolvimento, os avisos de VM Modules e proxy, e a necessidade de avaliar o tempo de criação do índice e da chave estrangeira em uma base grande. Os testes foram locais. Não houve integração nem publicação.

Este checkpoint altera `DEVELOPMENT_STATUS.md`. Sem merge ou deploy.

## Histórico — Revisão — Instalação limpa e atualização com dados da main — 01/01/2027

Na `feat/appointment-billing`, após [`1e11dd1`](https://github.com/elv-moraes/SmartBusiness-AI/commit/1e11dd1f7a00d92145acc3fdf0d7634433abd9d8), último commit de código e testes, a verificação em cópia limpa passou com Node 24.24.0, npm 11.21.3, Prisma 7.10.1 e PostgreSQL 18.4 locais. Sem alterações de dependências. `npm ci --no-fund --no-audit --prefer-offline` instalou 863 pacotes. Passaram Prisma `format --check`, `validate` e `generate`, ESLint sem correções e com zero avisos, Prettier nos arquivos TypeScript da entrega, `tsc --noEmit --incremental false`, `npm run build` e `node --check dist/main.js`.

- Passaram 565 testes unitários em 38 suítes com `npm test -- --runInBand`, em paralelo e ordem aleatória sem as configurações de banco e JWT (semente 130127), e com `npm run test:cov -- --runInBand`. Cobertura de 93,04% das linhas e 82,46% das ramificações. `npm audit --omit=dev` sem alertas. A auditoria completa saiu com código 1 pelos mesmos 11 alertas moderados de desenvolvimento.
- Em cópia da `main` com 17 migrations, 210 E2E passaram. Na versão revisada, 235 E2E passaram em cada base já verificada, com instalação nova em Fortaleza, Katmandu com isolamento padrão `REPEATABLE READ` e atualização da main em UTC. Prisma `migrate deploy` e `migrate dev` somente na instância descartável, sem divergências.
- A API compilada da main criou uma venda e concluiu o atendimento antes de aplicar a migration 18 em outra base. Após a atualização, `npm run start:prod` foi exercitado localmente sem acesso à conta de migrations. As três instalações, completa e com `npm ci --omit=dev` com e sem scripts, recusaram a configuração incompleta. Com as configurações válidas passaram saúde, Helmet, CORS, preflight, login, isolamento, consulta e reenvio da venda e do atendimento anteriores e cobrança sem alteração do estoque. Os pedidos inválidos deixaram a chave livre. O cancelamento repetido retornou uma única peça e preservou os R$ 24,95 da compra direta.
- Permanecem os avisos do npm sobre a opção de proxy e do Jest sobre VM Modules. O ensaio de atualização e as repetições não entram na soma de testes distintos.

Este checkpoint altera `DEVELOPMENT_STATUS.md`. Sem merge ou deploy.

## Histórico — Revisão — Conteúdo após descompactação — 01/01/2027

Na `feat/appointment-billing`, após [`be99f65`](https://github.com/elv-moraes/SmartBusiness-AI/commit/be99f6573fc2d205df3b11da8c98e93177e64dd5), este checkpoint de código completa a validação da entrada de cobrança. Um corpo vazio enviado com gzip ou somente com a marca de ordem de bytes pode chegar ao Express como `{}` mesmo quando o fluxo HTTP recebeu bytes. O parser agora identifica essas entradas depois da descompactação sem guardar o conteúdo. Apenas o comando de cobrança exige a presença do objeto. Permanecem Helmet, CORS, o limite padrão do Express e o ValidationPipe global.

A suíte HTTP usa a mesma configuração do parser e verifica recusa sem gravação, chave reutilizável, serviço sem acréscimos e desconto preservado em JSON compactado. Prettier, ESLint sem avisos nos arquivos deste passo, `tsc --noEmit --incremental false` e `git diff --check` passaram. `npm test -- --runInBand sales` passou em 100 testes e `npm run test:e2e -- --runInBand 'sales|appointment-billing'` em 56 testes. Nenhuma alteração de dependência, schema ou migration nesta revisão.

Este checkpoint altera `DEVELOPMENT_STATUS.md`, `backend/src/common/json-body.ts`, `backend/src/main.ts`, `backend/src/sales/sales.controller.ts`, `backend/test/appointment-billing.e2e-spec.ts`. Sem merge ou deploy.

## Histórico — Revisão — Cancelamento reprodutível com Unicode — 01/01/2027

Na `feat/appointment-billing`, após [`bd0779b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/bd0779b7c047078a2dbe97da6fb95983ac288801), este checkpoint de código corrige o motivo de cancelamento tanto em cobranças quanto em vendas diretas. A versão anterior aceitava sequências Unicode que o banco não conseguia reproduzir. Também aceitava 501 pontos de código no campo de 500 quando havia seletor de apresentação. O DTO agora conta pontos de código, rejeita sequências inválidas e mantém acentos e emojis válidos sem alterar o conteúdo após remover espaços nas extremidades.

Prettier, ESLint com zero avisos nos arquivos da etapa, `tsc --noEmit --incremental false` e `git diff --check` passaram. `npm test -- --runInBand sales` passou em 100 unitários. `npm run test:e2e -- --runInBand 'sales|appointment-billing'` passou nos 54 E2E. No cenário novo, dois pedidos inválidos mantiveram a venda, o saldo e a chave disponíveis. O motivo válido de 500 pontos de código permitiu reenvio idêntico com um único retorno físico.

Este checkpoint altera `DEVELOPMENT_STATUS.md`, `backend/src/sales/dto/sale.dto.ts`, `backend/src/sales/dto/sale.dto.spec.ts`, `backend/test/appointment-billing.e2e-spec.ts`, `docs/especificacoes/05-vendas.md`. Sem merge ou deploy.

## Histórico — Revisão — Entrada explícita para cobrar — 01/01/2027

Na `feat/appointment-billing`, após [`f2d798c`](https://github.com/elv-moraes/SmartBusiness-AI/commit/f2d798c914f9ed5c8db4737b1c15dd4da1e6820a), este é o checkpoint de código que impede o registro involuntário de uma cobrança com os valores padrão. O controller exige entrada JSON com dados recebidos, além do DTO e da chave. Um objeto `{}` continua permitindo cobrar o serviço sem materiais. A suíte confirma 400 para corpo ausente, vazio (normal e em blocos), texto e formulário. Cada recusa conserva o resumo do cliente e permite usar a mesma chave na requisição válida.

`prisma format --check`, `validate`, `generate`, Prettier, ESLint com zero avisos nos arquivos da etapa, `tsc --noEmit --incremental false` e `git diff --check` passaram. `npm test -- --runInBand sales` passou nos 95 unitários e `npm run test:e2e -- --runInBand 'sales|appointment-billing'` passou nos 53 testes em PostgreSQL isolado. Na cópia anterior, um cancelamento com substituto Unicode isolado gerou 201 com texto diferente e o mesmo pedido repetido retornou 409.

Este checkpoint altera `DEVELOPMENT_STATUS.md`, `backend/src/sales/sales.controller.ts`, `backend/src/sales/sales.controller.spec.ts`, `backend/test/appointment-billing.e2e-spec.ts`, `docs/especificacoes/05-vendas.md`. Sem merge ou deploy.

## Histórico — Revisão técnica iniciada com reprodução em ambiente isolado — 01/01/2027

Na `feat/appointment-billing`, após [`e2bd5a5`](https://github.com/elv-moraes/SmartBusiness-AI/commit/e2bd5a555e41cb6cd48bd04b48d8f00eceace766), o Git local estava limpo e o GitHub confirmou o mesmo HEAD. A base continua em `5f1c5c6` e o último commit de código e testes era `854a56b`. A entrega em revisão tem 26 arquivos. Conferi `git status -sb`, `git log`, `git diff --check main HEAD`, o contexto de AGENTS.md e o histórico. Preservei a regra de uma cobrança por atendimento, inclusive após cancelamento.

Em cópia limpa do ponto de partida, `npm ci --no-fund --no-audit --prefer-offline`, `npm test -- --runInBand` (559 unitários) e `npm run test:e2e -- --runInBand` (226 E2E) passaram. A instância PostgreSQL 18.4 isolada tem papéis distintos e 18 migrations na base inicial. Em ensaios adicionais com a API local, quatro casos de entrada sem objeto JSON explícito retornaram 201 e criaram cobranças. Texto e formulário podiam perder o desconto ou os materiais. A hipótese de venda anterior ao encerramento não se confirmou ao reter a chave de criação até a conclusão. A correção e a regressão final continuam pendentes.

Este checkpoint altera `DEVELOPMENT_STATUS.md`. Sem merge ou deploy.

## Histórico — Fase 5, cobrança de atendimentos pronta para revisão — 01/01/2027

Na `feat/appointment-billing`, após [`718197b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/718197b015f77623b8a5e621df0b164d2753a07a), a entrega do item 12 está pronta para revisão. Base `main` em `5f1c5c6`. Último commit de código e testes [`854a56b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/854a56b0cd72a21850e98b73a2479566142451b9). A alteração completa tem 4 arquivos novos e 22 modificados. Esta etapa atualiza o contexto do projeto, o roadmap, a arquitetura e o modelo de domínio.

**785 testes distintos passaram** em cópia limpa, com 559 unitários e 226 E2E. A [especificação de Vendas](docs/especificacoes/05-vendas.md) descreve `POST /sales/appointments/:appointmentId`. O preço vem da reserva. A gestão escolhe as peças cobradas à parte, pelo preço de catálogo da cobrança e pela quantidade já consumida. O cancelamento mantém o vínculo único e permite devolver somente as unidades cobradas que retornaram de fato. A cobrança não registra pagamento. Conferir as decisões sobre peças incluídas e cancelamento antes de uma futura integração.

- Em quatro bases PostgreSQL 18.4, conferidos os 18 checksums e a conclusão das migrations, as 13 tabelas de negócio vazias com RLS e proprietário correto, as seis políticas de Vendas, os quatro gatilhos de integridade verificados e os privilégios de leitura e inserção do runtime. A API não tem execução direta das funções nem acesso ao histórico do Prisma. Preservados `btree_gist` 1.8 e as duas exclusões da Agenda. O servidor foi encerrado e os bancos, arquivos de teste externos ao repositório e segredos temporários foram removidos.
- `git diff --check main`, `git diff --exit-code 854a56b -- backend` e `git fsck --no-dangling --no-reflogs` passaram. Os 164 arquivos rastreados do backend correspondem à cópia validada. Sem alterações em dependências ou migrations anteriores. Conferidos 96 links relativos e 11 exemplos JSON em 12 arquivos Markdown antes do registro final. Sem indícios de credenciais nos padrões verificados.
- Auditoria de produção sem alertas. Permanecem 11 alertas moderados nas ferramentas de desenvolvimento, o aviso experimental do Jest e o aviso de configuração de proxy do npm. Antes de usar em base grande, avaliar a janela para o índice único e a validação da chave estrangeira. Nenhuma ação em produção.

Este checkpoint altera `DEVELOPMENT_STATUS.md`, `README.md`, `AGENTS.md`, `docs/02-roadmap-de-desenvolvimento.md`, `docs/03-decisoes-de-arquitetura.md`, `docs/04-modelo-de-dominio.md`. Sem merge ou deploy.

## Histórico — Contrato da API e validação integral — 01/01/2027

Na `feat/appointment-billing`, após [`854a56b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/854a56b0cd72a21850e98b73a2479566142451b9), último commit de código, documentei o fluxo da Agenda até o comprovante, os materiais opcionais, os indicadores do cliente e as regras de cancelamento e de integridade no PostgreSQL. Conferidos 41 links relativos e 11 exemplos JSON em sete arquivos Markdown incluindo o registro. `git diff --check main` passou.

**785 testes distintos passaram na cópia limpa de `854a56b`**, incluindo 559 unitários em 38 suítes e 226 E2E em 13 suítes. Foram executados `npm ci --no-fund --no-audit --prefer-offline`, Prisma `format --check`, `validate` e `generate`, ESLint completo com zero avisos e sem correção, Prettier nos TypeScript alterados, `tsc --noEmit --incremental false`, `npm run build` com verificação de sintaxe, `npm test -- --runInBand`, `npm run test:cov -- --runInBand` e `npm run test:e2e -- --runInBand`. Cobertura unitária de 93,32% das linhas e 82,77% das ramificações. As quatro bases passaram em `prisma migrate status` e `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` com 18 migrations. Os avisos de desenvolvimento permanecem.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `docs/especificacoes/05-vendas.md`, `docs/especificacoes/06-clientes.md`, `docs/especificacoes/07-servicos-e-agenda.md`, `docs/especificacoes/03-movimentacoes-de-estoque.md`, `docs/banco-de-dados/06-rls-vendas.md`, `docs/banco-de-dados/07-rls-clientes.md`. Sem merge ou deploy.

## Histórico — Compatibilidade com a main, regressão e reenvios — 01/01/2027

Na `feat/appointment-billing`, após [`b382994`](https://github.com/elv-moraes/SmartBusiness-AI/commit/b382994ed810cc7dea59a3d726539cdcb14b7c2b), acrescentei dez testes unitários no último checkpoint de código para a ordem das travas, rejeição antecipada de dados incompatíveis, associação da baixa e idempotência dos dois tipos de venda. Prettier, ESLint sem avisos, `tsc --noEmit --incremental false`, `git diff --check` e `npm test -- --runInBand sales` passaram, com 94 testes em 4 suítes.

- Em uma cópia limpa de `b382994`, `npm ci --no-fund --no-audit --prefer-offline` instalou 863 pacotes. Prisma Client, `prisma validate`, `prisma format --check`, ESLint completo sem correção, Prettier nos arquivos alterados, TypeScript, `npm run build` e `node --check dist/main.js` passaram. Os 549 unitários dessa cópia passaram também com cobertura. Os dez casos adicionais serão incluídos na contagem final.
- Em base isolada com 17 migrations, a API da `main` criou uma venda de R$ 24,95 e concluiu um atendimento usando as duas peças restantes. A migration 18 passou com esses dados. A API atualizada preservou o comprovante e os reenvios antigos. Cobrar R$ 199,90 manteve o saldo zero e o histórico de estoque. O cliente totalizou R$ 224,85. Cancelar a cobrança e devolver uma peça deixou uma unidade e R$ 24,95 em compras válidas.
- `npm run test:e2e` passou nos 226 testes de 13 suítes em cada uma das quatro bases locais de `b382994`. Execução sequencial limpa, dois workers após a atualização com dados (semente 1305), Katmandu com isolamento padrão `REPEATABLE READ` (20270101) e UTC (1801). O ensaio temporário de atualização e as repetições não entram na soma.
- `npm audit --omit=dev` passou sem alertas. `npm audit` saiu com código 1 e 11 alertas moderados de desenvolvimento na cadeia de ferramentas de teste e build. Nenhuma dependência mudou. Permanecem os avisos de VM Modules no Jest e da opção de proxy no npm.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `backend/src/sales/sales.service.spec.ts`. Sem merge ou deploy.

## Histórico — Restrições do PostgreSQL e limite de materiais — 01/01/2027

Na `feat/appointment-billing`, após [`64c4f53`](https://github.com/elv-moraes/SmartBusiness-AI/commit/64c4f53d25c09a3af074d8e77817361c74400965), este é o último checkpoint de código. Ampliei a suíte com quatro testes SQL usando a conta real da API e um ensaio com 100 produtos no preço e na quantidade máximos. O banco rejeitou vínculo entre empresas, venda repetida após cancelamento, divergências de cliente e subtotal, material alheio, quantidade ou preço adulterado, acréscimo posterior de item, baixa duplicada e retorno excessivo ou sem cancelamento. A soma exata com desconto foi `2147483646997852516392.89`, com a mesma identificação das 100 baixas inclusive no reenvio em ordem inversa.

`npm run test:e2e -- --runInBand appointment-billing` passou nos 16 testes em PostgreSQL isolado. Prettier, ESLint com zero avisos, `tsc --noEmit --incremental false` e `git diff --check` passaram. Ainda faltam o ensaio de atualização com dados anteriores, a revisão da documentação e a regressão integral.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `backend/test/appointment-billing.e2e-spec.ts`. Sem merge ou deploy.

## Histórico — Concorrência, estoque e autorização por HTTP — 01/01/2027

Na `feat/appointment-billing`, após [`64205e9`](https://github.com/elv-moraes/SmartBusiness-AI/commit/64205e9429a282f1e0910d0dbc76c306d8e3a617), este é o último checkpoint de código. A nova suíte usa a API real com duas empresas temporárias. Confere o valor histórico após desativação do serviço e cliente, escolha e preço das peças, saldo já zerado, devolução parcial, indicadores, filtros, reenvio após cancelamento e restrições de acesso com o token anterior. Também reproduz a corrida entre conclusão e cobrança, chaves diferentes para um atendimento e conflito com venda direta.

Em PostgreSQL local, `npm run test:e2e -- --runInBand appointment-billing` passou nos 11 testes. Corrigi quatro avisos de tipagem de matchers na primeira execução do lint. Prettier, ESLint com zero avisos, `tsc --noEmit --incremental false` e `git diff --check` passaram. Faltam os testes negativos da migration com o papel de runtime, a documentação e a regressão completa.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `backend/test/appointment-billing.e2e-spec.ts`. Sem merge ou deploy.

## Histórico — Cobrança pela API de Vendas — 01/01/2027

Na `feat/appointment-billing`, após [`cd025e6`](https://github.com/elv-moraes/SmartBusiness-AI/commit/cd025e627fa290f920549c963cfb3fbe584bf0e2), este é o último checkpoint de código. `POST /sales/appointments/:appointmentId` usa autenticação, acesso de gestão e a chave de criação das vendas. A transação bloqueia o atendimento, verifica conclusão e unicidade e recupera cliente, preço e quantidades. A venda não cria baixa. O comprovante mostra o serviço e os identificadores das baixas das peças cobradas. Apenas a gestão recebe os vínculos e filtra por `appointmentId`.

Prettier, ESLint sem avisos nos arquivos desta etapa, `tsc --noEmit --incremental false` e `git diff --check` passaram. Em `npm test -- --runInBand sales` passaram 84 testes de 4 suítes. Em PostgreSQL, `npm run test:e2e -- --runInBand 'sales|appointments|permissions|customers'` passou nos 81 testes existentes de 4 suítes. O primeiro ensaio indicou consultas simultâneas na mesma conexão. Após rastrear com `node --trace-deprecation`, separei a leitura do serviço no mesmo tx e repeti os testes sem o aviso do driver. Permanece o aviso experimental do Jest. Os cenários HTTP da nova rota e SQL específico ainda não foram validados.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `backend/src/sales/sale-order.ts`, `backend/src/sales/sales.service.ts`, `backend/src/sales/sales.controller.ts`, `backend/src/sales/sales.controller.spec.ts`, `backend/src/sales/sales.service.spec.ts`. Sem merge ou deploy.

## Histórico — Contrato e cálculo da cobrança — 01/01/2027

Na `feat/appointment-billing`, após [`3faed87`](https://github.com/elv-moraes/SmartBusiness-AI/commit/3faed877c5dac8bc4859af9f9d003e2218a520d0), este é o último checkpoint de código. `BillAppointmentDto` recebe desconto fixo e, opcionalmente, até 100 identificadores únicos de materiais. Reutiliza a validação de produtos extraída de Fornecedores. O DTO rejeita dados de cliente, preço, total ou quantidades enviados pelo solicitante. O cálculo soma o serviço em centavos antes de aplicar o desconto sobre o subtotal inteiro. A venda direta continua exigindo itens.

Prettier, ESLint sem avisos nos arquivos alterados, `tsc --noEmit --incremental false` e `git diff --check` passaram. `npm test -- --runInBand 'sale|supplier'` passou nos 151 testes de 7 suítes. A rota de cobrança e a aplicação do filtro por atendimento ainda estão pendentes. Nenhum E2E novo foi executado neste passo.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `backend/src/common/dto/product-ids.ts`, `backend/src/suppliers/dto/supplier.dto.ts`, `backend/src/sales/dto/sale.dto.ts`, `backend/src/sales/dto/sale.dto.spec.ts`, `backend/src/sales/sale-pricing.ts`, `backend/src/sales/sale-pricing.spec.ts`. Sem merge ou deploy.

## Histórico — Vínculo entre venda e atendimento — 01/01/2027

Na `feat/appointment-billing`, após [`3bba977`](https://github.com/elv-moraes/SmartBusiness-AI/commit/3bba9775fc4fc9e8e3df120f6374a9186c455fbc), este é o último checkpoint de código. A migration 18 é aditiva. Ela preserva vendas diretas, restringe a cobrança a um atendimento concluído da mesma empresa e cliente e limita a uma venda por atendimento. O banco confere o subtotal e os materiais selecionados, impede novo débito `SALE` e admite `SALE_RETURN` limitado ao consumo original no cancelamento.

Antes de criar a migration executei `prisma format`, `prisma validate`, `prisma generate` e `prisma migrate diff --script` contra a base local das 17 migrations. Em PostgreSQL 18 isolado, com papéis distintos, `prisma migrate deploy`, `migrate status` e `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` passaram tanto na atualização como na instalação limpa. Apenas bancos locais de teste receberam SQL. Na base nova, `npm run test:e2e -- --runInBand 'sales|appointments|tenant-rls'` passou nos 69 testes existentes das três suítes. `git diff --check` limpo. Ainda faltam a rota e os testes específicos das restrições, da concorrência e do retorno físico.

Arquivos deste checkpoint: `DEVELOPMENT_STATUS.md`, `backend/prisma/schema.prisma`, `backend/prisma/migrations/20270101230000_appointment_billing/migration.sql`. Sem merge ou deploy.

## Histórico — Fase 5, início da cobrança de atendimentos — 01/01/2027

A branch `feat/appointment-billing` nasceu da `main` em `5f1c5c6`, último commit de código. Recuperei de [`ab20a5b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/ab20a5b7aa742d34e2f09b22b530a9328cffc7f6) o histórico de validação da integração de Fornecedores. Somente `DEVELOPMENT_STATUS.md` mudou aqui. A autorização cobre os checkpoints nesta branch. Sem merge ou deploy.

- Conferidos os SHAs no GitHub, `git status -sb`, `git log -1`, `git diff --exit-code main HEAD` e `git diff --stat feat/suppliers`. A árvore inicial coincide com a da main e o único delta anterior é documental.
- Escopo do item 12 do [roadmap](docs/02-roadmap-de-desenvolvimento.md) da Fase 5: vincular uma venda ao atendimento concluído, preservar cliente e preço da execução, permitir cobrar materiais já consumidos sem repetir a baixa e controlar reenvios e concorrência por empresa. Pagamento permanece uma etapa separada.
- Ainda sem mudanças de código ou novos testes. Riscos a validar em PostgreSQL isolado incluem duplicidade, vazamento de dados de agenda, alterações de catálogo e devolução indevida de material.

## Histórico — PR #13 integrado e validado na main — 01/01/2027

O [PR #13 de Fornecedores](https://github.com/elv-moraes/SmartBusiness-AI/pull/13) foi integrado por squash na `main` em [`5f1c5c6`](https://github.com/elv-moraes/SmartBusiness-AI/commit/5f1c5c6f6e0e01932a694e015cb7343e282fa958), último commit de código. O GitHub confirma o merge e a assinatura. O [diff da integração](https://github.com/elv-moraes/SmartBusiness-AI/pull/13/files) tem 14 arquivos novos e 15 modificados. Os checkpoints após o merge alteraram somente `DEVELOPMENT_STATUS.md` na `feat/suppliers`. Nenhum deploy foi realizado.

**733 testes distintos passaram na main**, com [523 unitários](https://github.com/elv-moraes/SmartBusiness-AI/commit/c73eb532af9d7a6f2ee402cd93523d8d02865a3c) e [210 E2E](https://github.com/elv-moraes/SmartBusiness-AI/commit/9f27c23debf7184b68da59d6f2e671ebdb5a76ea). Os resultados foram obtidos em cópias limpas do commit integrado. As repetições e os testes da base anterior ficam fora da soma. Os comandos de instalação, lint, build, cobertura, auditoria e testes estão nos dois checkpoints a seguir.

- As quatro bases locais passaram em `prisma migrate status` e `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code`. Conferidos os 17 checksums e a conclusão das migrations, a propriedade e o isolamento por RLS das 13 tabelas, as seis políticas de Fornecedores, as permissões por coluna, `btree_gist` 1.8 e as duas restrições de exclusão da agenda. A conta da API recebeu 42501 ao consultar o histórico de migrations. Todas as tabelas de negócio ficaram vazias ao fim dos testes. O servidor local foi encerrado e as bases, credenciais e cópias temporárias desta validação foram removidas.
- Conferidos os 190 arquivos rastreados da cópia testada contra `5f1c5c6`. Nos 29 arquivos da integração, 80 links relativos e dois exemplos JSON válidos, sem indícios de credenciais reais nos padrões verificados. `git diff --check 22509d2 main`, `git diff --exit-code dbb2943 main` e `git fsck --no-dangling --no-reflogs` passaram.
- O GitHub não listou execuções de Actions de push ou PR nem verificações de status no SHA integrado. A auditoria de produção não encontrou alertas. Permanecem 11 alertas moderados de desenvolvimento, o aviso experimental de VM Modules no Jest e a necessidade de `btree_gist` em uma implantação futura.

## Validação da main — PostgreSQL, HTTP e regressão — 01/01/2027

Na `main` em [`5f1c5c6`](https://github.com/elv-moraes/SmartBusiness-AI/commit/5f1c5c6f6e0e01932a694e015cb7343e282fa958), último commit de código, passaram **210 testes E2E em 12 suítes** tanto na instalação nova quanto na base atualizada. O total com os [523 unitários](https://github.com/elv-moraes/SmartBusiness-AI/commit/c73eb532af9d7a6f2ee402cd93523d8d02865a3c) é de **733 testes distintos**. Na `feat/suppliers`, este checkpoint modifica somente `DEVELOPMENT_STATUS.md`. Sem deploy.

- PostgreSQL 18.4 descartável, conexões locais separadas para a aplicação e as migrations. `prisma migrate deploy` somente nas bases locais, `migrate dev` em base nova, `migrate status` e `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` sem divergências. Aplicadas 17 migrations do zero em três bases. Na quarta, a versão `22509d2` passou nos 179 E2E com 16 migrations. Somente a migration de Fornecedores foi aplicada depois que a API anterior criou o produto e registrou a entrada de cinco unidades.
- `npm run test:e2e -- --runInBand`, repetição com `--randomize --showSeed --seed=20270101`, execução com `--maxWorkers=2` e repetição com semente 130127 no banco em Katmandu, isolamento padrão `REPEATABLE READ` e processo em Fortaleza passaram com 210 testes cada. Aprovados também os recortes de Fornecedores (31 E2E e 70 unitários), Fornecedores com Clientes e isolamento (54 E2E) e Fornecedores com DTO de Clientes e alertas (147 unitários). Permanece o aviso experimental de VM Modules.
- `npm run start:prod` apenas em processo local sem acesso à conexão de migrations. A ausência da configuração obrigatória impediu a inicialização nas três instalações. Com as configurações de teste, passaram a inicialização completa e as reduzidas com e sem scripts de instalação. Conferidos saúde, CORS, preflight, cabeçalhos, login, rotas privadas e acesso isolado de duas empresas. Produto e movimentação preservados após a atualização. O reenvio manteve cinco unidades e um único lançamento. Com 101 produtos, a segunda página trouxe o último e a remoção de 100 vínculos preservou esse item na versão 3.

## Validação da main após o PR #13 — instalação e testes unitários — 01/01/2027

O GitHub integrou o [PR #13](https://github.com/elv-moraes/SmartBusiness-AI/pull/13) por squash na `main` em [`5f1c5c6`](https://github.com/elv-moraes/SmartBusiness-AI/commit/5f1c5c6f6e0e01932a694e015cb7343e282fa958), último commit de código, com assinatura verificada pelo GitHub. O PR foi fechado como integrado. O PR alterou 29 arquivos (14 novos e 15 modificados). A árvore integrada é idêntica à do [checkpoint preventivo](https://github.com/elv-moraes/SmartBusiness-AI/commit/dbb2943ef9735c3547f1b88333ce0702ba190a50). Este registro é a única alteração na `feat/suppliers` após a integração. Sem deploy.

- Passaram `git diff --exit-code dbb2943 main`, `git diff --exit-code dfa46ea main -- backend`, `git diff --check 22509d2 main` e `git fsck --no-dangling --no-reflogs`. O GitHub não listou execuções de Actions de push ou PR nem verificações de status no SHA integrado.
- Cópias limpas do commit integrado com Node.js 24.24.0 e npm 11.21.3. `npm ci` instalou 863 pacotes e `npm ci --omit=dev` instalou 284, com e sem scripts. Passaram `npm ls --all`, `npm ls --omit=dev --all` e verificação positiva e negativa de senha sintética com Argon2.
- Prisma 7.10.1 passou em `format`, `validate` e `generate`. Prettier nos 17 arquivos TypeScript do PR, ESLint sem correções e `npm run lint -- --max-warnings=0` aprovados. Fontes, testes, os 21 arquivos gerados, schema e lockfile preservados. Passaram `tsc --noEmit --incremental false` nas duas configurações, `npm run build` sem credenciais e `node --check dist/main.js`.
- `npm test -- --runInBand` e repetição com `--randomize --showSeed --seed=130127` passaram com 523 testes em 38 suítes sem credenciais externas. `npm run test:cov` com todos os unitários e coleta em Fornecedores, contatos compartilhados e filtro de alertas cobriu 150/150 linhas, 164/164 instruções, 40/40 funções e 77/84 ramificações. Base anterior `22509d2` com 453 unitários aprovados.
- `npm audit --omit=dev` terminou com código 0 e nenhum alerta. `npm audit` retornou 1 pelos mesmos 11 moderados em ferramentas de desenvolvimento do Jest e do Nest CLI. Todos os caminhos indicados estão marcados como desenvolvimento no lockfile.

## Integração de Fornecedores no PR #13 — 01/01/2027

O responsável autorizou o merge do [PR #13](https://github.com/elv-moraes/SmartBusiness-AI/pull/13) na `main` e a repetição das validações no commit integrado. A página do PR registra o resultado do merge. Consulte os [checkpoints posteriores à integração na branch de desenvolvimento](https://github.com/elv-moraes/SmartBusiness-AI/blob/feat/suppliers/DEVELOPMENT_STATUS.md) para acompanhar a validação. Deploy fora do escopo.

Antes da integração, a cópia local de `feat/suppliers` estava limpa em `7a5c695`, mesmo SHA do GitHub. Último commit de backend em `dfa46ea`. Apenas `DEVELOPMENT_STATUS.md` muda neste checkpoint preventivo. A base `22509d2` era ancestral da branch. Passaram `git status -sb`, `git log -1`, `git diff --check main HEAD`, `git diff --exit-code dfa46ea HEAD -- backend` e `git fsck --no-dangling --no-reflogs`. O GitHub informou que o PR era integrável, sem comentários ou revisões pendentes. Os 733 testes registrados abaixo correspondem à revisão anterior ao merge.

## Histórico — revisão do PR #13 concluída em 01/01/2027

O [PR #13 de Fornecedores](https://github.com/elv-moraes/SmartBusiness-AI/pull/13) permanece aberto em rascunho na `feat/suppliers`, com base na `main` em `22509d2`. O último código da API está em `ac67be5` e o último commit do backend em [`dfa46ea`](https://github.com/elv-moraes/SmartBusiness-AI/commit/dfa46ea3534b392d9497e6c0271078347d73b505). Este checkpoint atualiza este registro, o [contrato de Fornecedores](docs/especificacoes/08-fornecedores.md) e o [guia de concorrência e RLS](docs/banco-de-dados/09-rls-fornecedores.md). Descrição do PR atualizada. Sem merge nem deploy.

**733 testes distintos aprovados** em cópia limpa de `dfa46ea`, sendo 523 unitários e 210 E2E. São seis testes a mais que na abertura do PR e 101 a mais que na base. As repetições não entram na contagem.

| Verificação | Resultado |
| --- | --- |
| `npm ci`, `npm ls --all`, `npm ci --omit=dev` com e sem scripts, `npm ls --omit=dev --all` | 863 pacotes na instalação completa e 284 na reduzida. Node.js 24.24.0 e npm 11.21.3. Argon2 aceitou a senha sintética correta e recusou a incorreta. |
| `prisma format`, `validate`, `generate`, `migrate deploy` apenas nos bancos locais, `migrate dev` em banco novo, `migrate status` e `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Prisma 7.10.1. Instalação nova e atualização de 16 para 17 migrations aprovadas. PostgreSQL 18.4 com `btree_gist` 1.8. As quatro bases passaram sem diferenças estruturais. |
| Prettier nos 17 arquivos TS do PR, ESLint sem correções, `npm run lint -- --max-warnings=0`, `tsc --noEmit --incremental false` com as duas configurações, `npm run build` e `node --check dist/main.js` | Aprovados. Sem mudanças em fontes, testes, cliente gerado ou schema. Build sem credenciais. |
| `npm test -- --runInBand` com e sem `--randomize --showSeed --seed=130127` | 523 testes em 38 suítes, sem configuração externa do banco ou JWT. |
| `npm run test:e2e -- --runInBand` nos bancos novo e atualizado, ordem aleatória com semente 20270101, `--maxWorkers=2` e execução com semente 130127 no banco em Katmandu com `REPEATABLE READ` e processo em Fortaleza | 210 testes em 12 suítes em cada execução. |
| `npm run test:cov` com todos os unitários e coleta restrita a Fornecedores, DTO compartilhado de contatos e filtro de alertas | 150/150 linhas, 164/164 instruções, 40/40 funções e 77/84 ramificações. |

O ensaio com `npm run start:prod` local usou apenas a conta de runtime. Na versão da main, o login, o produto e a entrada de cinco unidades antecederam a atualização. Após a migration, o produto e a movimentação coincidiram com os originais. O reenvio preservou as cinco unidades. Conferidos também saúde da API, cabeçalhos, CORS, autenticação, isolamento entre empresas, filtro de reposição e paginação. Com 101 produtos vinculados em dois lotes, remover 100 preservou o último e avançou a versão para 3. A inicialização sem a configuração obrigatória foi recusada.

As quatro bases passaram na conferência dos 17 checksums, RLS e proprietário das 13 tabelas, seis políticas de Fornecedores, privilégios e acesso negado ao histórico de migrations. As tabelas de negócio ficaram vazias e o PostgreSQL de teste foi encerrado. Nos 29 arquivos do PR, foram conferidos 81 links relativos e dois exemplos JSON. Não foram identificados padrões de credenciais reais nas verificações executadas. `git diff --check main HEAD` e `git fsck --no-dangling --no-reflogs` passaram. O GitHub não listou execuções de Actions de push ou PR nem verificações de status para `dfa46ea`.

A auditoria das dependências de produção não encontrou alertas. Permanecem os 11 alertas moderados de desenvolvimento, o aviso experimental de VM Modules e o requisito de `btree_gist`. A integração do PR depende do responsável.

## Fornecedores — testes unitários sem credenciais externas — 01/01/2027

Na `feat/suppliers`, última alteração de API em `ac67be5` e dos testes HTTP em [`88b0b83`](https://github.com/elv-moraes/SmartBusiness-AI/commit/88b0b831e7bbb54c8387603af6e32b88f5a3fabf). Alterados apenas `backend/src/app.module.spec.ts` e este registro. O teste de compilação do módulo passou a fornecer uma configuração local em memória, sem senha, com chave efêmera e sem modificar o ambiente do processo. O teste confere o provedor JWT e o método de contexto da empresa no cliente Prisma. A configuração da aplicação em execução permanece obrigatória.

- Na instalação limpa de `88b0b83`, `npm test -- --runInBand` sem configuração de banco falhou em 1 de 523 testes. Reproduzido isoladamente o mesmo erro na `main`. Com o banco configurado os 523 passavam. Uma asserção intermediária por classe não funcionou com o cliente Prisma. Após verificar o método público, o teste isolado e os 523 unitários em 38 suítes passaram sem configuração externa. Prettier, ESLint sem avisos, TypeScript e `git diff --check main` aprovados.
- Em `88b0b83`, instalação limpa, Prisma, ESLint com e sem correções, TypeScript geral e de build, Prettier e build passaram. Os 210 E2E em 12 suítes passaram em série, em ordem aleatória com semente 20270101, com dois workers e no banco em Katmandu com isolamento padrão `REPEATABLE READ` e semente 130127. Com banco configurado e 16 migrations, a base `22509d2` passou em 453 unitários e 179 E2E.
- `npm audit --omit=dev` saiu com 0 e nenhum alerta. `npm audit` saiu com 1 por 11 moderados de Jest e Nest CLI, todos marcados como desenvolvimento no lockfile. Permanece o aviso experimental de VM Modules no Jest. Ainda falta validar a atualização com dados, o processo compilado e a árvore final.

## Fornecedores — lotes e revogação durante a edição — 01/01/2027

Em `feat/suppliers` após [`ac67be5`](https://github.com/elv-moraes/SmartBusiness-AI/commit/ac67be5b2af519b9e21ff5c721e58c2627ff5e21), último código da API. Alterados `backend/test/suppliers.e2e-spec.ts` e este registro. Nenhuma alteração de permissões, schema ou dependências.

- O novo teste HTTP confirma 400 para 101 identificadores nas três listas. Lotes de 100 funcionaram no cadastro, na remoção e na inclusão. Com mais um vínculo, o item 101 apareceu sozinho na segunda página. A remoção excessiva preservou os 101 vínculos e a versão.
- Em dois testes, uma segunda conexão de runtime atualizou a conta do gerente. O teste só confirmou a alteração depois de observar a transação HTTP aguardando a trava no PostgreSQL. A perda do perfil retornou 403 e a desativação, 401. O cadastro, a versão e o vínculo original foram preservados nos dois casos. A desativação concorrente do produto continua retornando 409.
- PostgreSQL 18.4 descartável com `btree_gist` 1.8, 17 migrations locais e papéis separados. `prisma migrate status` e `migrate diff` passaram no banco novo. `npm run test:e2e -- --runInBand suppliers` passou com 31 testes, inclusive na repetição com banco em Katmandu, isolamento padrão `REPEATABLE READ` e semente 130127. Com `suppliers customers tenant-rls --randomize --showSeed --seed=20270101`, passaram 54. Prettier, ESLint sem avisos, TypeScript e `git diff --check main` passaram. Pendente a validação integral em instalação limpa.

## Fornecedores — limite por lote no PR #13 — 01/01/2027

Retomada em `feat/suppliers` no checkpoint `b234ead`, confirmado no GitHub. Lidos os dois arquivos de continuidade nesta branch e em `feat/services-appointments` (`26ce400`). A `main` continua em `22509d2`. Último código anterior em `28c9358`, testes em `2e0384d`. Recuperadas as duas alterações locais em `backend/src/suppliers/dto/supplier.dto.ts` e `supplier.dto.spec.ts`. Este registro também foi atualizado.

- `productIds`, `addProductIds` e `removeProductIds` continuam aceitando até 100 UUIDs distintos por lista. Acima disso, a validação devolve HTTP 400 pelo tamanho e pula a normalização para minúsculas, a comparação de duplicatas e a validação individual de UUIDs. O teste de cada lista cobre 100 válidos, 100 com erro e 101 com erro.
- `npm test -- --runInBand suppliers customer.dto stock-alerts` passou com 147 testes em 7 suítes. Prettier e ESLint sem avisos nos dois arquivos, `tsc --noEmit --incremental false`, `git diff --check main` e `git fsck --no-dangling --no-reflogs` passaram. Nesta retomada ainda faltam os testes HTTP, de concorrência e a validação geral. Sem merge nem deploy.

## Fornecedores — início da revisão do PR #13 — 01/01/2027

A cópia local e a referência do GitHub de `feat/suppliers` coincidiam em `9d7d9dc`. O [PR #13](https://github.com/elv-moraes/SmartBusiness-AI/pull/13) segue em rascunho com base em `22509d2`, sem comentários ou revisões pendentes de resposta. Último código da API em `28c9358` e testes em `2e0384d`. Este checkpoint altera apenas `DEVELOPMENT_STATUS.md`. O escopo autorizado é revisar e corrigir na mesma branch, sem merge nem deploy.

- Lidos `AGENTS.md`, este registro e as alterações dos 28 arquivos. `git status -sb`, `git diff --check main HEAD` e `git fsck --no-dangling --no-reflogs` passaram. Conferidos filtros de empresa, projeções de contatos, `withActor`, chaves compostas e ordem das travas de produtos.
- Em PostgreSQL 18.4 isolado com `btree_gist` 1.8, as 17 migrations foram aplicadas em duas bases descartáveis. `npm test -- --runInBand suppliers customer.dto stock-alerts` passou com 144 testes. `npm run test:e2e -- --runInBand suppliers customers tenant-rls` passou com 51. Os 28 E2E de fornecedores também passaram com fuso de Katmandu e isolamento padrão `REPEATABLE READ`.
- Ao validar um lote de 101 itens com repetição, o DTO detectou tamanho excessivo e ainda percorreu o lote para verificar duplicatas. A validação de unicidade usa buscas repetidas na lista. Antecipar o limite antes desse trabalho e preservar o HTTP 400. A auditoria sem dependências de desenvolvimento saiu com 0. A completa saiu com 1 pelos 11 alertas moderados de Jest e Nest CLI já presentes.

## Fornecedores — entrega para revisão no Draft PR #13 — 01/01/2027

O [PR #13](https://github.com/elv-moraes/SmartBusiness-AI/pull/13) está aberto em rascunho de `feat/suppliers` para `main` em `22509d2`. O [diff da entrega](https://github.com/elv-moraes/SmartBusiness-AI/pull/13/files) tem 14 arquivos novos e 14 modificados. Código da API em `28c9358`, últimos testes em `2e0384d` e documentação em `7e376ad`. Este checkpoint altera apenas `DEVELOPMENT_STATUS.md`. Não houve merge nem deploy.

**727 testes distintos aprovados**, 520 unitários e 207 E2E, com 95 novos. As repetições ficaram fora dessa soma. Os 207 E2E também passaram com `--maxWorkers=2` e com o banco em Katmandu, isolamento padrão `REPEATABLE READ` e processo em Fortaleza.

- As quatro bases locais passaram na verificação dos 17 checksums, RLS e proprietário das 13 tabelas, seis políticas novas, privilégios e acesso negado ao histórico do Prisma (42501). Nenhum registro de teste permaneceu. O cluster descartável, as cópias e as credenciais temporárias foram removidos.
- `npm run start:prod` em ambiente local, sem credenciais de migrations, passou na instalação completa e na reduzida com o build. Conferidos saúde da API, CORS, cabeçalhos, autenticação e consultas privadas. Nos dois casos um fornecedor recebeu lotes de 100 e 1 produtos. A segunda página trouxe o item 101. A retirada de 100 vínculos preservou o restante e avançou a versão para 3.
- `git diff --check main HEAD`, `git fsck --no-dangling --no-reflogs` e comparação do backend com `2e0384d` passaram. Arquivos verificados sem indícios de credenciais expostas. Permanecem os 11 alertas moderados de ferramentas de desenvolvimento e o aviso de VM Modules. A entrega não emite pedidos de compra nem altera saldos.

## Fornecedores — contrato e regressão em instalação limpa — 01/01/2027

Em `feat/suppliers`, último commit de backend `2e0384d`, API em `28c9358`. Criados os documentos [Fornecedores](docs/especificacoes/08-fornecedores.md) e [RLS de Fornecedores](docs/banco-de-dados/09-rls-fornecedores.md). Atualizados `AGENTS.md`, README, roadmap, decisões de arquitetura, modelo de domínio, jornada, referência do guia de RLS da agenda e este registro. A documentação posiciona a cobrança de serviços entre as próximas etapas e mantém o escopo atual restrito a cadastro e consulta.

- Cópia limpa do Git com Node.js 24.24.0 e npm 11.21.3. `npm ci`, `npm ls --all`, instalação com `--omit=dev --ignore-scripts` e verificação do Argon2 passaram. Manifesto e lockfile idênticos à base. `npm audit --omit=dev` sem alertas. `npm audit` saiu com 1 por 11 moderados de desenvolvimento em Jest e Nest CLI, já presentes na base.
- `prisma format`, `validate`, `generate`, aplicação local das 17 migrations em outra base vazia, `migrate dev`, `migrate status` e `migrate diff` aprovados. Nenhuma diferença estrutural. Prettier nos 16 arquivos TS, TypeScript geral e de build, build, ESLint com e sem correções e `git diff --check main` passaram. Nenhuma alteração em fontes, testes ou 21 arquivos do cliente gerado. Conferidos 76 links relativos e dois exemplos JSON.
- `npm test -- --runInBand` passou com 520 testes e repetição aleatória com semente 130127. `npm run test:e2e -- --runInBand` passou com 207 testes na instalação nova e na atualizada, e em ordem aleatória com semente 20270101. `npm run test:cov` com os 520 testes para o módulo, DTO de contatos e filtro de alertas cobriu 147/147 linhas, 38/38 funções e 75/82 ramificações. Apenas os 67 unitários do módulo cobriram 110/116 linhas próprias.

## Fornecedores — regressão HTTP e concorrência — 01/01/2027

Após `28c9358`, último código da API na `feat/suppliers`, este checkpoint acrescenta `backend/test/suppliers.e2e-spec.ts` e atualiza este registro. O primeiro ensaio barrou a criação de dois produtos de teste por nomes com uma letra. Corrigi as fixtures mantendo a restrição de nome.

- `npm run test:e2e -- --runInBand suppliers` passou com 28 testes entre HTTP e RLS. Repetição em ordem aleatória com semente 130127, isolamento padrão `REPEATABLE READ` e banco em Katmandu também passou. ESLint, Prettier e TypeScript passaram.
- Confirmados bloqueio por empresa, revogação imediata, campos privados, critérios de alerta, estoque intacto e reversão integral de lotes. Duas edições com a mesma versão resultaram em um 200 e um 409. O vínculo que aguardou a desativação concorrente de um produto recebeu 409, preservando a versão. Falta a regressão completa em instalação limpa.

## Fornecedores — API e edição concorrente — 01/01/2027

Em `feat/suppliers` após `501819b`, o código deste checkpoint adiciona `suppliers.module.ts`, controller, service e os dois testes em `backend/src/suppliers`. Altera `src/app.module.ts` e `src/stock-alerts/stock-alerts.service.ts`, extrai `stock-alert-filter.ts` e atualiza este registro.

- OWNER e MANAGER consultam, cadastram e editam no contexto de `withActor`. Contatos, versão e alterações de vínculos ficam na mesma transação. A listagem por produto apoia reposição. A consulta inversa usa o critério dos alertas existentes. Não há escrita no estoque.
- `npm test -- --runInBand suppliers stock-alerts app.module.spec.ts` passou com 98 testes. O ESLint sinalizou quatro atribuições de tipo inseguro em asserções do Jest. Substituí os comparadores genéricos por verificações exatas da projeção. Testes, ESLint com zero avisos, TypeScript, build e `git diff --check` passaram. Falta confirmar as transações e os privilégios via HTTP.

## Fornecedores — contatos e validação de entradas — 01/01/2027

Em `feat/suppliers`, após o último commit de código `a6d7157`, recuperei os quatro arquivos locais de validação. Conferi `git status -sb`, o histórico e as referências no GitHub, incluindo `26ce400` da agenda. O código deste checkpoint compartilha os DTOs de contato em `src/common/dto/contact.dto.ts` com `src/customers/dto/customer.dto.ts` e cria `src/suppliers/dto/supplier.dto.ts` e seu teste. Este registro também mudou.

- `npm test -- --runInBand customer.dto.spec.ts supplier.dto.spec.ts` passou com 95 testes. A validação de fornecedores cobre dados opcionais, textos, paginação, versão, limites dos lotes e UUIDs repetidos com diferença de caixa.
- `npm run test:e2e -- --runInBand customers.e2e-spec.ts suppliers-rls.e2e-spec.ts` passou com 29 testes em PostgreSQL temporário. ESLint nos DTOs, `tsc --noEmit --incremental false` e `git diff --check` passaram. A autorização e os vínculos ainda precisam de validação pelas rotas HTTP.

## Fornecedores — modelo e isolamento — 01/01/2027

Em `feat/suppliers`, este commit é o primeiro de código após `0007bf6`. Altera `backend/prisma/schema.prisma`, acrescenta `20270101120000_add_suppliers/migration.sql` e `backend/test/suppliers-rls.e2e-spec.ts`, atualiza `test/tenant-rls.e2e-spec.ts`, `test/support/tenant-fixtures.ts` e este registro. As duas tabelas usam RLS com seis políticas, permissões por operação e coluna, vínculo único e duas referências compostas.

- A base `22509d2` passou no build, em 453 testes unitários e 179 E2E. Prisma 7.10.1 formatou e validou o modelo antes da criação da migration e gerou o cliente.
- No PostgreSQL 18.4 isolado, `prisma migrate deploy` somente em bases temporárias, `migrate status` e `migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` passaram em três bancos. Instalação limpa e atualização de 16 para 17 migrations sem diferença estrutural. Conferidos os dados de um produto e sua entrada de cinco unidades antes e depois. `migrate dev` não encontrou alteração pendente.
- `npm run test:e2e -- --runInBand suppliers-rls.e2e-spec.ts tenant-rls.e2e-spec.ts` passou com 28 testes. TypeScript, ESLint nos testes e `git diff --check` passaram. Falta validar a autorização e a atomicidade pela API.

## Fornecedores — escopo e retomada — 01/01/2027

Branch `feat/suppliers` criada a partir da `main` em `22509d2`, último commit de código. O histórico abaixo inclui a validação posterior ao PR #12 recuperada de `26ce400`. A comparação por `git diff --stat` confirmou que somente este registro diferia da base. `git status -sb`, `git log -1` e as referências do GitHub coincidiram antes da edição. Apenas `DEVELOPMENT_STATUS.md` mudou neste checkpoint. Ainda não foram executados testes do módulo.

O [roadmap](docs/02-roadmap-de-desenvolvimento.md) prevê cadastro, contatos, produtos fornecidos e apoio à reposição. A proposta usa acesso de OWNER e MANAGER, versão para edição, desativação reversível, consulta por produto e vínculo de vários fornecedores com vários produtos da mesma empresa. Compras e movimentações financeiras ou de estoque ficam fora deste fluxo. Validar principalmente o isolamento dos vínculos, o acesso a contatos e edições concorrentes. O responsável autorizou a publicação de checkpoints e a abertura de um Draft PR. Merge e deploy permanecem fora do escopo.

## Histórico — PR #12 integrado e validado em 01/01/2027

O [PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12) foi integrado por squash na `main`. O último commit de código é [`22509d2`](https://github.com/elv-moraes/SmartBusiness-AI/commit/22509d2329a3a46673dec1b31b2f2aa8f471aed9). O [diff da integração](https://github.com/elv-moraes/SmartBusiness-AI/pull/12/files) tem 23 arquivos novos e 28 modificados. Os checkpoints posteriores ao merge modificam somente `DEVELOPMENT_STATUS.md` na branch `feat/services-appointments`. Não houve deploy.

**632 testes distintos passaram na main**, sendo 453 unitários e 179 E2E. As repetições estão descritas nos checkpoints [`b70cd99`](https://github.com/elv-moraes/SmartBusiness-AI/commit/b70cd99a7a1cb09798f7f75f95c1a5222662abc1) e [`5818408`](https://github.com/elv-moraes/SmartBusiness-AI/commit/58184087a99f7809101de59de4f0082d455ffb9c). O GitHub não listou execuções de Actions ou verificações externas para o SHA integrado na conferência final.

- No quarto banco descartável, o backend de `2a817a3` foi compilado com Prisma 7.10.0. Duas empresas de teste fizeram login. Uma venda de duas unidades reduziu o saldo de 10 para 8. Após `prisma migrate deploy` exclusivamente local, `migrate status` e `migrate diff` confirmaram 16 migrations e nenhuma diferença estrutural. Na `main`, ambos os logins funcionaram novamente. O detalhe do cliente, os indicadores e o comprovante coincidiram com os da versão anterior. A outra empresa recebeu 404. O reenvio preservou o saldo 8 e o cancelamento com devolução restaurou 10.
- Duas requisições simultâneas de conclusão do mesmo atendimento, com chave idêntica e 100 materiais em ordem inversa, retornaram a mesma resposta e 100 baixas distintas. Cada saldo passou de 3 para 1. Nenhuma venda adicional foi criada. A empresa sem vínculo recebeu 404.
- Conferidos os checksums, a estrutura, as permissões e a limpeza também no quarto banco. `npm ci --omit=dev` com scripts habilitados e `npm ls --omit=dev --all` passaram. A revisão dos 51 arquivos encontrou 72 links relativos válidos, 10 exemplos JSON válidos, três arquivos JSON válidos e nenhum padrão de credencial nas verificações executadas. `git diff --check` e `git fsck` passaram. O PostgreSQL de teste foi encerrado e as cópias, credenciais e bases transitórias foram removidas.

Pendências conhecidas incluem 11 alertas moderados em ferramentas de desenvolvimento, aviso de VM Modules do Jest e necessidade de `btree_gist` no futuro ambiente de implantação. A auditoria das dependências de produção não encontrou alertas.

## Validação da main — PostgreSQL, E2E e inicialização em 01/01/2027

A `main` permanece em `22509d2`. Após `b70cd99`, apenas `DEVELOPMENT_STATUS.md` mudou na branch `feat/services-appointments`. As validações foram executadas em uma cópia limpa desse commit da main com PostgreSQL 18.4 descartável, dois papéis distintos e `btree_gist` 1.8. Nenhum banco externo foi usado.

- `prisma migrate deploy` apenas nos bancos temporários, instalação do zero e atualização de 13 para 16 migrations. `prisma migrate dev` confirmou sincronização no banco novo. `prisma migrate status` e `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` passaram nas três bases finalizadas, sem diferenças.
- `npm run test:e2e -- --runInBand` passou com 179 testes em 10 suítes tanto na instalação nova quanto na atualizada. Repetições aprovadas com `--randomize --showSeed --seed=12027` e `--maxWorkers=2`. Com banco em Katmandu e isolamento padrão `REPEATABLE READ`, processo em Fortaleza, passaram os 81 testes de agenda, clientes, permissões e vendas. Permanece o aviso de VM Modules do Jest.
- As consultas de verificação confirmaram os 16 checksums, RLS e proprietário das 11 tabelas, seis políticas, duas restrições de exclusão, permissões por coluna, acesso negado ao histórico do Prisma (42501) e ausência de dados de teste nas três bases.
- `npm run start:prod` local, sem credencial de migrations, passou nas instalações completa e restrita às dependências de produção com a saída do build. Conferidos `/health` (200), cabeçalhos, CORS, preflight (204), três rotas privadas (401) e login com corpo vazio (400). Sem deploy.

## Validação da main — instalação, qualidade e testes unitários em 01/01/2027

O GitHub integrou o [PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12) por squash na `main` em [`22509d2`](https://github.com/elv-moraes/SmartBusiness-AI/commit/22509d2329a3a46673dec1b31b2f2aa8f471aed9), último commit de código integrado. A árvore é idêntica à do checkpoint preventivo `09da847`. O GitHub confirmou a assinatura e não registrou execuções de Actions na consulta após o merge. Este checkpoint altera apenas `DEVELOPMENT_STATUS.md` na branch `feat/services-appointments`. Sem deploy.

- Conferidos `git diff --check 2a817a3 main`, `git diff --exit-code 09da847 main` e `git fsck --no-dangling --no-reflogs`. Instalações limpas da árvore da main com Node.js 24.24.0 e npm 11.21.3. Aprovados `npm ci` (863 pacotes), `npm ci --omit=dev --ignore-scripts` (284 pacotes), `npm ls --all` e teste do Argon2 com senha sintética válida e inválida.
- Aprovados `prisma format`, `validate` e `generate` (7.10.1), sem mudança de schema. `prettier --check` nos 32 arquivos TypeScript, ESLint sem correções e `npm run lint -- --max-warnings=0` passaram. Fontes, testes e os 19 arquivos do cliente gerado ficaram inalterados. `tsc --noEmit --incremental false` nos dois projetos, `npm run build` sem credenciais e `node --check dist/main.js` passaram.
- `npm test -- --runInBand` e repetição com `--randomize --showSeed --seed=20270101` passaram com 453 testes em 35 suítes. `npm run test:cov` para Serviços e Agenda com toda a suíte unitária cobriu 255/255 linhas, 59/59 funções, 276/276 instruções e 146/167 ramificações. Somente os 95 testes desses módulos cobriram 242/255 linhas.
- `npm audit --omit=dev` saiu com 0 e nenhum alerta. `npm audit` saiu com 1 por 11 alertas moderados, todos com `dev: true` no lockfile de Jest e Nest CLI. Acompanhar as correções das ferramentas em tarefa separada.

## Integração de Serviços e Agenda — 01/01/2027

O responsável autorizou integrar o [PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12) e repetir as validações na `main`. O deploy continua fora do escopo. A página do PR identifica o resultado da integração. Os [checkpoints na branch de desenvolvimento](https://github.com/elv-moraes/SmartBusiness-AI/blob/feat/services-appointments/DEVELOPMENT_STATUS.md) registram os resultados após o merge.

Na conferência anterior ao merge, `git status --short --branch` e `git log -1` confirmaram a cópia limpa em `de3c700`, também no GitHub. A base `2a817a3` era ancestral da branch e `git diff --check main HEAD` passou. O GitHub indicou que o PR podia ser integrado sem conflitos. Última alteração do backend em `d20c6e4`. Apenas este arquivo foi atualizado nesta etapa.

## Validação da branch antes da integração — 01/01/2027

A última alteração do backend está em [`d20c6e4`](https://github.com/elv-moraes/SmartBusiness-AI/commit/d20c6e4820222e36d7281cd4ee621b3215843b00). Este checkpoint modifica somente `DEVELOPMENT_STATUS.md`. A descrição do [PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12) foi atualizada. Naquele momento, o PR estava em rascunho e a base era `2a817a3`.

| Auditoria | Em `7850713` | Em `d20c6e4` |
| --- | --- | --- |
| `npm audit --omit=dev` | 13 alertas, 2 críticos | 0 alertas, saída 0 |
| `npm audit` | 36 alertas, 3 críticos | 11 moderados, saída 1 |

As contagens se sobrepõem. Os 11 alertas restantes estão na árvore de desenvolvimento do Jest e do Nest CLI. Todos os caminhos indicados pelo npm têm `dev: true` no lockfile. Reavaliar as versões compatíveis de `glob` e `minimatch` e os dois `overrides` do Prisma em atualização dedicada. O aviso experimental de VM Modules continua no Jest.

### Evidências finais

Foram alterados seis arquivos nesta retomada, sem novos arquivos rastreados. Confira os [seis commits do backend e seus registros](https://github.com/elv-moraes/SmartBusiness-AI/compare/7850713...d20c6e4). O PR completo tem 23 arquivos novos e 28 modificados em relação a `main`.

- `npm ci` em cópia limpa instalou 863 pacotes com Node.js 24.24.0 e npm 11.21.3. `npm ls --all`, build sem credenciais, `node --check dist/main.js` e testes de inicialização local aprovados.
- **632 testes distintos aprovados** (453 unitários e 179 E2E). Repetições aprovadas em ordem aleatória com sementes 20270101 e 12027, respectivamente. Os 179 E2E também passaram com `--maxWorkers=2`.
- `npm run test:cov` com os 453 unitários e coleta restrita a `services` e `appointments` cobriu 255/255 linhas, 59/59 funções, 276/276 instruções e 146/167 ramificações (87,42%). A execução apenas dos 95 testes desses módulos cobriu 242/255 linhas.
- No PostgreSQL 18.4 isolado, a instalação do zero e a atualização de 13 para 16 migrations passaram. O ensaio atual usou um banco vazio para a atualização. O ensaio anterior com histórico de vendas consta abaixo. Em `REPEATABLE READ` por padrão, banco no fuso de Katmandu e processo no de Fortaleza, passaram 81 testes de agenda, clientes, permissões e vendas. Nos três bancos, conferidos os checksums, a estrutura, o isolamento e a limpeza das tabelas.
- ESLint sem avisos com e sem correção automática. A verificação do SHA-256 do cliente Prisma e a comparação dos diretórios `src` e `test` confirmaram que o lint não os alterou. TypeScript, Prettier, `git diff --check` e `git fsck` aprovados.

## Histórico da manutenção do backend

Retomada de `7850713`, confirmado no GitHub e no Git local. O [PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12) continua em rascunho. A última mudança de código da API foi `09bee6b`. A revisão funcional já estava concluída. Esta etapa trata os alertas registrados naquela revisão em commits separados na mesma branch. Sem alteração de contratos, dados reais ou migrations. Sem merge nem deploy.

### 1. Alertas críticos

Arquivos deste checkpoint: `backend/package-lock.json` e `DEVELOPMENT_STATUS.md`. Em uma cópia isolada, `npm update --package-lock-only --ignore-scripts proxy-addr cross-spawn handlebars` alterou apenas essas três resoluções. A instalação limpa com `npm ci --ignore-scripts` e a comparação do lockfile confirmaram o resultado. As versões são `proxy-addr@2.0.8`, `cross-spawn@7.1.2` e `handlebars@4.7.10`. Nenhuma alteração no manifesto ou uso de `npm audit fix`.

- `npm audit --omit=dev` caiu de 13 para 11 alertas (9 altos e 2 moderados). `npm audit` caiu de 36 para 33 (12 altos e 21 moderados). Ambos ainda retornaram código 1, sem alertas críticos. As contagens se sobrepõem.
- `npm ls --depth=0`, `prisma validate`, `prisma generate`, `prisma migrate status` e `prisma migrate diff` aprovados. As 16 migrations foram aplicadas em PostgreSQL 18.4 local descartável com fuso de Fortaleza e dois papéis distintos. Nenhuma diferença estrutural.
- `npm test -- --runInBand` passou com 453 testes e `npm run test:e2e -- --runInBand` com 179. ESLint sem correção automática e com zero avisos, `tsc --noEmit --incremental false`, `npm run build` e `git diff --check` aprovados.

### 2. Dependências transitivas da API e das ferramentas

Após `4388ae4`, atualizados `backend/package-lock.json` e este registro. O comando `npm update --package-lock-only --ignore-scripts body-parser qs semver fast-uri brace-expansion browserslist baseline-browser-mapping js-yaml terser` alterou 22 resoluções compatíveis, sem adicionar pacotes nem alterar o manifesto. Conferidos os registros de origem e integridade. A instalação local preservou o lockfile.

- `npm audit --omit=dev` retornou 7 alertas altos. `npm audit` retornou os mesmos 7 e 17 moderados. Ambos terminaram com código 1. As dependências em análise são as de NestJS, Prisma e ferramentas de desenvolvimento.
- Repetidos `npm ls`, validação e geração do Prisma, status das 16 migrations, diff estrutural, testes em série (453 unitários e 179 E2E), ESLint sem avisos, TypeScript, build e `git diff --check`. Todos passaram no estado deste checkpoint.

### 3. Atualização de HTTP no NestJS

Após `f19861a`, atualizados `backend/package-lock.json` e este registro. `npm update --package-lock-only --ignore-scripts @nestjs/platform-express @nestjs/common @nestjs/core @nestjs/testing` alinhou os quatro pacotes em 11.2.16. O adaptador agora usa `multer@2.5.0`. Os intervalos do manifesto foram mantidos.

- O npm reportou 5 alertas altos sem dependências de desenvolvimento, todos na árvore do Prisma. No conjunto completo, 5 altos e 17 moderados. Ambos os comandos de auditoria saíram com código 1.
- `npm ls`, Prisma (validate, generate, migrate status e diff), ESLint, TypeScript, build e `git diff --check` aprovados. `npm test` e `npm run test:e2e` em série passaram com 453 e 179 testes. Conferidos os 16 checksums, RLS nas 11 tabelas, 6 políticas e 2 restrições de exclusão da agenda, acesso negado ao histórico e limpeza das empresas de teste.

### 4. Patch do Prisma e auditoria sem dependências de desenvolvimento

Após `8889ecc`, atualizados `backend/package.json`, `backend/package-lock.json` e este registro. O cliente, o adaptador PostgreSQL e o CLI passaram juntos para 7.10.1. As duas permissões de scripts do Prisma foram ajustadas para a versão instalada. O patch atualizou `deepmerge-ts`, mas sozinho ainda resultava em quatro alertas altos.

Dois ajustes transitórios em `overrides` limitam a substituição a `effect@3.22.6` para `@prisma/config@7.10.1` e `mysql2@3.25.0` para a dependência 3.24.4 do Prisma. O backend usa PostgreSQL. A compatibilidade do conector MySQL não foi testada. Na próxima atualização do Prisma, testar a remoção das duas regras e repetir a auditoria. Não houve troca de versão principal do Prisma.

- `npm ci`, `npm ci --omit=dev` e `npm ls --all` aprovados em instalações isoladas. O teste com Argon2 aceitou a senha sintética correta e rejeitou uma diferente. `npm audit --omit=dev` terminou com código 0 e nenhum alerta. `npm audit` ainda retornou 1 por 17 alertas moderados em ferramentas de desenvolvimento.
- `prisma format`, `validate`, `generate`, `migrate deploy` e `migrate dev` em banco novo sem novas alterações. `migrate status` e `migrate diff` aprovados nele e no banco preparado com 7.10.0. Conferidos os checksums das 16 migrations, RLS, privilégios e limpeza das fixtures. A consulta inicial em processo separado não alcançou a instância temporária. A repetição com o banco iniciado no mesmo ambiente passou.
- Testes em série aprovados no banco novo (453 unitários e 179 E2E), assim como ESLint, TypeScript, build e `git diff --check`.

### 5. Verificação de permissões nos testes e dependências de lint

Após `accaa47`, `npm update --package-lock-only --ignore-scripts typescript-eslint` resolveu a versão 8.79.0 no `backend/package-lock.json`. O lint em instalação limpa identificou dois usos de métodos sem o objeto de origem. Nos testes `backend/src/categories/categories.controller.spec.ts` e `backend/src/products/products.controller.spec.ts`, a consulta usa `Reflect.get` para recuperar o método cujos metadados são lidos. Mantidas as asserções de permissões e todas as regras de lint. Este registro também foi atualizado.

- `npm ci` em cópia isolada, os 17 testes dos dois controllers, Prettier, ESLint com zero avisos e `git diff --check` passaram. Na branch, repetidos `npm ls`, Prisma (validate, generate, migrate status e diff), Jest em série (453 unitários e 179 E2E), TypeScript, build e conferência do banco com sucesso.
- `npm audit --omit=dev` sem alertas. `npm audit` retornou 1 com 11 alertas moderados na árvore de desenvolvimento de Jest e Nest CLI (`glob` e `minimatch`). O ensaio com Jest 30.5.2 aumentou a contagem de moderados e foi descartado. O Nest CLI 11.0.24 requer `glob@13.0.6`. Não foram impostas versões principais incompatíveis a essas ferramentas.
- Em uma cópia limpa, o build incluiu `prisma.config.ts` e emitiu `dist/src/main.js`. `npm run start:prod` terminou com `MODULE_NOT_FOUND` ao buscar `dist/main`. O próximo checkpoint trata esse problema.

### 6. Inicialização do backend compilado

Após `ac7dccd`, `backend/tsconfig.build.json` passou a compilar apenas o código de `src`. O TypeScript continua verificando a configuração da CLI na checagem geral. Em `backend/package.json`, o novo `postbuild` executa `node --check dist/main.js`. Esse comando reproduziu a falha na saída antiga e passou após a alteração. A entrada de `start:prod` permanece igual. Este registro foi atualizado no mesmo checkpoint.

- `npm run build` produziu `dist/main.js`, sem os testes nem `prisma.config.js`. `npm run start:prod` foi executado apenas em ambiente local de testes, sem a variável de migrations, na árvore completa e também em cópia com `npm ci --omit=dev --ignore-scripts` mais o artefato compilado. As duas execuções retornaram 200 em `/health`, 401 nas três rotas privadas testadas e 400 para login com corpo vazio. CORS e o cabeçalho `nosniff` foram conferidos.
- `npm ls --all`, TypeScript com os dois arquivos de configuração, ESLint sem avisos, Prettier nos 32 arquivos TypeScript do PR, 453 testes unitários e 179 E2E aprovados. Banco sem fixtures. Auditorias repetidas na árvore da branch com 0 alertas sem dependências de desenvolvimento e 11 moderados no total. `git diff --check` e `git fsck` sem erros.

## Histórico da revisão técnica do [Draft PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12)

A revisão começou em `14cec5d` com Git local e remoto sincronizados e `main` em `2a817a3`. O catálogo e a [agenda](docs/especificacoes/07-servicos-e-agenda.md) já incluem reservas, controle de horários por cliente e profissional, remarcações com versão, histórico, cancelamento e conclusão com consumo atômico de materiais. A autorização usa a conta ativa e o perfil do token. Há RLS nas onze tabelas de negócio. O PR permanece em rascunho, sem merge nem deploy.

### Fechamento em 31/12/2026

A revisão técnica foi concluída em `09bee6b`, último commit de código e testes. Este checkpoint atualiza somente `DEVELOPMENT_STATUS.md` com as evidências finais. A descrição do PR foi atualizada. Ao retomar, conferir `git log -1 --oneline` e o HEAD remoto para identificar o commit deste registro.

A revisão acrescentou uma migration e modificou outros 12 arquivos, incluindo este registro. A [comparação com o início da revisão](https://github.com/elv-moraes/SmartBusiness-AI/compare/14cec5d...09bee6b) mostra as mudanças de código. O [diff completo do PR](https://github.com/elv-moraes/SmartBusiness-AI/pull/12/files) abrange 23 arquivos novos e 23 alterados em relação à base.

| Commit | Arquivos além de `DEVELOPMENT_STATUS.md` |
| --- | --- |
| [`7ccff28`](https://github.com/elv-moraes/SmartBusiness-AI/commit/7ccff2809ed133b4e4c662acf3a06959adafb936) | Nova migration `20261231150200_restrict_migration_history/migration.sql`, `backend/test/tenant-rls.e2e-spec.ts` e `docs/banco-de-dados/08-rls-servicos-agenda.md` |
| [`2733229`](https://github.com/elv-moraes/SmartBusiness-AI/commit/2733229e7a774e3a1a6fc2b3e00ec2ad4e36f9f9) | `backend/src/prisma/prisma.service.ts`, `prisma.service.spec.ts`, `backend/test/appointments.e2e-spec.ts`, `docs/03-decisoes-de-arquitetura.md` e o guia do banco |
| [`08da481`](https://github.com/elv-moraes/SmartBusiness-AI/commit/08da481353d8852046b1c097b49db47c68cdc4b1) | `appointment-slot.ts`, `appointments.service.ts` e `appointments.service.spec.ts` em `backend/src/appointments`, a suíte E2E da agenda e o guia do banco |
| [`09bee6b`](https://github.com/elv-moraes/SmartBusiness-AI/commit/09bee6ba2dc23db82571e557658f8e0eb2965b71) | `backend/src/stock-movements/stock-movements.controller.ts`, a suíte E2E da agenda e `docs/especificacoes/03-movimentacoes-de-estoque.md` |

### Histórico de migrations

Em uma instalação limpa de PostgreSQL 18.4 com os privilégios padrão do projeto já configurados, a conta `smartbusiness_app` recebeu acesso a `public._prisma_migrations`. O teste de privilégios existente e o novo teste de leitura com empresa ativa reproduziram a falha antes da correção.

A [migration de restrição de acesso](backend/prisma/migrations/20261231150200_restrict_migration_history/migration.sql) retira os privilégios de `PUBLIC` e `smartbusiness_app` somente nessa tabela, quando presente. A conta de migrations permanece responsável pelo histórico. As 15 migrations anteriores foram preservadas. A instalação está documentada em [Serviços e agenda no PostgreSQL](docs/banco-de-dados/08-rls-servicos-agenda.md).

### Horários em conexões fora de UTC

Em PostgreSQL com o fuso de Fortaleza, uma reserva às `11:00-03:00` era devolvida como `14:00Z`, mas a gravação ficava em `17:00Z`. Duas regressões falharam antes da mudança. A comparação SQL do início e do fim não correspondia aos instantes enviados e o servidor respondia 409 ao concluir um atendimento iniciado um minuto antes.

O `PrismaService` agora define UTC somente dentro da transação, na mesma consulta parametrizada que associa a empresa. Uma segunda conexão verifica os instantes reais gravados. Dados preexistentes não foram convertidos. Antes de reaproveitar bases de teste gravadas pela versão anterior com fuso diferente de UTC, conferir os horários contratados.

### Disputa de horários

Se uma transação independente confirmasse a ocupação após a consulta de disponibilidade, a restrição do banco impedia a duplicação, mas a API respondia 500. O código agora reconhece apenas a violação de exclusão `23P01` do modelo `Appointment` na reserva e na remarcação. Ambos os casos retornam 409. A chave continua disponível após a recusa e uma remarcação recusada preserva a reserva anterior. Os testes usam duas conexões e aguardam o bloqueio real no PostgreSQL.

### Vínculo do estoque com a agenda

As consultas de lista e detalhe do estoque já filtravam `appointmentId` pelo perfil atual, mas não instruíam os clientes a descartar a resposta. Ambas agora usam `Cache-Control: private, no-store`. O teste confere a igualdade entre lista e detalhe e a remoção do vínculo com o mesmo token após a mudança de `MANAGER` para `EMPLOYEE`. O acesso à agenda passa a retornar 403.

## Validação anterior em ambiente isolado (31/12/2026)

Node.js 24.24.0, npm 11.21.3, PostgreSQL 18.4 e `btree_gist` 1.8. A revisão acrescentou sete testes aos 625 da versão original. **Passaram 632 testes distintos**. As repetições ficam fora da contagem. A consulta ao GitHub para `09bee6b` não mostrou execuções de Actions de push ou pull request.

| Comandos e cenários | Resultados |
| --- | --- |
| `npm ls --depth=0`, `prisma format`, `prisma validate` e `prisma generate` | Aprovados, sem mudanças no schema |
| `prisma migrate deploy`, `prisma migrate status`, `prisma migrate dev` e `prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code` | Instalação limpa e atualização local de 13 para 16 migrations aprovadas. Nenhuma diferença estrutural nos cinco bancos |
| `prettier --check` nos 30 arquivos TypeScript do PR, `eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0` e `npm run lint -- --max-warnings=0` | Aprovados sem avisos do ESLint. SHA-256 do cliente gerado preservado |
| `tsc --noEmit --incremental false` e `npm run build` | Aprovados |
| `npm test -- --runInBand` | 453 testes em 35 suítes |
| `npm run test:e2e -- --runInBand` | 179 testes em 10 suítes, no banco novo e também no banco atualizado |
| Repetições com `--randomize` e `--showSeed` | 453 unitários com semente 3112026 e 179 E2E com semente 31122026 aprovados |
| `npm run test:e2e -- --maxWorkers=2` | 179 aprovados |
| Banco com isolamento padrão `REPEATABLE READ` | 50 testes de agenda, clientes e permissões e 6 de vendas aprovados. As operações mantêm os níveis definidos em `withActor` |
| `npm run test:cov` restrito a `services` e `appointments` | 255/255 linhas, 59/59 funções, 276/276 instruções e 146/167 ramificações (87,42%) |
| `git diff --check main HEAD`, `git fsck --no-dangling --no-reflogs`, revisão de arquivos e documentação | Sem erros de Git ou padrões de credenciais reais identificados. Links relativos e exemplos JSON verificados |

Os cinco bancos de teste passaram na conferência de 16 checksums, propriedade e RLS das 11 tabelas, seis políticas de Serviços e Agenda, duas restrições de exclusão, privilégios por coluna e acesso negado ao histórico do Prisma. Nenhuma empresa temporária ou registro de teste permaneceu. Foram usados os fusos UTC, Fortaleza e Katmandu.

No ensaio de atualização, a versão de `main` criou os dados sintéticos. Após a atualização, os logins das duas empresas funcionaram. A consulta do cliente, os indicadores, o comprovante, o reenvio e o cancelamento da venda e a reposição do estoque foram conferidos. Um atendimento com 100 materiais e reenvio simultâneo em ordem inversa produziu exatamente 100 baixas. A primeira comparação do ensaio usou a resposta de cadastro em vez do detalhe com indicadores. O ensaio completo foi repetido em outro banco, comparando o mesmo endpoint antes e depois.

## Riscos e pendências da revisão original (31/12/2026)

- Na revisão, `npm audit --omit=dev` terminou com código 1 e 13 alertas, 2 críticos (`cross-spawn` e `proxy-addr`), 9 altos e 2 moderados. `npm audit` também retornou 1, com 36 no total, 3 críticos (incluindo `handlebars`), 12 altos e 21 moderados. Os totais se sobrepõem. `git diff main HEAD` confirmou que `backend/package.json` e `backend/package-lock.json` permanecem idênticos aos da base. Avaliar exposição e correções em tarefa dedicada antes de produção.
- O banco e a base temporária do Prisma precisam oferecer `btree_gist`. Avaliar as permissões do provedor e o tempo de criação de índices e validação das restrições em bases grandes. O Jest emite o aviso experimental de VM Modules.
- Pagamentos, cobrança de atendimentos e [Fornecedores](docs/02-roadmap-de-desenvolvimento.md) seguem fora desta entrega. A cobrança futura deverá reutilizar as baixas registradas.

## Próxima ação exata

Ao retomar, ler AGENTS.md e este registro, conferir o último SHA da branch no GitHub e consultar revisões e verificações do [PR #14](https://github.com/elv-moraes/SmartBusiness-AI/pull/14). Manter os checkpoints na `feat/appointment-billing` e aguardar autorização explícita para integrar ou publicar.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
