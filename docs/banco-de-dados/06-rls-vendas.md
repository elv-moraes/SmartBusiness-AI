# Vendas, estoque e isolamento por empresa

A [API de Vendas](../especificacoes/05-vendas.md) usa o mesmo contexto transacional de empresa do catálogo. O papel de execução é `smartbusiness_app`. O proprietário `smartbusiness_migrate` fica restrito às migrations e à preparação e limpeza de dados temporários nos testes.

## Estrutura

| Tabela | Dados e restrições principais |
| --- | --- |
| `sales` | Empresa, autor, [cliente opcional da própria empresa](07-rls-clientes.md), atendimento opcional da mesma empresa, chave única por empresa, data e valores originais. O total é igual ao subtotal menos o desconto. |
| `sale_items` | Uma linha por empresa, venda e produto. O nome e o preço vêm do catálogo. A quantidade é positiva e o valor da linha corresponde ao preço multiplicado pela quantidade. |
| `sale_cancellations` | No máximo um cancelamento por empresa e venda. Inclui motivo, autor, data e chave única por empresa. Sua existência determina a situação da venda. |
| `stock_movements` | O campo opcional `sale_id` é obrigatório para `SALE` e `SALE_RETURN` e fica vazio nos tipos manuais. A chave estrangeira composta identifica a linha da venda na mesma empresa. |

A primeira [migration](../../backend/prisma/migrations/20261229221500_sales_movement_types/migration.sql) acrescenta os tipos ao enum e encerra a transação antes de utilizá-los. A [segunda](../../backend/prisma/migrations/20261229221501_sales/migration.sql) inclui as tabelas, os vínculos e as permissões em uma única transação. Os movimentos anteriores preservam os saldos e recebem `sale_id` nulo. O índice único por empresa, venda, produto e tipo limita a uma saída e um retorno por item. Movimentos manuais mantêm suas chaves independentes.

A [terceira migration](../../backend/prisma/migrations/20261230000000_guard_sale_movements/migration.sql) acrescenta dois gatilhos para novas movimentações de venda. Ambos usam os privilégios do chamador e respeitam a RLS. O runtime não recebe permissão de execução direta. As movimentações manuais ficam fora desses gatilhos.

- `check_sale_movement` confere a quantidade e o autor da saída com o item e a venda. Uma devolução exige uma saída correspondente e não pode superar a quantidade debitada. O gatilho também bloqueia novos lançamentos de venda quando já existe um cancelamento.
- `sale_return_requires_cancellation` verifica na confirmação da transação se cada devolução possui um cancelamento da mesma empresa, venda e autor na própria transação. Uma falha desfaz inclusive a atualização do saldo.

