# Clientes e histórico de compras

O cadastro serve para identificar quem fez uma compra e consultar compras anteriores. Uma loja pode continuar registrando vendas de balcão sem identificar o comprador.

## Acesso e operações

A API exige JWT. `OWNER` e `MANAGER` podem usar as quatro rotas. A API confere o perfil do token e o perfil atual da conta na empresa em cada operação. As respostas de Clientes e Vendas usam `Cache-Control: private, no-store`.

| Rota | Resultado |
| --- | --- |
| `POST /customers` | 201 com o cadastro ativo e `version` igual a 1 |
| `GET /customers` | 200 com a lista paginada e o total de registros |
| `GET /customers/:id` | 200 com o cadastro, as anotações e o resumo de compras |
| `PATCH /customers/:id` | 200 com os dados atualizados e a próxima versão |

`EMPLOYEE` mantém a consulta de vendas sem o campo `customerId`. O cadastro e o filtro de vendas por cliente exigem acesso de gestão. O funcionário promovido precisa renovar o login para usar as novas permissões. O gerente rebaixado perde o acesso aos clientes na operação seguinte.

## Cadastrar e editar

Somente o nome é obrigatório. O sistema admite homônimos e contatos compartilhados. Use o `id` retornado para identificar o cadastro.

```json
{
  "name": "Ana Silva",
  "email": "ana@example.test",
  "phone": "+55 (85) 90000-0000",
  "notes": "Prefere retirar na loja."
}
```

| Campo | Regra |
| --- | --- |
| `name` | De 2 a 120 caracteres, sem caracteres de controle |
| `email` | E-mail válido de até 254 caracteres, convertido para minúsculas |
| `phone` | De 7 a 15 dígitos, com até 30 caracteres ao todo. Aceita `+` inicial, parênteses, espaços, pontos e hífens |
| `notes` | De 1 a 1.000 caracteres. Use apenas anotações necessárias ao atendimento |
| `isActive` | Booleano disponível na edição |
| `version` | Inteiro obrigatório na edição, obtido na leitura mais recente |

A API remove espaços nas extremidades dos textos e rejeita sequências Unicode inválidas com HTTP 400. Os limites máximos de nome, busca e anotações contam pontos de código Unicode, como no PostgreSQL. Um emoji pode ocupar mais de um ponto de código.

Na edição, o campo omitido conserva o valor. Use `null` para apagar e-mail, telefone ou anotações. O servidor define a empresa a partir da conta autenticada e gera o UUID, `createdAt` e `updatedAt`.

Para desativar um cadastro que está na primeira versão, envie ao `PATCH` o seguinte corpo.

```json
{ "version": 1, "isActive": false }
```

A desativação impede novas vendas diretas vinculadas. A cobrança de um atendimento já concluído preserva o cliente da reserva, inclusive após a desativação. Ela preserva as compras, a consulta, os reenvios válidos e os cancelamentos. Para reativar, informe `true` com a versão atual. Não há exclusão física pela API.

## Localizar um cliente

`GET /customers?search=Ana&isActive=true&page=1&limit=20` procura o trecho literal no nome sem distinguir maiúsculas de minúsculas. `%` e `_` são caracteres de busca comuns. Sem `isActive`, a lista inclui ativos e inativos.

A ordenação usa nome e UUID crescentes. A primeira página é 1 e o limite padrão é 20, com máximo de 100. Cada elemento de `data` traz `id`, `name`, `email`, `phone`, `isActive` e `version`. O objeto `meta` traz `page`, `limit`, `total` e `totalPages`.

## Registrar e consultar compras

Para associar uma compra, inclua `customerId` com o UUID v4 de um cliente ativo da empresa em [`POST /sales`](05-vendas.md). Omita o campo para uma venda de balcão. O vínculo fica definido na criação. Não há associação automática de vendas antigas por nome ou e-mail.

Consulte `GET /sales?customerId=<uuid>` para ver o histórico paginado. É possível combinar o filtro com produto, período e situação. A listagem inclui cancelamentos por padrão. Use `status=COMPLETED` para conferir as compras que entram no resumo. O filtro retorna uma página vazia para um identificador válido sem vendas visíveis.

`GET /customers/:id` inclui `purchaseSummary` para todo o histórico de vendas concluídas. O serviço entra uma única vez, pelo total da venda com os materiais cobrados e o desconto. Concluir o atendimento sozinho não altera o resumo. Compras canceladas saem de todos os cálculos, inclusive quando o produto não voltou ao estoque.

| Campo | Cálculo |
| --- | --- |
| `count` | Quantidade de vendas concluídas |
| `total` | Soma dos valores após descontos em texto decimal com duas casas. Pagamentos são tratados separadamente |
| `firstPurchaseAt` e `lastPurchaseAt` | Datas da primeira e da última compra, ou `null` se não houver compras |
| `averageDaysBetweenPurchases` | Dias entre a primeira e a última compra divididos por `count - 1`, com arredondamento para duas casas ao final. Em caso de empate, 2,675 dias passam a 2,68. Requer pelo menos duas compras |
| `daysSinceLastPurchase` | Períodos completos de 24 horas desde a última compra, ou `null` sem compras |

Se um cliente fez três compras e a última ocorreu dez dias após a primeira, o intervalo médio foi de cinco dias. Com menos de duas compras, a média é `null`. Sem compras concluídas, a quantidade é zero e o total é `"0.00"`. O tempo sem comprar não desativa o cadastro.

## Erros e limites

| HTTP | Situação |
| --- | --- |
| 400 | Dados inválidos, campos reservados, edição sem versão ou sem alteração solicitada |
| 401 | Sessão inválida ou conta inativa na empresa |
| 403 | Perfil sem acesso ao cadastro ou ao filtro por cliente |
| 404 | Cliente inexistente ou de outra empresa na consulta individual, edição ou criação de venda |
| 409 | Versão desatualizada, nova venda direta para cliente inativo ou reenvio de venda com outro vínculo |

Em caso de conflito de versão, recarregue o cadastro e confira as alterações antes de reenviar. Consulte o [histórico de atendimentos](07-servicos-e-agenda.md) em `GET /appointments?customerId=<uuid>`. Pagamentos e avisos automáticos de inatividade ficam para etapas futuras. Consulte também [isolamento de Clientes](../banco-de-dados/07-rls-clientes.md).
