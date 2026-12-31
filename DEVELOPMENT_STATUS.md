# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026 na branch `feat/services-appointments` de `elv-moraes/SmartBusiness-AI`. O protocolo de [AGENTS.md](AGENTS.md) vale para cada etapa.

## Estado recuperado

- A `main` está em `2a817a3`, com [Clientes](https://github.com/elv-moraes/SmartBusiness-AI/pull/11) integrado. O último commit de implementação da agenda é `7fe7061`. O último commit de código de teste é `34d3e47`.
- O checkpoint remoto `961d457` inclui os três commits documentais posteriores a `6138c71`. A cópia local estava limpa em `6138c71`. A sincronização preservou todos os arquivos e confirmou a mesma árvore Git de `backend` em ambos os pontos.
- Esta etapa alterou somente `DEVELOPMENT_STATUS.md`. A consulta ao GitHub não localizou PR para a branch nem execuções de Actions no checkpoint.
- Catálogo, reservas, remarcação, histórico por cliente, cancelamento, conclusão e consumo de materiais estão implementados. Consulte o [contrato](docs/especificacoes/07-servicos-e-agenda.md), o [isolamento](docs/banco-de-dados/08-rls-servicos-agenda.md) e o [roadmap](docs/02-roadmap-de-desenvolvimento.md).

## Evidências e validações

- Nesta retomada, `git status --short --branch`, `git rev-parse`, `git log`, `git diff --check main HEAD` e `git fsck --no-reflogs --no-dangling` confirmaram a sincronização e a integridade da cópia.
- Registros recuperados do mesmo backend em 31/12/2026 mostram `npm test` com 452 testes unitários e `npm run test:e2e` com 173 de integração aprovados. Também passaram as repetições aleatórias e a integração em paralelo. Nesta etapa de recuperação ainda não houve nova execução.
- A instalação limpa e a atualização de 13 para 15 migrations foram testadas no PostgreSQL 18.4 isolado. O ensaio de atualização preservou login, clientes, comprovantes, cancelamento e estoque. A API compilada aceitou um atendimento sem materiais e um com 100 produtos, sem duplicação no reenvio.

## Pendências e próxima ação

Revisar a implementação, repetir Prisma, formatação, lint, TypeScript, build, testes e verificações de permissões e concorrência em bancos locais isolados. Registrar os resultados e as correções necessárias em outro checkpoint. Conferir novamente o GitHub e abrir o Draft PR autorizado se ainda estiver ausente.

O banco requer `btree_gist`. A futura cobrança deverá reutilizar as baixas de materiais. Fornecedores, cobranças, pagamentos e alertas automáticos continuam pendentes. Sem autorização para merge ou deploy.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
