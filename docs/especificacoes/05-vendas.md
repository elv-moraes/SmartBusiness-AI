# Venda direta de produtos

Uma loja registra a venda de produtos do próprio catálogo e consulta a operação pelo identificador. O registro guarda o preço praticado no momento da venda. O [consumo em atendimentos](07-servicos-e-agenda.md) já tem baixa própria. A cobrança de serviços, os pagamentos, a emissão fiscal e o caixa ficam para etapas futuras. Uma venda concluída não comprova recebimento.

## Acesso

Todas as rotas exigem JWT. O servidor extrai a empresa e o autor da identidade autenticada. A cada operação, inclusive nos reenvios, o serviço confirma que a conta continua ativa na empresa. Tanto o perfil do token quanto o perfil atual precisam permitir a ação. Por exemplo, um gerente rebaixado a funcionário ainda pode consultar vendas, mas perde a permissão de registrar e cancelar. O acesso a novas permissões exige um token atualizado.

| Método e rota | OWNER e MANAGER | EMPLOYEE |
| --- | --- | --- |
| `POST /sales` | Registrar | Proibido |
| `GET /sales` | Consultar | Consultar |
| `GET /sales/:id` | Consultar | Consultar |
| `POST /sales/:id/cancel` | Cancelar | Proibido |

`OWNER` e `MANAGER` podem identificar o comprador na venda. Só esses perfis recebem `customerId` quando há vínculo e podem filtrar o histórico por cliente. A API aplica a regra ao perfil do token e ao perfil atual da conta. As respostas de Vendas não incluem os contatos ou as anotações do cadastro.

Não há rotas de edição ou exclusão. Os dois comandos POST exigem o cabeçalho `Idempotency-Key` com 1 a 128 caracteres ASCII visíveis, sem espaços. Use uma chave nova para cada operação e repita a mesma chave ao reenviar a requisição.

## Registrar

O corpo aceita de 1 a 100 produtos diferentes, identificados por UUID v4. A quantidade é um inteiro de 1 a 2147483647. A API rejeita produtos duplicados, preços, totais, campos de estoque e de autoria enviados pelo cliente.

```json
{
  "items": [
    { "productId": "ece94f88-0039-4310-aa49-21738c3266f2", "quantity": 2 },
    { "productId": "342b9f67-4645-4380-84f1-a7a71b626f90", "quantity": 3 }
  ],
  "discount": "1.50"
}
```

Para identificar o comprador, acrescente `customerId` ao corpo do exemplo com o UUID v4 de um [cliente](06-clientes.md) ativo da mesma empresa. Para uma venda de balcão, omita o campo. O vínculo permanece o mesmo após a venda. A desativação posterior do cliente permite reenvio e cancelamento da compra já registrada.

O desconto é um valor fixo sobre a venda inteira. É opcional, vale zero por padrão e vai até o subtotal. Use texto decimal com ponto e até duas casas. Se os preços forem R$ 5,00 e R$ 2,25, o subtotal será R$ 16,75 e o total será R$ 15,25.

O POST responde com 201 e o mesmo detalhe do GET individual. A resposta contém `id`, `createdAt`, `createdByUserId`, `status`, `subtotal`, `discount`, `total`, `items` e `cancellation`. Valores monetários saem como texto com duas casas decimais. Cada item apresenta `productId`, `productName`, `quantity`, `unitPrice`, `lineTotal`, `movementId`, `returnedQuantity` e `returnMovementId`. A saída de cada produto gera uma movimentação `SALE`.

## Cancelar

O cancelamento é integral. Informe o motivo com 2 a 500 caracteres após remover espaços nas extremidades. Confirme quais produtos efetivamente voltaram, mesmo quando a lista estiver vazia. Por exemplo, se apenas uma unidade do primeiro item voltou à loja, envie ao endpoint de cancelamento o seguinte corpo.

```json
{
  "reason": "Pedido cancelado com uma unidade devolvida",
  "returnedItems": [
    { "productId": "ece94f88-0039-4310-aa49-21738c3266f2", "quantity": 1 }
  ]
}
```

Cada produto pode aparecer uma vez e até a quantidade vendida. Uma lista vazia confirma cancelamento sem reposição. Produtos desativados depois da venda podem voltar ao estoque. A API registra `SALE_RETURN` por item devolvido e responde com 201, situação `CANCELLED` e `cancellation` com motivo, data e autor. Os totais históricos permanecem intactos. Não repita a mesma devolução pela rota de ajuste manual. Devoluções posteriores e cancelamentos financeiros parciais ficam fora deste fluxo.

## Reenvios e histórico

- Cada empresa tem um conjunto de chaves para registro e outro para cancelamento. Reenviar o mesmo comando devolve o detalhe atual com os autores originais. Uma venda já cancelada continua cancelada.
- Ordem dos produtos, caixa das letras dos UUIDs e zeros decimais equivalentes não alteram o comando. Mudanças de cliente, desconto, itens, quantidade ou motivo resultam em 409 ao reutilizar a chave.
- `GET /sales` aceita `page` e `limit` com padrões 1 e 20, limite máximo 100. Filtre por `status` (`COMPLETED` ou `CANCELLED`), `productId`, `customerId` (somente gestão), `startDate` e `endDate`. As datas se referem à criação da venda e incluem os extremos. Use ISO 8601 com horário e fuso explícito.
- A lista retorna resumos em `data` por data de criação e UUID decrescentes. `meta` contém `page`, `limit`, `total` e `totalPages`. Consulte o detalhe para obter os itens e o motivo do cancelamento.
- A [consulta de estoque baixo](04-alertas-de-estoque.md) reflete o novo saldo após a confirmação da transação.

## Erros

| HTTP | Situação |
| --- | --- |
| 400 | Chave ausente ou inválida, dados inválidos, desconto excessivo ou devolução incompatível |
| 401 | Autenticação ausente ou inválida, conta inativa ou sem vínculo com a empresa do token |
| 403 | Perfil do token ou da conta sem permissão para a ação |
| 404 | Produto, cliente ou venda inexistente ou de outra empresa |
| 409 | Produto ou cliente inativo, saldo insuficiente, limite de estoque excedido, chave conflitante ou novo cancelamento de venda cancelada |

Se um produto falhar, o banco desfaz os lançamentos de todos os itens. Uma tentativa que falhou deixa a chave disponível para nova tentativa. Consulte as [regras de integridade e isolamento](../banco-de-dados/06-rls-vendas.md).
