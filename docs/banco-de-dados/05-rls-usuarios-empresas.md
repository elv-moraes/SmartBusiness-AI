# Isolamento de usuários, empresas e login

A [Issue #5](https://github.com/elv-moraes/SmartBusiness-AI/issues/5) completou o isolamento das cinco tabelas de negócio existentes à época. [Vendas](06-rls-vendas.md) acrescentou outras três. A [migração 20261223000000](../../backend/prisma/migrations/20261223000000_tenant_rls_auth/migration.sql) configura o login, as políticas e as permissões em uma transação. Nenhuma coluna ou linha de negócio precisa ser alterada.

## Como a API identifica a empresa

1. Em `POST /auth/login`, a API normaliza o e-mail e usa um parâmetro em uma consulta a `public.auth_lookup_user_by_email(text)`. Nesse momento a empresa ainda é desconhecida.
2. A função consulta `public.users` por igualdade exata no e-mail único. Retorna no máximo uma conta ativa com `id`, `company_id`, `name`, `email`, `password_hash` e `role`.
3. O NestJS verifica a senha com Argon2. Se a conta estiver ausente ou inativa, executa um hash descartável para reduzir diferenças de tempo entre as falhas. Nos três casos de falha de credenciais, a API responde com HTTP 401 e a mensagem `E-mail ou senha inválidos.` O hash fica fora da resposta e do JWT.
4. Nas rotas autenticadas, os serviços usam a empresa do JWT, os filtros explícitos e o mesmo `tx` de `withCompanyContext`. O valor de `app.company_id` vale apenas durante a transação. Sem contexto ou com contexto vazio, as leituras comuns retornam zero linhas.

A função de login é a única exceção antes da autenticação. Ela executa como o proprietário `smartbusiness_migrate` com `SECURITY DEFINER`, SQL estático, `STABLE`, `STRICT` e `search_path = pg_catalog, pg_temp`. A consulta usa o nome completo da tabela. A migração revoga a execução de `PUBLIC` e a concede apenas a `smartbusiness_app` além do proprietário. Nenhuma credencial nova foi criada para a aplicação.

## Permissões do runtime

| Tabela | Políticas para `smartbusiness_app` | Acesso efetivo |
| --- | --- | --- |
| `companies` | SELECT, UPDATE | Consulta da própria empresa e alteração de nome, documento, e-mail, telefone e data de atualização |
| `users` | SELECT, INSERT, UPDATE, DELETE | Leitura dos campos públicos, inserção e atualização dos campos editáveis, incluindo escrita do hash e desativação |
| `categories` | SELECT, INSERT, UPDATE, DELETE | CRUD por empresa |
| `products` | SELECT, INSERT, UPDATE, DELETE | A API usa desativação. As permissões SQL anteriores foram mantidas |
| `stock_movements` | SELECT, INSERT | Consulta e registro de movimentações |

A política `users_delete` restringe linhas caso o privilégio de exclusão seja concedido futuramente. Hoje o runtime não possui `DELETE` em `users`. A rota `DELETE /users/:id` faz `UPDATE` de `is_active` para falso. A API não pode ler diretamente `users.password_hash`, transferir um usuário entre empresas ou editar a chave de uma empresa. Ao consultar usuários, o Prisma precisa selecionar os campos públicos explicitamente.

As políticas comparam `NULLIF(current_setting('app.company_id', true), '')::uuid` a `companies.id` ou a `users.company_id`. Em atualizações, `USING` controla as linhas existentes e `WITH CHECK` valida o novo estado. Os privilégios por coluna também impedem mudanças de empresa.

A busca de referências no código confirmou que somente `findOne` e `update` de `CompaniesService` tinham consumidores na aplicação. Os antigos métodos de criação, listagem global e remoção e o DTO de criação foram retirados. A consulta de `/companies/me` exige autenticação. Sua edição e todas as rotas de `/users` exigem OWNER. Alterações e desativações de usuários filtram por ID e empresa na própria escrita. A API responde 404 se o registro não estiver visível e 409 para e-mail duplicado.

## Validação e tratamento de erros

- Em `POST /users`, omitir o papel utiliza o padrão `EMPLOYEE`. Enviar `role: null` resulta em 400.
- Em `PATCH /users/:id`, campos omitidos permanecem inalterados. A API rejeita valores nulos com 400 antes de consultar o usuário ou calcular o hash da senha. Com dados válidos, um ID inexistente ou de outra empresa continua retornando 404.
- Ao gravar credenciais, o serviço trata erros inesperados sem repassar a mensagem ou os argumentos do Prisma ao log. O diagnóstico pode incluir um código de erro no formato `P0000`.
- Em `PATCH /companies/me`, o nome não aceita `null`. Documento, e-mail e telefone podem ser limpos com `null`. Um documento já cadastrado gera 409 e preserva os demais campos de ambas as empresas.

## Limites da proteção

- A aplicação é responsável por validar o JWT e definir o contexto correto. RLS reduz os efeitos de um filtro esquecido. Quem tiver acesso SQL arbitrário com a credencial de runtime pode definir o contexto e invocar a função de login por e-mail. Essa credencial e o retorno da função são sensíveis.
- `smartbusiness_app` não é proprietário, superusuário ou membro do papel de migrations e não possui `BYPASSRLS`. `FORCE ROW LEVEL SECURITY` permanece desabilitado. Somente o fluxo de migração e o preparo ou a limpeza dos testes usam a conexão do proprietário.
- A desativação bloqueia novos logins e o uso de tokens existentes nas operações autenticadas. A [revalidação](../03-decisoes-de-arquitetura.md#107-revalidação-de-permissões) verifica a conta e o perfil em cada transação.
- O JWT expira em 15 minutos. Não há revogação permanente por sessão. Se a conta for reativada ou recuperar permissões antes do vencimento, um token anterior ainda válido poderá voltar a autorizar as ações permitidas por ambos os perfis.
- O e-mail permanece único em todo o banco. O conflito no cadastro administrativo pode indicar que um endereço já está registrado, sem identificar sua empresa.
- Cada nova tabela de negócio precisa de políticas, concessões e testes próprios.

## Validação e atualização local

Use um banco de desenvolvimento isolado com as oito migrations anteriores e os dois papéis já separados. `smartbusiness_migrate` deve ser proprietário de `users` e `companies`. Confirme que o runtime tem acesso às tabelas das etapas anteriores e que não possui acesso a `_prisma_migrations`. Os testes usam `DATABASE_URL` e `MIGRATION_DATABASE_URL` para o mesmo banco local e precisam de `JWT_SECRET`.

Coordene a troca do backend com a migração. A versão anterior faz login por leitura direta e a versão nova depende da função. Interrompa a API local antiga antes de aplicar a migração e inicie a versão compatível depois das verificações. Em caso de falha, examine o status das migrations antes de retomar, sem desabilitar RLS ou trocar as credenciais do runtime pelas do proprietário.

Para reproduzir a validação em um banco de teste preparado, execute estes comandos no PowerShell a partir de `backend`.

```powershell
npm.cmd ci
npx.cmd prisma format
npx.cmd prisma validate
npx.cmd prisma migrate deploy
npx.cmd prisma migrate status
npx.cmd prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --exit-code
npm.cmd run lint
npx.cmd tsc --noEmit --incremental false
npm.cmd test -- --runInBand
npm.cmd run test:e2e -- --runInBand
npm.cmd run test:e2e -- --runInBand --randomize --showSeed --seed=20261223
npm.cmd run build
```

Os testes de [PostgreSQL](../../backend/test/tenant-rls.e2e-spec.ts) conferem papéis, privilégios, políticas, assinatura da função, isolamento, concorrência e reutilização de conexões. Os testes de [HTTP](../../backend/test/tenant-api.e2e-spec.ts) usam a API com validação, Argon2, JWT e guards reais. O [helper de testes](../../backend/test/support/tenant-fixtures.ts) cria duas empresas com UUIDs novos. A limpeza transacional usa somente os dois IDs gerados e remove os registros dependentes antes das empresas. A interrupção abrupta pode impedir a limpeza.

Em PostgreSQL 18.4 isolado passaram 189 testes unitários e 91 de integração/HTTP. Os testes de integração também passaram em ordem aleatória e em paralelo. Foram conferidos os nove checksums e o diff estrutural vazio. Em um ensaio adicional de atualização, duas empresas, duas contas e duas categorias preexistentes permaneceram inalteradas. As duas contas puderam entrar e consultar apenas os usuários da própria empresa.

## Referências

- [Funções com privilégios do proprietário no PostgreSQL 18](https://www.postgresql.org/docs/18/sql-createfunction.html#SQL-CREATEFUNCTION-SECURITY)
- [Segurança por linha no PostgreSQL 18](https://www.postgresql.org/docs/18/ddl-rowsecurity.html)
- [Condições de leitura e escrita nas políticas](https://www.postgresql.org/docs/18/sql-createpolicy.html)
