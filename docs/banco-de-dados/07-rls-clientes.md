# Clientes e isolamento por empresa

A [migração de Clientes](../../backend/prisma/migrations/20261230190000_add_customers/migration.sql) cria `public.customers`, acrescenta `sales.customer_id` opcional e instala as permissões e políticas de RLS na mesma transação. As vendas existentes continuam com `customer_id` nulo.

## Permissões

O proprietário `smartbusiness_migrate` mantém o controle da estrutura. O papel da API, `smartbusiness_app`, não é proprietário e não possui `BYPASSRLS`. Como nas demais tabelas, `FORCE ROW LEVEL SECURITY` fica desabilitado e o proprietário continua privilegiado.

A migração remove os privilégios padrão do runtime e de `PUBLIC` em `customers`. A API pode consultar e inserir cadastros. As únicas colunas que pode atualizar são `name`, `email`, `phone`, `notes`, `is_active`, `version` e `updated_at`. A API não recebe `DELETE`, `TRUNCATE`, `REFERENCES` nem `TRIGGER`.

As três políticas exclusivas de `smartbusiness_app` usam `company_id = NULLIF(current_setting('app.company_id', true), '')::uuid`.

| Política | Controle |
| --- | --- |
| `customers_select` | `USING` restringe a leitura à empresa da transação |
| `customers_insert` | `WITH CHECK` valida a empresa da nova linha |
| `customers_update` | `USING` restringe a linha de origem e `WITH CHECK` valida o resultado |

Com contexto ausente ou vazio, consultas e edições não alcançam linhas e o banco rejeita inserções. O serviço mantém os filtros por empresa. O contexto vem de `withActor` na mesma transação. A API verifica os perfis de usuário e limita o acesso aos campos pessoais. O banco aplica o isolamento entre empresas com base no contexto recebido do backend.

## Vínculo e concorrência

A chave estrangeira `sales(company_id, customer_id)` referencia `customers(company_id, id)` com `RESTRICT` para edição e exclusão da chave. Mesmo uma inserção direta com o identificador de um cliente de outra empresa falha. O índice por empresa, cliente, data e UUID atende ao histórico. A lista de clientes usa o índice por empresa, nome e UUID.

- A edição usa o identificador, a empresa e a versão em uma atualização condicional que incrementa a versão e devolve o cadastro. Se ela não alcançar uma linha, o serviço consulta a mesma empresa para distinguir um cadastro inexistente (404) de uma versão desatualizada (409).
- Na venda direta, o serviço confere o autor, serializa a chave de idempotência e trata reenvios antes de verificar a atividade do cliente. Uma venda nova com vínculo usa `FOR SHARE` no cliente antes de bloquear produtos. Uma desativação concorrente espera o fim da venda ou, se ocorrer primeiro, impede a nova compra.
- Ao [cobrar um atendimento concluído](06-rls-vendas.md), a venda usa o cliente da reserva. A desativação posterior do cliente preserva o vínculo. O banco recusa a substituição ou omissão do cliente nessa cobrança.
- O vínculo faz parte do comando idempotente de venda. Adicionar, retirar ou trocar o cliente no reenvio gera conflito. A venda guarda somente a referência ao cadastro. Os contatos e as anotações ficam em `customers`.
- A consulta do cadastro usa `REPEATABLE READ` para obter o perfil e os agregados de compras no mesmo estado do banco. O serviço de Vendas aplica ao campo `customerId` as permissões comuns ao JWT e à conta atual.

## Como validar

Em um banco local de testes com [papéis separados](05-rls-usuarios-empresas.md) e todas as migrações aplicadas, execute em `backend` os comandos abaixo.

```sh
npm test -- --runInBand customers with-actor sale.dto
npm run test:e2e -- --runInBand customers.e2e-spec.ts tenant-rls.e2e-spec.ts sales.e2e-spec.ts
```

Os [testes de Clientes](../../backend/test/customers.e2e-spec.ts) exercitam contexto ausente, troca de empresa na mesma conexão, privilégios por coluna, vínculo cruzado, concorrência, reenvio, cancelamento, troca de perfil e desativação. As verificações usam o papel da API. A conexão de migrations só prepara e remove os dados das empresas temporárias.
