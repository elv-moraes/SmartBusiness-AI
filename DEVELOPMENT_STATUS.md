# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026 na branch `feat/services-appointments` de `elv-moraes/SmartBusiness-AI`. Consultar o [protocolo de trabalho](AGENTS.md) ao retomar.

## Estado e histórico

- `main` permanece em `2a817a3`, com o [PR #11](https://github.com/elv-moraes/SmartBusiness-AI/pull/11) integrado. Última implementação funcional em `7fe7061` e últimos testes da agenda em `34d3e47`.
- A recuperação de `961d457` trouxe três commits de documentação. O checkpoint `ce77506` registrou a sincronização, sem perda de trabalho local. A árvore de `backend` tinha o mesmo conteúdo que `6138c71`.
- [Serviços e Agenda](docs/especificacoes/07-servicos-e-agenda.md) incluem catálogo, reservas, remarcação com versão, impedimento de sobreposição, histórico por cliente, cancelamento e conclusão com consumo de materiais. A [proteção no banco](docs/banco-de-dados/08-rls-servicos-agenda.md) complementa as permissões da API.

## Verificação da configuração de lint

Este checkpoint modifica `backend/eslint.config.mjs` e `DEVELOPMENT_STATUS.md`. Em uma cópia limpa de `ce77506`, `prisma generate` seguido de `eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0` reproduziu 19 erros de formatação, todos no cliente gerado do Prisma. O comando de lint do projeto usava `--fix` e reformatava essas saídas locais.

O ESLint passou a ignorar exclusivamente a pasta gerada `src/generated/prisma/**` além da configuração já excluída. Na mesma cópia, o ESLint sem correção e `npm run lint -- --max-warnings=0` passaram. A comparação por SHA-256 confirmou que os arquivos regenerados ficaram intactos. Nenhum código de aplicação ou migration foi modificado nesta correção.

## Evidências e validações

- Na retomada, `npm ls --depth=0`, Prisma format, validate, generate, migrate status e diff, Prettier, lint, `tsc --noEmit --incremental false` e `npm run build` passaram.
- `npm test -- --runInBand` passou com 452 testes em 35 suítes. `npm run test:e2e -- --runInBand` passou com 173 testes em 10 suítes. As repetições em ordem aleatória também passaram.
- A validação anterior em PostgreSQL 18.4 isolado incluiu instalação limpa e atualização de 13 para 15 migrations, login, clientes, comprovantes, cancelamento, estoque e uso de 100 produtos em uma conclusão com reenvio.

## Pendências e próxima ação

Concluir a repetição em paralelo e os testes de concorrência, conferir os bancos de teste e a auditoria completa, verificar o estado do PR e registrar as evidências finais. Abrir um Draft PR se ausente. O banco requer `btree_gist`. A cobrança futura deve reutilizar as baixas de materiais.

`npm audit --omit=dev` reportou 13 achados, dois críticos, nove altos e dois moderados. Os manifestos e o lockfile são idênticos aos da `main`. Revisar as dependências antes de produção. Sem autorização para merge ou deploy.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
