# Decisões de Arquitetura

Este documento registra as principais decisões arquiteturais do Business AI. Todas as decisões aqui descritas servirão como base para o desenvolvimento do sistema.

---

# 1. Plataforma

O Business AI será uma aplicação 100% web.

O sistema será acessado através do navegador, sem necessidade de instalação.

Objetivos:

- Acesso em qualquer dispositivo.
- Atualizações centralizadas.
- Facilidade de manutenção.
- Escalabilidade.

---

# 2. Público-alvo

Desde a primeira versão, os fluxos devem atender pequenos comércios e prestadores de serviços. Uma oficina pode combinar mão de obra e peças. Um profissional que presta serviços sem materiais pode usar a agenda e o financeiro sem cadastrar produtos.

---

# 3. Gestão e análise dos dados

O Business AI deve funcionar de forma independente de provedores de IA generativa. O backend calcula indicadores, aplica regras de alerta e, quando houver histórico suficiente, pode produzir previsões estatísticas.

O usuário deve poder conferir os registros de origem, o período e o critério de cada recomendação. Por exemplo, comparar saldo e mínimo de estoque exige apenas dados do próprio produto.

---

# 4. Arquitetura

A interface web acessa a API NestJS. Os serviços de domínio validam as operações, e o PostgreSQL mantém dados e restrições de integridade. O backend também reúne as consultas e os cálculos necessários aos relatórios e alertas.

O [diagrama de arquitetura](diagramas/01-arquitetura-geral.md) mostra onde uma extensão opcional poderá explicar os resultados já calculados.

---

# 5. Multiempresa

Desde a primeira versão, o sistema será preparado para múltiplas empresas.

Cada empresa terá seus próprios dados totalmente isolados.

Nenhuma empresa poderá visualizar informações pertencentes a outra.

---

# 6. Ecossistema de Integrações

O sistema será preparado para futuras integrações com serviços externos.

Exemplos:

- WhatsApp
- Bancos
- PIX
- Emissão de Nota Fiscal
- Marketplaces
- Sistemas Contábeis

---

# 7. Escalabilidade

Toda a arquitetura deverá permitir crescimento sem necessidade de reconstrução do sistema.

As decisões técnicas deverão priorizar organização, manutenção e expansão futura.

---

# 8. Filosofia do Produto

Cada funcionalidade deve ajudar o empreendedor a resolver uma tarefa ou decidir o próximo passo. A recomendação deve mostrar o motivo, e a execução continua sujeita à autorização do usuário.

---

# 9. Segurança em camadas

A segurança do sistema será tratada em camadas complementares.

Decisões:

- Proteger endpoints autenticados com autenticação e autorização.
- Manter senhas protegidas com Argon2.
- Aplicar rate limiting, especialmente nos fluxos de autenticação.
- Configurar security headers.
- Configurar CORS explicitamente.
- Proteger secrets e variáveis de ambiente.
- Tratar HTTPS/TLS e criptografia de infraestrutura como requisitos de produção.
- Usar criptografia em nível de aplicação somente para dados realmente sensíveis quando necessário.

---

# 10. Isolamento multiempresa e RLS

O isolamento multiempresa continuará sendo uma regra central do sistema.

Decisões:

- `companyId` continua vindo do usuário autenticado.
- Services continuam filtrando dados por `companyId`.
- O PostgreSQL aplica RLS a `companies`, `users`, `categories`, `products`, `stock_movements`, `customers`, `sales`, `sale_items`, `sale_cancellations`, `services`, `appointments`, `suppliers` e `supplier_products`. As políticas se aplicam exclusivamente a `smartbusiness_app`.
- O runtime não é proprietário das tabelas, não é superusuário e não tem `BYPASSRLS`. O proprietário continua privilegiado porque `FORCE ROW LEVEL SECURITY` fica desabilitado.
- Em `companies`, compara-se `id` ao contexto da transação. Nas demais tabelas, compara-se `company_id`. A expressão `NULLIF(current_setting('app.company_id', true), '')::uuid` nega acesso quando o contexto falta ou está vazio.
- A cobertura inclui as treze tabelas de negócio atuais. Toda tabela nova precisa de revisão de permissões e testes de isolamento.

