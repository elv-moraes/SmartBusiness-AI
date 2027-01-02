# Vendas de produtos e cobrança de atendimentos

Uma loja pode vender produtos do catálogo. Uma oficina pode cobrar um [atendimento concluído](07-servicos-e-agenda.md) com ou sem peças. Cada operação gera uma venda. O pagamento, a emissão fiscal e o caixa ficam para etapas futuras. Uma venda concluída não comprova recebimento.

## Acesso

Todas as rotas exigem JWT. O servidor extrai a empresa e o autor da identidade autenticada. A cada operação, inclusive nos reenvios, o serviço confirma que a conta continua ativa na empresa. Tanto o perfil do token quanto o perfil atual precisam permitir a ação. Por exemplo, um gerente rebaixado a funcionário ainda pode consultar vendas, mas perde a permissão de registrar e cancelar. O acesso a novas permissões exige um token atualizado.

| Método e rota | OWNER e MANAGER | EMPLOYEE |
| --- | --- | --- |
| `POST /sales` | Vender produtos | Proibido |
| `POST /sales/appointments/:appointmentId` | Cobrar atendimento concluído | Proibido |
| `GET /sales` | Consultar | Consultar |
| `GET /sales/:id` | Consultar | Consultar |
| `POST /sales/:id/cancel` | Cancelar | Proibido |

`OWNER` e `MANAGER` podem identificar o comprador na venda. Só esses perfis recebem `customerId` e `appointmentId` quando há vínculo e podem filtrar por cliente ou atendimento. O funcionário vê os valores e a descrição do serviço no comprovante. Horários e dados do profissional ficam na Agenda. A API aplica a regra ao perfil do token e ao perfil atual da conta. As respostas de Vendas não incluem os contatos ou as anotações do cadastro.

Não há rotas de edição ou exclusão. Todos os comandos POST exigem o cabeçalho `Idempotency-Key` com 1 a 128 caracteres ASCII visíveis, sem espaços. Use uma chave nova para cada operação e repita a mesma chave ao reenviar a requisição.

## Registrar venda direta de produtos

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

## Cobrar um atendimento concluído

1. Abra `GET /appointments/:id`. Confirme que a situação é `COMPLETED` e confira a lista `materials`.
2. Envie `POST /sales/appointments/:appointmentId` com o UUID v4 do atendimento no caminho e uma `Idempotency-Key`. Envie `Content-Type: application/json` e um objeto no corpo. Use `{}` para cobrar somente o preço combinado do serviço. A API recusa pedidos sem corpo ou em outro formato. Se houver peças cobradas à parte, selecione os respectivos `productId` conforme o exemplo.
3. Guarde o `id` da venda. Para localizar a cobrança a partir do atendimento, consulte `GET /sales?appointmentId=<uuid>`. A consulta inclui vendas canceladas por padrão.

```json
{
  "materialProductIds": ["ece94f88-0039-4310-aa49-21738c3266f2"],
  "discount": "5.00"
}
```

Uma revisão de R$ 150,00 com duas unidades da peça selecionada a R$ 25,00 tem subtotal de R$ 200,00. Com o desconto de R$ 5,00, o cliente fica com uma única compra de R$ 195,00. As duas peças já saíram na conclusão do atendimento.

| Campo | Regra |
| --- | --- |
| `materialProductIds` | Opcional. Até 100 UUIDs v4 distintos de produtos consumidos nesse atendimento. Cada seleção cobra a quantidade inteira registrada. Omitir ou enviar `[]` deixa os materiais incluídos no preço do serviço. |
| `discount` | Opcional. Segue a regra da venda direta e se aplica uma vez à soma do serviço e dos materiais selecionados. |

O cliente, o nome do serviço, a duração e o preço vêm da reserva, mesmo se o catálogo mudar ou se o serviço ou o cliente forem desativados depois do atendimento. Para cobrar uma peça à parte, o produto deve estar ativo. O nome e o preço de venda do produto ficam registrados no momento da cobrança. O saldo pode estar zerado. A API rejeita quantidades, preços, totais e identificadores de cliente ou empresa enviados no corpo.

