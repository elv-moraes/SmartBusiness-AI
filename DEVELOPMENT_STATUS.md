# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026 na branch `feat/services-appointments` do repositório `elv-moraes/SmartBusiness-AI`. Ler também o [protocolo de trabalho](AGENTS.md) antes de retomar.

## Último checkpoint

O [Draft PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12) está aberto para revisão. A base `main` permanece em `2a817a3`, após o PR #11. Não houve merge ou deploy. Este checkpoint atualiza somente `DEVELOPMENT_STATUS.md`. Para obter o identificador do próprio checkpoint, conferir `git log -1 --oneline` e o HEAD do PR.

- O último commit de código e configuração do backend, [`c03c0cc`](https://github.com/elv-moraes/SmartBusiness-AI/commit/c03c0cca1029bd4e2aaec3535e8ff8e2a640ad94), ajustou `backend/eslint.config.mjs` e atualizou este arquivo. A última alteração funcional foi `7fe7061` e a última adição de testes foi `34d3e47`.
- A retomada recuperou os três commits de documentação até `961d457`. A árvore do backend era idêntica à de `6138c71`. O checkpoint `ce77506` registrou a sincronização, sem perda de trabalho local.
- O [diff do PR](https://github.com/elv-moraes/SmartBusiness-AI/pull/12/files) reúne 22 arquivos criados e 20 modificados. Inclui os módulos `services` e `appointments`, validações compartilhadas, integração com Estoque e Vendas, schema Prisma, duas migrations novas, testes, configuração de lint, regras do repositório e documentação.

## Funcionalidades implementadas

- [Catálogo e agenda](docs/especificacoes/07-servicos-e-agenda.md) com duração, preço decimal, desativação, reservas, remarcação com versão, histórico por cliente, cancelamento e conclusão. A reserva preserva as condições originais do serviço.
- `OWNER` e `MANAGER` administram a agenda e o catálogo. `EMPLOYEE` pode consultar o catálogo e ser profissional. A API revalida a conta e o perfil em toda operação, inclusive nos reenvios.
- [Proteção no banco](docs/banco-de-dados/08-rls-servicos-agenda.md) com RLS, vínculos por empresa e impedimento de sobreposição por cliente e profissional. Reservas e encerramentos usam chaves de idempotência.
- A conclusão baixa até 100 materiais com movimentos `SERVICE_USAGE` na mesma transação. Se faltar saldo, todas as baixas e a conclusão são desfeitas. O cancelamento libera o horário sem movimentar estoque.

## Comandos e resultados

Validações executadas em ambiente isolado. O GitHub não mostrou execuções de Actions para o commit `c03c0cc` na consulta após a abertura do PR.

| Verificação | Resultado |
| --- | --- |
| `npm ls --depth=0`, `prisma format`, `prisma validate`, `prisma generate` | Aprovados |
| `prisma migrate status` e `prisma migrate diff` | 15 migrations aplicadas, sem diferença estrutural |
| Prettier, `eslint "{src,apps,libs,test}/**/*.ts" --max-warnings=0` e `npm run lint -- --max-warnings=0` | Aprovados, sem avisos do ESLint |
| `tsc --noEmit --incremental false` e `npm run build` | Aprovados |
| `npm test -- --runInBand` | 452 testes em 35 suítes |
| `npm run test:e2e -- --runInBand` | 173 testes em 10 suítes |
| Repetições com `--randomize` | Unitários com semente `3112026` e E2E com `31122026` aprovados |
| `npm run test:e2e -- --maxWorkers=2` | 173 aprovados em paralelo |
| Repetição seletiva em `REPEATABLE READ` | 45 testes de agenda, clientes e permissões e 6 de vendas aprovados |
| `npm run test:cov` com coleta restrita a `services` e `appointments` | 100% das linhas e funções, 87,09% das ramificações |
| `git diff --check main HEAD`, `git fsck --no-dangling --no-reflogs` e inspeção do diff | Sem erros, migrations anteriores preservadas, sem padrões de segredos detectados |

O total é de **625 testes distintos**. As repetições ficam fora da soma. A última execução completa foi feita depois de regenerar o cliente Prisma em `c03c0cc`. Em cópia limpa, foram reproduzidos 19 erros de formatação em `src/generated/prisma/**`. O ESLint agora ignora essa saída. A comparação SHA-256 confirmou que o lint preservou o cliente gerado.

No PostgreSQL 18.4 isolado foram verificadas instalação limpa e atualização de 13 para 15 migrations. Os três bancos de teste passaram nas verificações de checksums, RLS nas 11 tabelas, 6 políticas novas, 2 restrições de exclusão, privilégios e limpeza dos dados temporários. Os testes incluíram concorrência, reenvios, disputa de estoque com Vendas, cancelamento e reversão integral em falha.

## Riscos e pendências

- `npm audit --omit=dev` retornou 13 alertas, com 2 críticos em `cross-spawn` e `proxy-addr`, 9 altos e 2 moderados. `npm audit` retornou 36 no total, com 3 críticos, incluindo `handlebars`, 12 altos e 21 moderados. Ambos terminaram com código 1. Os resultados se sobrepõem. `backend/package.json` e `backend/package-lock.json` são idênticos aos da `main`. Avaliar exposição e correções em tarefa dedicada antes de produção. Nenhuma atualização automática foi aplicada.
- A extensão `btree_gist` precisa estar disponível no destino e no banco temporário do Prisma. Avaliar permissões do provedor e tempo de validação de índices e restrições antes de aplicar em uma base grande. O Jest mantém o aviso experimental de VM Modules.
- Cobrança e pagamentos de atendimentos continuam pendentes. A integração futura deve reutilizar os movimentos existentes para evitar baixa dupla. Fornecedores segue no [roadmap](docs/02-roadmap-de-desenvolvimento.md).

## Próxima ação exata

Conferir `git status --short --branch`, o último commit local, a referência remota e o HEAD do [Draft PR #12](https://github.com/elv-moraes/SmartBusiness-AI/pull/12). Preservar qualquer trabalho adicional. A próxima etapa é a revisão técnica do PR, com atenção às permissões, à concorrência da agenda e ao consumo de materiais. Repetir as validações se houver correções. Manter o PR em rascunho até nova orientação. Merge e deploy dependem de autorização explícita.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
