# Fornecedores e produtos no PostgreSQL

A [migration de Fornecedores](../../backend/prisma/migrations/20270101120000_add_suppliers/migration.sql) cria `suppliers` e `supplier_products` em uma transação. O catálogo existente permanece inalterado. Os vínculos são opcionais. Cada produto pode ter vários fornecedores e cada fornecedor pode atender vários produtos.

## Isolamento

A chave primária de `supplier_products` usa `(company_id, supplier_id, product_id)`. As referências compostas a fornecedor e produto incluem a mesma empresa. Um índice com produto antes do fornecedor atende a consulta inversa. O cadastro usa índice por empresa, nome e UUID.

A migration revoga as permissões padrão das duas novas tabelas antes de conceder acesso ao runtime. O proprietário é `smartbusiness_migrate`. Cada tabela tem três políticas exclusivas de `smartbusiness_app`.

| Tabela | Operações do runtime |
| --- | --- |
| `suppliers` | SELECT e INSERT. UPDATE apenas de nome, contatos, notas, atividade, versão e data de edição. |
| `supplier_products` | SELECT, INSERT e DELETE. Trocas removem e adicionam vínculos. |

As políticas comparam a empresa a `NULLIF(current_setting('app.company_id', true), '')::uuid`. Sem contexto, a leitura é vazia e inserções são recusadas. UPDATE do fornecedor valida a linha anterior e a nova. O proprietário permanece separado do runtime e RLS não é forçado sobre o proprietário. O perfil de gestão é exigido na [API](../especificacoes/08-fornecedores.md). O contexto é definido pelo backend autenticado. Os filtros por empresa são explícitos em cada operação.

## Edições simultâneas

O serviço usa `withActor` e um único cliente transacional. Nas escritas, a consulta da conta usa `FOR SHARE` em `READ COMMITTED`. Se outra transação já estiver alterando essa conta, a escrita aguarda o resultado antes de autorizar a edição. Após a confirmação de uma desativação, a API responde 401. Se o gerente passar a `EMPLOYEE`, responde 403. Nos dois casos, o cadastro, os vínculos e a versão permanecem intactos.

A atualização por empresa, identificador e versão reserva a linha do fornecedor antes de editar seus vínculos. Só uma escrita concorrente com a mesma versão pode vencer. As inclusões consultam produtos em ordem de UUID com `FOR SHARE`, verificando a atividade após aguardar uma desativação concorrente. O serviço compara as quantidades inseridas e removidas aos lotes solicitados e reverte a transação inteira em caso de divergência.

A leitura das páginas e das contagens ocorre em uma única transação `REPEATABLE READ` por requisição. A lista de produtos inclui a versão do fornecedor nesse mesmo instante. Não há atualização de quantidade, preço ou versão do produto.

## Verificação local

Usar PostgreSQL de testes isolado, com as duas conexões do projeto, no mesmo banco, e todas as migrations aplicadas. Executar em `backend` o comando `npm run test:e2e -- --runInBand suppliers tenant-rls.e2e-spec.ts`.

- [Testes SQL](../../backend/test/suppliers-rls.e2e-spec.ts) conferem políticas, permissões, chaves compostas, restrições e operações com e sem contexto.
- [Testes HTTP](../../backend/test/suppliers.e2e-spec.ts) cobrem revogação de permissões, filtros, reversão, concorrência e preservação do saldo e do histórico.
- A [verificação geral](../../backend/test/tenant-rls.e2e-spec.ts) confere as treze tabelas de negócio. O [helper de testes](../../backend/test/support/tenant-fixtures.ts) remove os vínculos das empresas temporárias antes dos produtos e fornecedores.