A conferência compara o `xmin` das duas inserções antes de confirmar a operação. Isso impede que um cancelamento sem reposição feito em outra conexão valide uma devolução pendente. O serviço deve gravar as duas partes no mesmo nível da transação, inclusive se passar a usar [pontos de salvamento](https://www.postgresql.org/docs/18/subxacts.html). A [coluna de sistema](https://www.postgresql.org/docs/18/ddl-system-columns.html) só participa dessa verificação local. O identificador permanente continua sendo o UUID da venda.

As três tabelas novas revogam os privilégios padrão e concedem somente SELECT e INSERT ao runtime. Cada tabela tem duas políticas RLS exclusivas para esse papel. A expressão `company_id = NULLIF(current_setting('app.company_id', true), '')::uuid` filtra leituras e valida inserções. Contexto ausente ou vazio não habilita acesso. O proprietário permanece privilegiado, como no restante do projeto.

## Integridade da cobrança de serviço

A [migration de cobrança](../../backend/prisma/migrations/20270101230000_appointment_billing/migration.sql) acrescenta `appointment_id` opcional a `sales`. O vínculo composto com `appointments(company_id, id)` restringe a origem à empresa. A unicidade de `(company_id, appointment_id)` permite várias vendas diretas com vínculo nulo e uma única venda por atendimento, mesmo após cancelamento. As políticas de RLS e as permissões das tabelas permanecem em vigor.

- O atendimento concluído é imutável. O gatilho diferido `appointment_sale_terms` confere a situação, o cliente e a igualdade entre o subtotal e o preço contratado somado às linhas da venda.
- O gatilho `billed_material_matches_usage` exige a mesma transação para venda e itens pela comparação de `xmin`. Confere o débito `SERVICE_USAGE` por empresa, atendimento, produto e quantidade, o nome e o preço do produto ativo e o limite do subtotal. A restrição única da [Agenda](08-rls-servicos-agenda.md) identifica a baixa original sem alterar o histórico.
- `check_sale_movement` bloqueia `SALE` em cobranças de atendimento. Para `SALE_RETURN`, a chave estrangeira exige um item vendido. O limite é a quantidade da baixa original, direta ou de atendimento. A exigência de cancelamento na mesma transação continua valendo.
- Os gatilhos usam os privilégios do chamador e nomes de tabelas qualificados. O papel da API não pode executar as funções diretamente.

## Fluxo transacional

Em todas as rotas de Vendas, o serviço verifica a conta ativa, o vínculo com a empresa e o perfil atual dentro da transação. Nas escritas, `FOR SHARE` mantém a autorização estável até o fim da operação. O token também precisa autorizar a ação.

As escritas em Vendas e nas movimentações manuais usam `READ COMMITTED` explicitamente. Assim, depois de esperar pela trava de uma chave, a próxima consulta vê a operação que acabou de ser confirmada. A lista e o detalhe de Vendas usam `REPEATABLE READ` para ler todos os dados no mesmo instante lógico.

1. O serviço serializa a chave por empresa e operação com uma trava transacional. Reenvios válidos reutilizam o registro. Se a operação falhar, o rollback libera a chave.
2. Na venda direta identificada, o serviço bloqueia o cadastro ativo com `FOR SHARE`. Na cobrança, usa `FOR UPDATE` no atendimento, verifica se a conclusão foi confirmada e se ainda não há venda. Depois lê as quantidades dos materiais selecionados. As duas rotas compartilham o espaço de chaves de criação.
3. O PostgreSQL bloqueia os produtos cobrados em ordem de UUID durante a leitura do preço e do estado de ativação. Os valores são calculados em centavos. O preço unitário usa `DECIMAL(12,2)` e os totais usam `DECIMAL(24,2)`.
4. Na venda direta, o serviço de estoque recebe a transação de Vendas. Cobrar um atendimento dispensa qualquer escrita no estoque. Cada atualização condicional verifica saldo ou capacidade no próprio UPDATE. O novo saldo vem de RETURNING. A versão dos metadados permanece inalterada.
5. Venda, itens, eventuais alterações de saldo e histórico são confirmados juntos. Cada movimentação tem uma chave interna própria. Reenvios da venda são comparados no nível do comando inteiro.
6. O cancelamento também serializa o identificador da venda para impedir duplicação com chaves diferentes. O serviço grava as reposições antes de inserir o cancelamento que encerra a venda. Os autores da venda e do cancelamento podem ser diferentes. Se a lista de devoluções for vazia, o serviço registra apenas o cancelamento.

O banco restringe valores por linha, vínculos entre empresas, unicidade e tipos de operação. O serviço verifica a soma dos itens, a disponibilidade do produto para venda e a quantidade efetivamente devolvida. É necessário passar pelo serviço para preservar essas regras. A autoria registra o UUID do JWT e segue o histórico de movimentações manuais.

## Verificação

Os [testes de integração](../../backend/test/sales.e2e-spec.ts) usam duas empresas temporárias. Eles cobrem alterações de perfil com token vigente, desativação, isolamento, vínculos, gatilhos de integridade, descontos, preços históricos, concorrência, repetição de comandos, falta de saldo e falha na reposição. Para repeti-los, use um PostgreSQL local de testes com os papéis separados e todas as migrations aplicadas. A [suíte de cobrança](../../backend/test/appointment-billing.e2e-spec.ts) também exercita os gatilhos com a conta da API, o limite de 100 materiais e a concorrência com a conclusão. Dentro de `backend`, execute `npm run test:e2e -- --runInBand sales.e2e-spec.ts appointment-billing.e2e-spec.ts`.