## 10.1. Contexto transacional multiempresa

O `PrismaService` possui o helper `withCompanyContext(companyId, callback)` para executar operações com contexto de empresa nas treze tabelas.

Decisões:

- O contexto da empresa é definido dentro de uma transação Prisma interativa.
- O PostgreSQL recebe o contexto por `set_config('app.company_id', ..., true)`.
- O terceiro argumento `true` torna o valor LOCAL à transação.
- Na mesma consulta, `set_config('TimeZone', 'UTC', true)` mantém as leituras e gravações de instantes em UTC até o fim da transação. O servidor e as demais conexões preservam o fuso configurado.
- Nunca usar `SET` de sessão global para `companyId`.
- Todas as queries protegidas por esse padrão devem usar o mesmo `TransactionClient` recebido no callback.
- O `companyId` não deve ser armazenado como estado mutável no `PrismaService`.
- Os filtros explícitos por `companyId` continuam existindo na aplicação.

O PostgreSQL aplica também as regras de acesso por linha. O backend continua responsável por obter a empresa do JWT e aplicar as permissões do usuário. O teste de [RLS de categorias](banco-de-dados/02-rls-categories.md) inaugurou esse padrão.

## 10.2. Separação entre runtime e migrations

Os privilégios do PostgreSQL foram separados entre runtime HTTP e execução de migrations.

`smartbusiness_app`:

- Usado pelo NestJS/runtime.
- Possui `LOGIN`.
- Não é owner do banco nem das tabelas.
- Usa `NOCREATEDB`.
- Usa `NOCREATEROLE`.
- Usa `NOBYPASSRLS`.
- Não possui `CREATE` no schema `public`.
- Não possui `TRUNCATE`, `REFERENCES` ou `TRIGGER`.
- O acesso varia por tabela e por coluna. Em `users`, a API seleciona os campos públicos e desativa contas por atualização. Em `companies`, pode consultar a própria empresa e atualizar os campos editáveis.
- Não possui acesso a `_prisma_migrations`.

`smartbusiness_migrate`:

- Usado pelo Prisma CLI e, em testes locais, para preparar e remover dados temporários com UUIDs próprios.
- É owner do banco e dos objetos gerenciados pelo Prisma.
- Controla `_prisma_migrations`.
- Possui `CREATEDB` permitido no ambiente local/dev por causa de eventual shadow database.
- Sua credencial não é usada pelo backend HTTP.

## 10.3. Variáveis de conexão

As conexões de runtime e migrations são separadas por variáveis diferentes.

Decisões:

- `DATABASE_URL` é usada pelo runtime `smartbusiness_app` no NestJS.
- `MIGRATION_DATABASE_URL` é usada pelo `smartbusiness_migrate` no Prisma CLI.
- O Prisma CLI deve falhar se `MIGRATION_DATABASE_URL` não existir.
- Não há fallback para `DATABASE_URL`.
- Valores reais de conexão permanecem fora do Git.

## 10.4. Default privileges

Objetos futuros criados por `smartbusiness_migrate` no schema `public` devem receber privilégios mínimos para o runtime.

Decisões:

- Os privilégios padrão de novas tabelas incluem `SELECT`, `INSERT`, `UPDATE` e `DELETE`. A migration deve revogar o excesso e instalar as políticas antes de liberar o acesso.
- Sequences futuras recebem `USAGE` e `SELECT` para `smartbusiness_app`.
- Não conceder `CREATE`, `TRUNCATE`, `REFERENCES` ou `TRIGGER` por default ao runtime.

## 10.5. Products

Products está protegido por RLS com o mesmo contexto transacional de Categories, quatro policies exclusivas de `smartbusiness_app` e ausência de contexto fail closed. FORCE continua desabilitado. A FK `(company_id, category_id)` referencia `categories(company_id, id)` com DELETE/UPDATE RESTRICT, impedindo categoria de outra empresa também no banco.

O rollout usa duas migrations. A estrutural revoga DML do runtime na nova tabela; a seguinte instala RLS/policies e concede apenas SELECT/INSERT/UPDATE/DELETE na mesma transação. Assim, falhar entre migrations não expõe a tabela sem RLS. Atributos Git preservam os bytes dos arquivos SQL para evitar divergência de checksum causada por `core.autocrlf`.

