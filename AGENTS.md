# AGENTS.md

## Contexto do Projeto

- O produto atual se chama Business AI.
- O repositório/pasta ainda pode se chamar SmartBusiness-AI.
- O sistema é um SaaS multiempresa para pequenos comércios e prestadores de serviços.
- Gestão, indicadores, alertas e previsões devem funcionar sem API de IA generativa. Qualquer integração generativa é futura, modular e opcional.
- O backend usa NestJS + TypeScript.
- O banco de dados usa PostgreSQL + Prisma.
- O frontend planejado usa React + TypeScript + Vite + Tailwind CSS.
- A Fase 5 cobre vendas diretas de produtos e cobrança de atendimentos concluídos. A Fase 4 inclui Clientes, Serviços, Agenda e Fornecedores.
- Os módulos de categorias e produtos estão concluídos, com RLS local validado em ambas as tabelas.
- A API já consulta estoque baixo em `GET /stock-alerts` para produtos ativos com mínimo positivo. A pendência de alertas se refere ao envio automático de avisos.
- Produtos usa preços decimais em strings na API, vínculo composto com categoria, optimistic locking por version e desativação por isActive.
- O saldo de produtos nasce em zero e não é editável pelo CRUD. Movimentações manuais de Estoque estão implementadas com ledger imutável para o runtime, RLS, transações atômicas e idempotência por empresa.
- Movimentações usam ENTRY, ADJUSTMENT_IN, ADJUSTMENT_OUT, LOSS e RETURN; não incrementam Product.version. Reenvios exigem Idempotency-Key e são serializados por trava transacional de empresa/chave.
- As treze tabelas atuais de negócio usam RLS. A API acessa usuários e empresas no contexto da empresa autenticada. Somente o login busca uma conta ativa por e-mail pela função `public.auth_lookup_user_by_email(text)`.
- Vendas de produtos usam preços do catálogo, desconto fixo e chaves de idempotência por empresa e operação. `SALE` e `SALE_RETURN` são exclusivos de Vendas. O cancelamento é integral e repõe somente as quantidades confirmadas em `returnedItems`.
- Clientes usa versão para edições e desativação por `isActive`. Apenas OWNER e MANAGER podem consultar e editar cadastros, filtrar vendas por cliente e ver o `customerId` opcional da venda. Manter contatos e anotações fora dos comprovantes. Compras canceladas ficam fora dos indicadores.
- Fornecedores exige OWNER ou MANAGER em todas as rotas. Contatos e vínculos com produtos compartilham uma versão. Manter as chaves compostas por empresa, a regra de alerta compartilhada e a separação entre cadastro, compra e movimentação de estoque.
- O catálogo de serviços usa preços decimais e duração em minutos. OWNER e MANAGER operam a agenda. EMPLOYEE pode consultar o catálogo. Preservar o preço, a duração e o nome contratados em remarcações.
- Reservas e encerramentos exigem Idempotency-Key. A agenda usa intervalos semiabertos e exclusão por cliente e profissional no PostgreSQL com `btree_gist`. Somente a conclusão pode registrar `SERVICE_USAGE`, na mesma transação do atendimento. A cobrança reutiliza as baixas registradas.
- Em Vendas, OWNER e MANAGER podem cobrar uma única vez por atendimento concluído, ver e filtrar por `appointmentId`. Preservar o cliente e os termos da reserva, a chave de criação compartilhada com a venda direta e o vínculo após cancelamento. Usar as quantidades de `SERVICE_USAGE` das peças selecionadas e seus preços de catálogo na cobrança. Nunca lançar outra baixa para essas peças.
- Pagamentos e envio automático de alertas continuam pendentes. Uma venda não implica recebimento.

## Regras de Arquitetura e Segurança

