# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026 na branch `feat/services-appointments` de `elv-moraes/SmartBusiness-AI`. Consultar também o [protocolo de trabalho](AGENTS.md).

## Revisão técnica do [Draft PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12)

A revisão começou em `14cec5d` com Git local e remoto sincronizados e `main` em `2a817a3`. O catálogo e a [agenda](docs/especificacoes/07-servicos-e-agenda.md) já incluem reservas, controle de horários por cliente e profissional, remarcações com versão, histórico, cancelamento e conclusão com consumo atômico de materiais. A autorização usa a conta ativa e o perfil do token. Há RLS nas onze tabelas de negócio. O PR permanece em rascunho, sem merge nem deploy.

## Checkpoint de permissões sobre materiais

Os commits `7ccff28`, `2733229` e `08da481` corrigiram respectivamente o acesso ao histórico, os horários e a resposta de conflito. Este checkpoint modifica `backend/src/stock-movements/stock-movements.controller.ts`, `backend/test/appointments.e2e-spec.ts`, `docs/especificacoes/03-movimentacoes-de-estoque.md` e `DEVELOPMENT_STATUS.md`. Obter o identificador atual com `git log -1 --oneline`.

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

## Testes na revisão

- Antes da mudança de permissões, a suíte da agenda passou com 22 testes. Em instalação com privilégios padrão amplos, os dois testes do histórico falharam. Após `prisma migrate deploy`, `prisma migrate status` indicou 16 migrations e `npm run test:e2e -- --runInBand tenant-rls` passou com 11 testes em cada um dos dois cenários. `prisma migrate dev` no banco isolado confirmou a reprodução sem mudança de schema.
- Após o ajuste de horários, `npm test -- --runInBand prisma.service.spec.ts` passou com 6 testes e `npm run test:e2e -- --runInBand appointments` com 24. Os quatro testes selecionados de horários e filtros também passaram com Node em UTC e banco em `Asia/Kathmandu`. O ESLint dos arquivos alterados passou sem avisos.
- No teste de conflito confirmado após a consulta, a reserva e a remarcação retornaram 500 antes do ajuste e 409 depois. `npm test -- --runInBand appointments.service.spec` passou com 25 testes. `npm run test:e2e -- --runInBand appointments --randomize --seed=312612 --showSeed` passou com 26 testes. ESLint com zero avisos e `tsc --noEmit --incremental false` passaram.
- A regressão do vínculo falhou por ausência do cabeçalho antes do ajuste. Depois, `npm run test:e2e -- --runInBand 'appointments|stock-movements|permissions'` passou com 73 testes. O teste específico passou também com comparação integral dos registros. ESLint sem avisos. `prisma migrate deploy` em banco novo aplicou as 16 migrations e a suíte de isolamento passou com 11 testes. O cenário de atualização foi preparado com 13 migrations da base `main`.

## Riscos e pendências

- Na revisão, `npm audit --omit=dev` terminou com código 1 e 13 alertas, 2 críticos (`cross-spawn` e `proxy-addr`), 9 altos e 2 moderados. `npm audit` também retornou 1, com 36 no total, 3 críticos (incluindo `handlebars`), 12 altos e 21 moderados. Os totais se sobrepõem. `git diff main HEAD` confirmou que `backend/package.json` e `backend/package-lock.json` permanecem idênticos aos da base. Avaliar exposição e correções em tarefa dedicada antes de produção.
- O banco e a base temporária do Prisma precisam oferecer `btree_gist`. Avaliar as permissões do provedor e o tempo de criação de índices e validação das restrições em bases grandes. O Jest emite o aviso experimental de VM Modules.
- Pagamentos, cobrança de atendimentos e [Fornecedores](docs/02-roadmap-de-desenvolvimento.md) seguem fora desta entrega. A cobrança futura deverá reutilizar as baixas registradas.

## Próxima ação exata

Conferir o HEAD da branch, rodar a matriz completa do backend e concluir a atualização em PostgreSQL isolado com dados sintéticos da `main`. Conferir o diff e o estado remoto, registrar as evidências, manter o PR em rascunho e aguardar autorização para merge e deploy.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