O [registro de RLS de produtos](banco-de-dados/03-rls-products.md) detalha a implementação.

## 10.6. Autenticação antes do contexto de empresa

Antes de emitir o JWT, o backend ainda não conhece a empresa. `AuthService` consulta apenas `public.auth_lookup_user_by_email(text)` por e-mail normalizado e parametrizado. A função `SECURITY DEFINER` executa uma consulta estática como `smartbusiness_migrate` e retorna até uma conta ativa. O NestJS verifica a senha com Argon2 e emite o JWT. A resposta nunca inclui o hash.

O acesso direto a `users.password_hash` por SELECT está revogado para a aplicação. O acesso via função continua sensível e restrito ao fluxo de autenticação. A [documentação de usuários e empresas](banco-de-dados/05-rls-usuarios-empresas.md) detalha permissões, instalação e limites.

## 10.7. Revalidação de permissões

Empresas, Usuários, Categorias, Produtos, Movimentações, Alertas de estoque, Clientes, Fornecedores, Vendas, Serviços e Agenda usam a mesma regra. O `AuthGuard` valida o JWT e o `RolesGuard` confere o perfil assinado. O serviço chama [`withActor`](../backend/src/auth/with-actor.ts) dentro do fluxo de cada operação, inclusive antes de devolver o resultado de uma chave de idempotência já usada.

O helper abre `withCompanyContext` e consulta a conta pelo identificador `sub` e pela empresa do JWT. O serviço só prossegue quando a conta está ativa e o perfil atual e o perfil assinado permitem a ação. Os filtros de empresa e as políticas de RLS continuam em vigor.

- Se a consulta não encontrar uma conta ativa nessa empresa, o serviço responde com HTTP 401.
- Quando o perfil assinado ou o atual não permite a ação, a API responde com HTTP 403. O guard pode recusar o perfil assinado antes de o serviço consultar o banco.
- Após uma redução de permissões, o usuário conserva o acesso comum aos dois perfis. Para usar direitos novos de uma promoção, precisa fazer login novamente.

Leituras usam `REPEATABLE READ` para que a verificação, a consulta e a contagem vejam o mesmo estado. Escritas usam `READ COMMITTED` e `FOR SHARE` na conta de quem faz a operação até o fim da transação. Assim, uma mudança de perfil já confirmada afeta a próxima operação. Uma mudança que disputar o mesmo bloqueio aguarda a escrita em andamento.

Para editar ou desativar um usuário, o serviço primeiro confere a conta de quem fez o pedido sem bloquear linhas. Assim, um usuário que já perdeu o acesso recebe a recusa mesmo que outra operação esteja alterando a conta de destino. Na mesma transação, o serviço bloqueia as duas contas em ordem de UUID com `FOR UPDATE` e confere as permissões novamente. A ordem evita bloqueios circulares quando dois proprietários editam um ao outro. Uma conta inativa pode ser o destino de uma reativação. Somente uma conta ativa identificada pelo `sub` pode autorizar a operação.

Quando o pedido inclui uma senha, uma consulta prévia de autorização evita calcular o hash para quem já perdeu o acesso. O Argon2 roda fora das transações. A escrita sempre confere as permissões novamente, pois o perfil pode mudar durante o cálculo.

Os [testes de permissões](../backend/test/permissions.e2e-spec.ts) exercitam as rotas protegidas, o isolamento entre empresas e a concorrência. Os [limites da revalidação](banco-de-dados/05-rls-usuarios-empresas.md) também se aplicam a tokens ainda válidos.

## 10.8. Clientes e histórico de compras

O cadastro admite homônimos e contatos compartilhados. A venda direta pode ficar sem identificação ou referenciar um cliente ativo da mesma empresa. A cobrança de serviço preserva o cliente do atendimento concluído. A chave de idempotência considera esse vínculo. Desativar o cliente mantém o histórico e permite cancelar vendas anteriores. O [contrato de Clientes](especificacoes/06-clientes.md) detalha o resumo de compras concluídas.

