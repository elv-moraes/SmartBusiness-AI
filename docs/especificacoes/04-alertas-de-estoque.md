# Consulta de estoque baixo

Uma loja definiu o estoque mínimo de café em cinco pacotes. Quando restam cinco, o café já aparece na lista de reposição. Com a saída dos últimos pacotes, a situação muda para esgotado. Se uma entrada elevar o saldo a seis, o café sai da lista na próxima consulta.

## Regra por produto

| Produto ativo | Saldo | Mínimo | Resultado |
| --- | ---: | ---: | --- |
| Sim | 6 | 5 | Fora da lista |
| Sim | 1 a 5 | 5 | `LOW_STOCK` |
| Sim | 0 | 5 | `OUT_OF_STOCK` |
| Sim | 0 | 0 | Aviso desativado |
| Não | 0 | 5 | Fora da lista |

Proprietários e gerentes definem `minimumStock` no [cadastro ou edição do produto](02-produtos.md). O padrão zero deixa os avisos desativados até a empresa definir um mínimo positivo. Para desativar o aviso, basta editar o mínimo para zero, com a versão atual do produto.

## API

`GET /stock-alerts` permite consulta para `OWNER`, `MANAGER` e `EMPLOYEE` autenticados. A empresa vem do JWT. A API aplica o filtro explícito de empresa e as políticas de [RLS dos produtos](../banco-de-dados/03-rls-products.md).

O controle de autenticação é compartilhado pelas rotas protegidas. A API aceita uma única credencial `Bearer` no cabeçalho `Authorization`. Antes da consulta, verifica a assinatura e a validade do token, exige os UUIDs do usuário (`sub`) e da empresa (`companyId`), um perfil reconhecido (`role`) e a expiração (`exp`). Um token incompleto ou inválido recebe `401` antes de abrir a transação.

| Parâmetro opcional | Valores aceitos | Padrão |
| --- | --- | --- |
| `status` | `LOW_STOCK` ou `OUT_OF_STOCK` | Ambos |
| `categoryId` | UUID v4 | Todas as categorias da empresa |
| `page` | Inteiro de 1 a 21474836 | 1 |
| `limit` | Inteiro de 1 a 100 | 20 |

Exemplo de resposta para `GET /stock-alerts?status=LOW_STOCK&limit=10` quando há um único item nessa situação.

```json
{
  "data": [
    {
      "productId": "a742cfe1-85f5-4cbf-99e4-736e7c4c632b",
      "name": "Café",
      "internalCode": "CAFE-01",
      "categoryId": "550e8400-e29b-41d4-a716-446655440000",
      "stockQuantity": 3,
      "minimumStock": 5,
      "shortfall": 2,
      "status": "LOW_STOCK"
    }
  ],
  "meta": { "page": 1, "limit": 10, "total": 1, "totalPages": 1 }
}
```

`shortfall` indica quantas unidades faltam para atingir o mínimo (`minimumStock - stockQuantity`). No exemplo, faltam dois pacotes. Quando o saldo é igual ao mínimo, o alerta permanece e a diferença é zero. Uma sugestão de compra exigiria outros dados, como o prazo de entrega do fornecedor.

A lista começa pelos saldos mais baixos. Nome e ID, em ordem crescente, resolvem empates. O código interno pode ser `null`. O total considera todos os itens que passaram pelos filtros, inclusive quando a página solicitada está vazia.

- Se nenhum produto corresponde aos filtros, a resposta é `200`, com `data` vazio e totais zerados. O mesmo vale para uma categoria inexistente ou de outra empresa.
- Uma página além da última também retorna `200` com `data` vazio, mas conserva os totais dos filtros.
- Parâmetros inválidos ou desconhecidos, inclusive `companyId`, retornam `400`.

## Quando a lista muda

O PostgreSQL compara o saldo com o mínimo de cada produto antes da paginação. A consulta e a contagem usam a mesma transação com isolamento `RepeatableRead`, para que uma movimentação simultânea preserve a coerência da resposta. Requisições distintas, inclusive para a próxima página, podem refletir mudanças recentes.

Cada leitura calcula a situação atual sem alterar saldos, versões ou o [histórico de movimentações](03-movimentacoes-de-estoque.md). A consulta funciona sem serviços externos ou IA generativa. O envio automático de notificações e a visualização no painel continuam planejados.
