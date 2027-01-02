# Fornecedores

Uma oficina recebe um alerta de estoque de filtros. A gerente usa o identificador do produto para localizar distribuidores ativos. Antes de ligar, consulta quais outros produtos do mesmo fornecedor também atingiram o mínimo. A consulta preserva saldos e preços. A entrada de mercadoria continua no fluxo de [movimentações](03-movimentacoes-de-estoque.md).

## Rotas

O cadastro é privado. Somente `OWNER` e `MANAGER` ativos na empresa do JWT podem usar estas rotas. A API confere também o papel atual no banco. As respostas de sucesso usam `Cache-Control: private, no-store`. Nenhuma operação aceita `companyId` do cliente.

| Método e rota | Resultado |
| --- | --- |
| `POST /suppliers` | 201 com cadastro e versão inicial 1. Aceita produtos no mesmo pedido. |
| `GET /suppliers` | 200 com contatos e versão, sem anotações. Aceita `productId` para achar quem fornece um produto. |
| `GET /suppliers/:id` | 200 com cadastro, anotações, datas e versão. |
| `PATCH /suppliers/:id` | 200 com o cadastro atualizado. A versão é obrigatória, inclusive para alterações só de vínculos. |
| `GET /suppliers/:id/products` | 200 com produtos paginados e `supplierVersion` no nível da resposta. |

## Cadastro e edição

```json
{
  "name": "Distribuidora Central",
  "contactName": "Ana",
  "email": "pedidos@example.test",
  "phone": "+55 85 90000-0000",
  "notes": "Recebe pedidos pela manhã.",
  "productIds": ["155d7473-3ed0-4ef8-aaca-d326c64f76a0"]
}
```

Somente `name` é obrigatório no cadastro. Aceita de 2 a 120 caracteres. A pessoa de contato admite de 1 a 120, o e-mail até 254 e as anotações até 1.000. O telefone admite 7 a 15 dígitos e até 30 caracteres com formatação. A API remove espaços das pontas e converte o e-mail para minúsculas. Homônimos e contatos compartilhados são permitidos. O identificador distingue os cadastros.

Na edição, omitir um campo o preserva. Use `null` para limpar e-mail, telefone, pessoa de contato ou anotações. Envie pelo menos uma mudança além da versão.

```json
{
  "version": 1,
  "phone": null,
  "addProductIds": ["01f580aa-cbdc-40fe-9d95-af88d908ed4f"],
  "removeProductIds": ["155d7473-3ed0-4ef8-aaca-d326c64f76a0"]
}
```

Cada lista aceita até 100 UUIDs v4 distintos. As listas de edição, quando presentes, precisam ter pelo menos um item. Um produto só pode aparecer uma vez no pedido, mesmo com diferença de maiúsculas. O limite vale por lista. Se a lista exceder 100 itens, a API retorna 400 e informa o excesso antes de verificar os UUIDs e as duplicatas dessa lista.

Para associar 101 produtos, cadastre o fornecedor com 100 e envie o último em `addProductIds` com a versão devolvida pelo cadastro. Os demais vínculos permanecem intactos. O cadastro e o conjunto de vínculos compartilham a versão, que avança uma vez por edição aceita. Um erro desfaz o pedido inteiro.

O fornecedor começa ativo. Para desativar, envie `isActive: false` com a versão. Desativar um produto ou fornecedor preserva os vínculos existentes. É possível removê-los mesmo com uma das partes inativa. Novos vínculos exigem produto ativo e fornecedor ativo ao fim da edição. É permitido reativar e incluir produtos no mesmo pedido. Não há exclusão de cadastro pela API.

## Reposição e consultas

1. Consulte [alertas de estoque](04-alertas-de-estoque.md) para obter o `productId`.
2. Consulte `GET /suppliers?productId=155d7473-3ed0-4ef8-aaca-d326c64f76a0&isActive=true`. Um produto inexistente ou de outra empresa retorna página vazia.
3. Para cada fornecedor escolhido, consulte `GET /suppliers/:id/products?lowStockOnly=true`. O resultado inclui produtos ativos com mínimo positivo e saldo menor ou igual ao mínimo, inclusive os esgotados. O filtro usa a mesma regra dos alertas. O fornecedor pode estar inativo em consultas de histórico. Este filtro é incompatível com `isActive=false`, que nessa rota se refere ao produto.

As listas aceitam `page` (inicial 1), `limit` (20, máximo 100), `search` (trecho literal do nome) e `isActive` (`true` ou `false`). Sem filtro de atividade, incluem ambos os estados. A ordenação usa nome e UUID. A resposta contém `data` e `meta` com `page`, `limit`, `total` e `totalPages`. Cada produto retorna `id`, `name`, `internalCode`, `isActive`, `stockQuantity` e `minimumStock`. A versão do fornecedor protege a edição de vínculos. Saldos e demais dados de produto podem mudar independentemente entre consultas.

## Tratamento de erros

| HTTP | Situação e ação |
| --- | --- |
| 400 | Formato ou combinação inválida. Corrigir os campos antes de reenviar. |
| 401 ou 403 | Sessão ausente ou inválida, conta inativa ou perfil sem acesso. |
| 404 | Cadastro ou produto solicitado fora do escopo, inexistente ou vínculo ausente ao remover. |
| 409 | Versão antiga, tentativa de vincular item já associado ou participante inativo. Recarregar cadastro e vínculos antes de decidir sobre nova edição. |

Pedidos de compra, preços negociados, pagamentos e reposição automática continuam fora deste cadastro. Consulte [isolamento no PostgreSQL](../banco-de-dados/09-rls-fornecedores.md).