O helper `withActor` permite verificar o acesso a campos individuais usando as mesmas permissões do token e da conta consultada na transação. Somente proprietários e gerentes podem acessar o cadastro, ver o vínculo ou filtrar por cliente. A venda não copia nome, dados de contato ou anotações do cadastro. Consulte as [políticas e restrições de Clientes](banco-de-dados/07-rls-clientes.md).

## 10.9. Serviços e agenda

O [catálogo e a agenda](especificacoes/07-servicos-e-agenda.md) usam os mesmos perfis de gestão de Clientes para reservar, remarcar ou encerrar atendimentos. Todos os membros ativos podem consultar o catálogo. A lista de profissionais inclui apenas o nome e o identificador de usuários ativos da empresa.

Uma reserva guarda os termos do serviço. Remarcar exige a versão atual e mantém os termos. Duas [restrições de exclusão no PostgreSQL](banco-de-dados/08-rls-servicos-agenda.md) impedem que um cliente ou um profissional ocupe horários sobrepostos. A conclusão registra cada material e sua baixa na mesma transação. A cobrança referencia o atendimento concluído e reutiliza essas baixas.

## 10.10. Fornecedores

[Fornecedores](especificacoes/08-fornecedores.md) usa os mesmos perfis de gestão de Clientes. O cadastro e seus vínculos com produtos compartilham uma versão. As [referências compostas e políticas](banco-de-dados/09-rls-fornecedores.md) restringem os dois lados do vínculo à empresa autenticada. A consulta de reposição usa a mesma regra dos alertas de estoque. O vínculo não altera preço, saldo nem o histórico de movimentações.

---

# 11. Concorrência e integridade

Operações críticas devem preservar integridade mesmo com acessos concorrentes.

Decisões:

- Usar optimistic locking para edições concorrentes quando aplicável.
- Usar transações curtas para operações críticas.
- Usar atualizações atômicas de estoque.
- Usar bloqueio pessimista somente quando necessário.
- Conflitos detectados devem resultar em resposta apropriada, como 409 quando aplicável.

Implementado em Products: PATCH exige `version`; UPDATE condiciona atomicamente `id`, `companyId` e `version`, incrementando a versão em um. Retorna 409 se a versão ficou desatualizada e 404 se o produto não pertence ao tenant ou não existe. Não há locking pessimista explícito no CRUD. Categoria é validada no mesmo TransactionClient. A baixa por venda preserva essa versão e usa o controle de saldo descrito na seção 13.2.

---

# 12. Estoque auditável

O estoque deve ser tratado como uma operação de domínio auditável.

Decisões:

- Estoque não deve ser alterado por simples substituição do saldo.
- Entrada, venda, ajuste, perda, devolução e cancelamento devem gerar movimentações.
- Manter histórico suficiente para auditoria.
- A quantidade atual pode existir para leitura rápida, mas deve permanecer consistente com as operações registradas.

No CRUD de Products, `stockQuantity` inicia em zero, não pertence aos DTOs de criação/edição e campos proibidos retornam 400. `minimumStock` é configuração editável. As quantidades deste contrato são inteiros não negativos. Não há endpoint de sobrescrita de saldo. Produtos são desativados via `isActive`, sem DELETE HTTP.

Preços de Products são persistidos em Decimal(12,2). Entrada monetária aceita somente strings decimais não negativas com até duas casas; saída sempre usa duas casas. Não há conversão para Number nem cálculos financeiros em ponto flutuante. [Contrato completo](especificacoes/02-produtos.md).

---

# 13. Idempotência

Operações críticas reenviadas não devem gerar efeitos duplicados.

Decisões:

- Operações críticas que possam ser reenviadas não devem ser processadas duas vezes.
- A regra se aplica especialmente a vendas, pagamentos, webhooks e integrações futuras.

## 13.1. Movimentações manuais de estoque implementadas

`StockMovementsService` executa saldo e ledger no mesmo `withCompanyContext`/TransactionClient. Um UPDATE parametrizado incrementa/decrementa o saldo e verifica saldo suficiente/limite de INTEGER na própria condição. RETURNING fornece o novo saldo sob o bloqueio de escrita da linha; o saldo anterior é calculado pelo delta inteiro. Não há leitura prévia seguida de sobrescrita. Product.version continua exclusivo dos metadados; movimentações atualizam updatedAt, sem incrementar version.