- Todo dado pertencente a uma empresa deve respeitar isolamento multiempresa.
- Nunca confiar em `companyId` enviado pelo cliente quando a empresa puder ser obtida do usuário autenticado.
- Nas rotas autenticadas, `companyId` deve ser derivado do JWT/request.user.
- Os papéis atuais são `OWNER`, `MANAGER` e `EMPLOYEE`.
- Proteger endpoints autenticados com autenticação e autorização.
- Usar `withActor` nas operações autenticadas. Conferir o perfil do JWT e a conta ativa da mesma empresa no banco antes de acessar dados, inclusive em reenvios. Reutilizar o mesmo `tx` até o fim da operação.
- Senhas devem permanecer protegidas com Argon2 e nunca ser retornadas pela API.
- Aplicar rate limiting, especialmente em autenticação.
- Configurar security headers e CORS explicitamente.
- Manter os filtros explícitos por empresa e usar o mesmo `tx` de `withCompanyContext` em cada operação autenticada. Incluir RLS e privilégios mínimos nas novas tabelas multiempresa.
- Em `users`, selecionar os campos públicos explicitamente. O runtime não tem leitura direta de `password_hash`. Nunca usar a função de login para consultas comuns.
- Nos testes de integração, usar duas conexões no mesmo banco local. Reservar a conexão de migrations à criação e à limpeza de empresas temporárias e seus dados pelo helper de testes.
- Nunca confiar apenas em filtros da aplicação para isolamento multiempresa quando houver uma proteção adicional viável no banco.
- Segredos e variáveis de ambiente nunca devem ser exibidos, commitados ou adicionados ao código.
- Preservar o `ValidationPipe` global e as validações por DTO.
- IA, integrações e automações nunca devem alterar o banco diretamente: devem passar pelos mesmos services, regras de negócio, autorização e validações das operações humanas.

## Prisma e Banco de Dados

- Para alterações do Prisma, primeiro validar e formatar o schema antes de criar migrations.
- Não executar migrations destrutivas sem autorização explícita.
- Manter relações multiempresa explícitas nos modelos que pertencem a uma empresa.
- Preferir índices e restrições que reforcem isolamento, unicidade e integridade dos dados.
- Alterações de estoque nunca devem ser feitas por simples sobrescrita da quantidade atual.
- Alterações de estoque devem ocorrer através de operações de domínio transacionais e gerar movimentação auditável.
- Vendas e operações que alteram estoque devem usar transações e atualizações atômicas.
- Usar optimistic locking/versionamento onde houver risco de sobrescrita concorrente de edições.
- Operações repetíveis críticas devem suportar idempotência quando aplicável.

## Git e Operações Sensíveis

- Não fazer `git commit`, `git push`, `git reset`, `git rebase` ou outras operações Git que alterem histórico/remoto sem autorização explícita.
- Não executar comandos destrutivos sem autorização explícita.
- Antes de editar, verificar o estado atual do Git quando a tarefa envolver mudanças em arquivos.
- Preservar alterações existentes que não foram feitas pelo Codex.

## Checkpoints e Continuidade (obrigatório)

- Antes de iniciar ou retomar qualquer tarefa, consultar `DEVELOPMENT_STATUS.md`, verificar o estado do Git, a branch, o HEAD e o remoto, e preservar alterações existentes.
- Dividir o desenvolvimento em etapas pequenas e verificáveis. Criar checkpoints preventivos após cada etapa consistente, sem esperar a conclusão do módulo ou um aviso de limite de uso.
- Atualizar `DEVELOPMENT_STATUS.md` em cada checkpoint com data, branch, último commit de código, arquivos alterados, funcionalidades concluídas, pendências, comandos e resultados reais dos testes, riscos e próxima ação exata.
- Salvar os checkpoints com commit e push na branch autorizada, respeitando a exigência de autorização explícita para operações Git. Se não houver autorização, solicitá-la e informar que o progresso ainda não está protegido no remoto.
- Ao retomar após interrupção, conferir o último checkpoint remoto e recuperar alterações locais disponíveis sem sobrescrevê-las. Não presumir que trabalho não enviado foi preservado.
- Não declarar testes aprovados sem evidência. Não incluir segredos, fazer merge, deploy ou operações destrutivas sem autorização explícita.

## Qualidade

- Preferir mudanças pequenas, verificáveis e compatíveis com a arquitetura existente.
- Antes de considerar uma implementação concluída, executar conforme aplicável:
  - lint;
  - testes;
  - build.
- Criar ou atualizar testes quando a mudança alterar regras de negócio, permissões, isolamento multiempresa ou contratos da API.
- Manter DTOs, services, controllers e modules seguindo os padrões já existentes no backend.

## Relatório ao Final de Cada Tarefa

Ao terminar uma tarefa, apresentar:

- arquivos criados;
- arquivos modificados;
- decisões tomadas;
- comandos executados;
- resultados dos testes;
- riscos ou pendências.