O retorno 201 inclui `service` com `name`, `durationMinutes` e `price`. A lista `items` contém apenas os materiais cobrados à parte e pode estar vazia. Cada `movementId` aponta para a baixa original `SERVICE_USAGE`. Use esta rota para as peças do atendimento. Enviá-las em uma venda direta independente provocaria outra saída do estoque.

## Cancelar

O cancelamento é integral. Informe o motivo com 2 a 500 pontos de código Unicode após remover espaços nas extremidades. A API rejeita o caractere nulo e sequências Unicode inválidas antes de repor qualquer item. Confirme quais produtos efetivamente voltaram, mesmo quando a lista estiver vazia. Por exemplo, se apenas uma unidade do primeiro item voltou à loja, envie ao endpoint de cancelamento o seguinte corpo.

```json
{
  "reason": "Pedido cancelado com uma unidade devolvida",
  "returnedItems": [
    { "productId": "ece94f88-0039-4310-aa49-21738c3266f2", "quantity": 1 }
  ]
}
```

Cada produto pode aparecer uma vez e até a quantidade vendida. Uma lista vazia confirma cancelamento sem reposição. Produtos desativados depois da venda podem voltar ao estoque. A API registra `SALE_RETURN` por item devolvido e responde com 201, situação `CANCELLED` e `cancellation` com motivo, data e autor. Os totais históricos permanecem intactos. Não repita a mesma devolução pela rota de ajuste manual. Devoluções posteriores e cancelamentos financeiros parciais ficam fora deste fluxo.

O cancelamento da cobrança mantém o atendimento concluído. Em `returnedItems`, informe apenas as unidades que voltaram fisicamente entre as peças cobradas à parte. Se a venda inclui só o serviço, use `[]`. A operação preserva as baixas originais e retira a venda dos [indicadores do cliente](06-clientes.md). Nesta etapa, o atendimento continua ligado à venda cancelada e não permite outra cobrança.

## Reenvios e histórico

- A venda direta e a cobrança de atendimento compartilham as chaves de criação da empresa. Os cancelamentos têm chaves próprias. Reenviar o mesmo comando devolve o detalhe atual com os autores originais. Uma venda já cancelada continua cancelada.
- Cada atendimento admite uma única venda. Uma chave nova para um atendimento já faturado ou a reutilização da chave em outra rota de criação gera 409.
- Ordem dos produtos, caixa das letras dos UUIDs e zeros decimais equivalentes não alteram o comando. Mudanças de cliente, atendimento, desconto, seleção de materiais, quantidade ou motivo resultam em 409 ao reutilizar a chave.
- `GET /sales` aceita `page` e `limit` com padrões 1 e 20, limite máximo 100. Filtre por `status` (`COMPLETED` ou `CANCELLED`), `productId`, `startDate` e `endDate`. A gestão também pode filtrar por `customerId` e `appointmentId`. As datas se referem à criação da venda e incluem os extremos. Use ISO 8601 com horário e fuso explícito.
- O filtro por produto considera apenas itens cobrados. A lista retorna resumos em `data` por data de criação e UUID decrescentes. `meta` contém `page`, `limit`, `total` e `totalPages`. Consulte o detalhe para obter os itens e o motivo do cancelamento.
- A [consulta de estoque baixo](04-alertas-de-estoque.md) reflete o novo saldo após a confirmação da transação.

## Erros

| HTTP | Situação |
| --- | --- |
| 400 | Chave ausente ou inválida, dados inválidos, desconto excessivo, peça fora do atendimento ou devolução incompatível |
| 401 | Autenticação ausente ou inválida, conta inativa ou sem vínculo com a empresa do token |
| 403 | Perfil do token ou da conta sem permissão para a ação |
| 404 | Produto, cliente, atendimento ou venda inexistente ou de outra empresa |
| 409 | Atendimento não concluído ou já faturado, produto inativo, cliente inativo na venda direta, saldo insuficiente, limite de estoque excedido, chave conflitante ou venda já cancelada |

Se um produto falhar, o banco desfaz os lançamentos de todos os itens. Uma tentativa que falhou deixa a chave disponível para nova tentativa. Consulte as [regras de integridade e isolamento](../banco-de-dados/06-rls-vendas.md).