Idempotência usa chave única `(companyId, idempotencyKey)` e `pg_advisory_xact_lock(hashtextextended(companyId normalizado + ':' + chave, 0))` antes de ler a chave. Essa trava LOCAL à transação serializa somente comandos com a mesma empresa/chave, inclusive quando o replay de uma saída já não teria saldo. Colisões de hash apenas serializam comandos extras: RLS e filtros continuam garantindo isolamento. O CRUD de metadados não ganhou locking pessimista explícito.

Comando comparado: productId (UUID normalizado), type, quantity e note com trim/vazio convertido para null. Mesmo comando retorna a movimentação original; diferença retorna 409. O autor original é preservado mesmo quando outro usuário autorizado repete o comando. Erros não reservam chave nem deixam saldo parcial. A constraint única é uma proteção adicional; a trava não substitui RLS, unicidade ou transação.

Ledger possui apenas SELECT/INSERT para runtime e duas policies correspondentes, sem FORCE/PUBLIC/bypass. FK composta garante o tenant de Product. A conexão do proprietário fica restrita a migrations e à preparação e limpeza de dados temporários de testes. `createdByUserId` registra JWT/sub, sem FK para users para preservar a autoria histórica e não alterar o fluxo de usuários/login. A imutabilidade declarada é para runtime; o owner permanece privilegiado.

Tipos manuais: ENTRY, ADJUSTMENT_IN, ADJUSTMENT_OUT, LOSS e RETURN. A criação manual rejeita `SALE`, `SALE_RETURN` e `SERVICE_USAGE`. Produto inativo continua passível de correção de estoque: isActive não é usado como regra adicional de bloqueio neste escopo. Isso não habilita venda de produto inativo.

[Contrato e testes de movimentações manuais](especificacoes/03-movimentacoes-de-estoque.md).

## 13.2. Venda direta de produtos

Quando a venda identifica um cliente, o serviço valida a empresa e bloqueia o cadastro ativo com `FOR SHARE`. O serviço de Vendas bloqueia os produtos em ordem de UUID ao ler seus preços. A operação usa um único `TransactionClient` para persistir o comprovante interno, os itens, a baixa condicional e as movimentações. Falhas revertem toda a operação. Os cálculos usam centavos inteiros com `bigint` e os valores da API usam texto decimal.

Cada empresa possui um espaço de chaves para vendas e outro para cancelamentos. A repetição do mesmo comando devolve a situação atual da venda. O cancelamento mantém o registro original e repõe somente as quantidades explicitamente devolvidas. O [contrato de Vendas](especificacoes/05-vendas.md) e as [regras do banco](banco-de-dados/06-rls-vendas.md) descrevem os limites desta etapa.

## 13.3. Cobrança de atendimento concluído

A cobrança usa a mesma entidade `Sale` da venda direta. O vínculo opcional e único por empresa com `Appointment` permite consultar o serviço pelo registro imutável da conclusão e incluir a compra uma vez nos indicadores do cliente. As duas rotas compartilham a chave de criação. O reenvio deve corresponder ao mesmo tipo de venda, atendimento, desconto e seleção de materiais.

Depois de serializar a chave, Vendas bloqueia o atendimento e lê as baixas confirmadas na transação da Agenda. O servidor soma o preço acordado ao valor das peças selecionadas pelo operador. Para cada uma, a quantidade vem do consumo e o preço vem do catálogo no momento da cobrança. O cancelamento preserva o vínculo. Só as unidades cobradas e efetivamente devolvidas podem gerar `SALE_RETURN`. Pagamentos serão registrados em etapa própria.

---

# 14. IA generativa opcional

O sistema deve operar sem credenciais de um provedor de IA. Uma extensão futura poderá explicar um relatório ou resumir indicadores já calculados.

- Desabilitar a extensão, atingir o orçamento ou perder acesso ao provedor deve preservar os fluxos de gestão e as análises próprias.
- Chamadas externas ficam fora das transações de negócio. O consumo deve ter limites por empresa.
- O provedor recebe somente os dados necessários e autorizados. Credenciais, tokens e hashes ficam fora das solicitações.
- A IA não acessa diretamente o banco. Uma ação sugerida passa pelos mesmos serviços de domínio, permissões e validações das operações humanas.
