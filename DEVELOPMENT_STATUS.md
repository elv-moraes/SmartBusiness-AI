# Business AI — Estado do desenvolvimento

Atualizado em 31/12/2026. O protocolo de checkpoints agora é obrigatório também em AGENTS.md (commit a6a8d6ff). Este arquivo é um checkpoint operacional, não uma certificação de segurança.

## Estado atual
- Repositório: elv-moraes/SmartBusiness-AI.
- Branch ativa: `feat/services-appointments`.
- Último commit anterior a este checkpoint: [6138c710](https://github.com/elv-moraes/SmartBusiness-AI/commit/6138c710a9a12046fb4b2f061f1b474abdadf285), documentação de regras, permissões e uso da agenda e materiais.
- [PR #11](https://github.com/elv-moraes/SmartBusiness-AI/pull/11) (Clientes) confirmado como integrado à main.
- PR #12 não localizado na consulta. Confirmar se existe outro PR para a branch antes de abrir um novo.
- Alterações locais não enviadas não são visíveis neste checkpoint.

## Funcionalidades registradas
A documentação da branch indica implementação de catálogo de serviços, reservas, remarcações, prevenção de sobreposição, histórico de atendimentos, conclusão/cancelamento, idempotência e baixa transacional de materiais (SERVICE_USAGE). Também registra RLS, controle de versão e permissões por papel. A implementação e os resultados dos testes precisam ser conferidos na retomada; documentação não substitui validação.
Referências: [AGENTS.md](AGENTS.md), [contrato](docs/especificacoes/07-servicos-e-agenda.md), [RLS](docs/banco-de-dados/08-rls-servicos-agenda.md), [roadmap](docs/02-roadmap-de-desenvolvimento.md).

## Validações
O PR #11 registra 356 testes unitários em 30 suítes e 151 e2e em 9 suítes aprovados, além de Prisma, lint, TypeScript, build e testes de isolamento. Esses resultados são históricos, não comprovam a branch atual.
Nesta atualização foi consultado o GitHub e a documentação; nenhum teste local foi executado. Resultados da agenda e da main após merge ainda precisam ser recuperados ou reproduzidos.

## Pendências e riscos
- Recuperar alterações locais eventualmente não enviadas, sem sobrescrever trabalho existente.
- Confirmar código, migrations, segurança multiempresa, concorrência, permissões e resultados de CI/testes da agenda.
- Fornecedores, cobrança de atendimentos, pagamentos e envio automático de alertas continuam pendentes conforme roadmap.
- Não duplicar baixas de estoque na futura cobrança.
- Nenhum merge ou deploy autorizado por este checkpoint.

## Próxima ação exata
1. Ler AGENTS.md e este arquivo; verificar git status, branch, HEAD e remoto. Preservar mudanças locais.
2. Comparar a branch com main e com o último checkpoint; verificar PRs existentes e CI.
3. Revisar implementação e testes da agenda contra o contrato e as regras de segurança.
4. Executar validações aplicáveis: Prisma format/validate/generate, status e diff de migrations em banco local isolado, dependências, formatação, lint, TypeScript, build, testes unitários e e2e, RLS e concorrência. Registrar comandos, resultados e falhas reais.
5. Corrigir falhas, repetir validações, salvar checkpoint e abrir Draft PR conforme autorização anterior, se ainda não existir. Não fazer merge nem deploy.

## Protocolo permanente obrigatório
- Dividir tarefas em etapas pequenas e verificáveis.
- Atualizar este arquivo a cada checkpoint com data, branch, último commit de código, arquivos alterados, concluídos, pendências, comandos, resultados, riscos e próxima ação.
- Fazer commit e push frequentes na branch autorizada, respeitando AGENTS.md e a autorização explícita para operações Git; nunca incluir segredos.
- Identificar testes não executados ou falhas; não declarar conclusão sem evidência.
- Não depender de aviso de limite de uso. Ao retomar, consultar GitHub e ambiente local, se disponível, antes de continuar.
- Nunca fazer merge, deploy, operações destrutivas ou migrations destrutivas sem autorização explícita.
