# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026 na branch `feat/services-appointments` de `elv-moraes/SmartBusiness-AI`. Consultar também o [protocolo de trabalho](AGENTS.md).

## Revisão técnica do [Draft PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12)

A revisão começou em `14cec5d` com Git local e remoto sincronizados e `main` em `2a817a3`. O catálogo e a [agenda](docs/especificacoes/07-servicos-e-agenda.md) já incluem reservas, controle de horários por cliente e profissional, remarcações com versão, histórico, cancelamento e conclusão com consumo atômico de materiais. A autorização usa a conta ativa e o perfil do token. Há RLS nas onze tabelas de negócio. O PR permanece em rascunho, sem merge nem deploy.

## Checkpoint de permissões

Último código anterior em `c03c0cc`. Este checkpoint cria `backend/prisma/migrations/20261231150200_restrict_migration_history/migration.sql` e atualiza `backend/test/tenant-rls.e2e-spec.ts`, `docs/banco-de-dados/08-rls-servicos-agenda.md` e `DEVELOPMENT_STATUS.md`. Para obter o SHA deste conjunto, consultar `git log -1 --oneline`.

### Histórico de migrations

Em uma instalação limpa de PostgreSQL 18.4 com os privilégios padrão do projeto já configurados, a conta `smartbusiness_app` recebeu acesso a `public._prisma_migrations`. O teste de privilégios existente e o novo teste de leitura com empresa ativa reproduziram a falha antes da correção.

A [migration de restrição de acesso](backend/prisma/migrations/20261231150200_restrict_migration_history/migration.sql) retira os privilégios de `PUBLIC` e `smartbusiness_app` somente nessa tabela, quando presente. A conta de migrations permanece responsável pelo histórico. As 15 migrations anteriores foram preservadas. A instalação está documentada em [Serviços e agenda no PostgreSQL](docs/banco-de-dados/08-rls-servicos-agenda.md).

## Evidências desta revisão

- `git status --short --branch`, `git diff --check main HEAD`, `git fsck --no-dangling --no-reflogs`, `npm ls --depth=0`, `prisma generate`, `prisma format` e `prisma validate` passaram. O schema não mudou.
- Antes da alteração, `npm run test:e2e -- --runInBand appointments` passou com 22 testes. Os dois testes de acesso ao histórico falharam no banco com privilégios amplos.
- Depois de `prisma migrate deploy` em dois bancos locais descartáveis, `prisma migrate status` confirmou 16 migrations. `npm run test:e2e -- --runInBand tenant-rls` passou com 11 testes em cada banco, tanto no caso de concessão prévia quanto no de acesso já restrito. A tentativa de leitura do histórico retornou `42501`.
- `prisma migrate dev` em banco isolado confirmou a reprodução sem alterações de schema. `eslint test/tenant-rls.e2e-spec.ts --max-warnings=0` passou. A suíte completa, o build e a cobertura desta revisão ainda estão pendentes. O total de 625 testes pertence à execução de `14cec5d`.

## Riscos e pendências

- Na revisão, `npm audit --omit=dev` terminou com código 1 e 13 alertas, 2 críticos (`cross-spawn` e `proxy-addr`), 9 altos e 2 moderados. `npm audit` também retornou 1, com 36 no total, 3 críticos (incluindo `handlebars`), 12 altos e 21 moderados. Os totais se sobrepõem. `git diff main HEAD` confirmou que `backend/package.json` e `backend/package-lock.json` permanecem idênticos aos da base. Avaliar exposição e correções em tarefa dedicada antes de produção.
- O banco e a base temporária do Prisma precisam oferecer `btree_gist`. Avaliar as permissões do provedor e o tempo de criação de índices e validação das restrições em bases grandes. O Jest emite o aviso experimental de VM Modules.
- Pagamentos, cobrança de atendimentos e [Fornecedores](docs/02-roadmap-de-desenvolvimento.md) seguem fora desta entrega. A cobrança futura deverá reutilizar as baixas registradas.

## Próxima ação exata

Conferir o HEAD local e remoto. Revisar os conflitos de horário detectados pelo banco durante reservas e remarcações, reenvios e consumo de estoque. Testar instalação do zero e atualização desde `main`, repetir a matriz completa e atualizar o PR. Não fazer merge ou deploy.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
