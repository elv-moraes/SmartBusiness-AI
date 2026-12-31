# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026 na branch `feat/services-appointments` de `elv-moraes/SmartBusiness-AI`. Consultar também o [protocolo de trabalho](AGENTS.md).

## Revisão técnica do [Draft PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12)

A revisão começou em `14cec5d` com Git local e remoto sincronizados e `main` em `2a817a3`. O catálogo e a [agenda](docs/especificacoes/07-servicos-e-agenda.md) já incluem reservas, controle de horários por cliente e profissional, remarcações com versão, histórico, cancelamento e conclusão com consumo atômico de materiais. A autorização usa a conta ativa e o perfil do token. Há RLS nas onze tabelas de negócio. O PR permanece em rascunho, sem merge nem deploy.

## Checkpoint de concorrência

`7ccff28` tratou o histórico de migrations. A última correção funcional anterior, `2733229`, ajustou os fusos. Este checkpoint altera `backend/src/appointments/appointment-slot.ts`, `appointments.service.ts` e `appointments.service.spec.ts` no mesmo módulo, `backend/test/appointments.e2e-spec.ts`, `docs/banco-de-dados/08-rls-servicos-agenda.md` e `DEVELOPMENT_STATUS.md`. Usar `git log -1 --oneline` para conferir o identificador.

### Histórico de migrations

Em uma instalação limpa de PostgreSQL 18.4 com os privilégios padrão do projeto já configurados, a conta `smartbusiness_app` recebeu acesso a `public._prisma_migrations`. O teste de privilégios existente e o novo teste de leitura com empresa ativa reproduziram a falha antes da correção.

A [migration de restrição de acesso](backend/prisma/migrations/20261231150200_restrict_migration_history/migration.sql) retira os privilégios de `PUBLIC` e `smartbusiness_app` somente nessa tabela, quando presente. A conta de migrations permanece responsável pelo histórico. As 15 migrations anteriores foram preservadas. A instalação está documentada em [Serviços e agenda no PostgreSQL](docs/banco-de-dados/08-rls-servicos-agenda.md).

### Horários em conexões fora de UTC

Em PostgreSQL com o fuso de Fortaleza, uma reserva às `11:00-03:00` era devolvida como `14:00Z`, mas a gravação ficava em `17:00Z`. Duas regressões falharam antes da mudança. A comparação SQL do início e do fim não correspondia aos instantes enviados e o servidor respondia 409 ao concluir um atendimento iniciado um minuto antes.

O `PrismaService` agora define UTC somente dentro da transação, na mesma consulta parametrizada que associa a empresa. Uma segunda conexão verifica os instantes reais gravados. Dados preexistentes não foram convertidos. Antes de reaproveitar bases de teste gravadas pela versão anterior com fuso diferente de UTC, conferir os horários contratados.

### Disputa de horários

Se uma transação independente confirmasse a ocupação após a consulta de disponibilidade, a restrição do banco impedia a duplicação, mas a API respondia 500. O código agora reconhece apenas a violação de exclusão `23P01` do modelo `Appointment` na reserva e na remarcação. Ambos os casos retornam 409. A chave continua disponível após a recusa e uma remarcação recusada preserva a reserva anterior. Os testes usam duas conexões e aguardam o bloqueio real no PostgreSQL.

## Testes na revisão

- Antes da mudança de permissões, a suíte da agenda passou com 22 testes. Em instalação com privilégios padrão amplos, os dois testes do histórico falharam. Após `prisma migrate deploy`, `prisma migrate status` indicou 16 migrations e `npm run test:e2e -- --runInBand tenant-rls` passou com 11 testes em cada um dos dois cenários. `prisma migrate dev` no banco isolado confirmou a reprodução sem mudança de schema.
- Após o ajuste de horários, `npm test -- --runInBand prisma.service.spec.ts` passou com 6 testes e `npm run test:e2e -- --runInBand appointments` com 24. Os quatro testes selecionados de horários e filtros também passaram com Node em UTC e banco em `Asia/Kathmandu`. O ESLint dos arquivos alterados passou sem avisos.
- No teste de conflito confirmado após a consulta, a reserva e a remarcação retornaram 500 antes do ajuste e 409 depois. `npm test -- --runInBand appointments.service.spec` passou com 25 testes. `npm run test:e2e -- --runInBand appointments --randomize --seed=312612 --showSeed` passou com 26 testes. ESLint com zero avisos e `tsc --noEmit --incremental false` passaram.

A suíte completa, a cobertura e o build após as correções ainda estão pendentes.

## Riscos e pendências

- Na revisão, `npm audit --omit=dev` terminou com código 1 e 13 alertas, 2 críticos (`cross-spawn` e `proxy-addr`), 9 altos e 2 moderados. `npm audit` também retornou 1, com 36 no total, 3 críticos (incluindo `handlebars`), 12 altos e 21 moderados. Os totais se sobrepõem. `git diff main HEAD` confirmou que `backend/package.json` e `backend/package-lock.json` permanecem idênticos aos da base. Avaliar exposição e correções em tarefa dedicada antes de produção.
- O banco e a base temporária do Prisma precisam oferecer `btree_gist`. Avaliar as permissões do provedor e o tempo de criação de índices e validação das restrições em bases grandes. O Jest emite o aviso experimental de VM Modules.
- Pagamentos, cobrança de atendimentos e [Fornecedores](docs/02-roadmap-de-desenvolvimento.md) seguem fora desta entrega. A cobrança futura deverá reutilizar as baixas registradas.

## Próxima ação exata

Conferir os commits local e remoto. Revisar a visibilidade do vínculo de estoque com o atendimento após mudanças de perfil e concluir as validações em banco limpo e atualizado desde `main`. Registrar os resultados e manter o PR em rascunho sem merge ou deploy.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
