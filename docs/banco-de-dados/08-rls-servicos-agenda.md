# Serviços e agenda no PostgreSQL

## Instalação e atualização

O banco de destino e o banco temporário do Prisma precisam oferecer a extensão `btree_gist`. A migration tenta instalá-la em `public` se ainda estiver ausente. Se o provedor exigir instalação administrativa, prepare a extensão antes de aplicar a migration. A conta da API permanece sem permissão de criar objetos.

1. [Tipo de consumo](../../backend/prisma/migrations/20261231150000_service_usage_type/migration.sql) adiciona `SERVICE_USAGE` ao enum de estoque. O PostgreSQL precisa confirmar essa alteração antes de usar o valor em restrições.
2. [Serviços e atendimentos](../../backend/prisma/migrations/20261231150100_services_and_appointments/migration.sql) cria as tabelas, referências, índices, restrições, gatilhos e políticas numa transação. O identificador de atendimento é opcional nas movimentações existentes.
3. [Histórico de migrations](../../backend/prisma/migrations/20261231150200_restrict_migration_history/migration.sql) remove o acesso de `PUBLIC` e de `smartbusiness_app` a `public._prisma_migrations`. Uma instalação nova pode conceder esse acesso quando os privilégios padrão em tabelas são configurados antes da primeira execução do Prisma. A conta de migrations continua administrando o histórico. A reprodução do schema em um banco temporário também funciona quando essa tabela está ausente.

Em uma instalação nova, conclua as migrations e confirme as permissões antes de iniciar a API. A [suíte de isolamento](../../backend/test/tenant-rls.e2e-spec.ts) verifica os privilégios efetivos e exige que a leitura do histórico pela conta da aplicação falhe com `42501` mesmo com uma empresa ativa.

A atualização cria índices e revalida a aritmética das movimentações. Planeje uma janela compatível com o volume de estoque antes de usar em uma base grande. Preserve as migrations anteriores. O Prisma CLI usa `MIGRATION_DATABASE_URL` e a API usa `DATABASE_URL`.

## Isolamento

O servidor obtém a empresa do JWT e executa as consultas no mesmo `TransactionClient` de `withActor`. Este confere o perfil e a conta atual. As duas tabelas usam RLS com políticas de leitura, inclusão e alteração para `smartbusiness_app`. A expressão `NULLIF(current_setting('app.company_id', true), '')::uuid` impede o acesso comum sem contexto válido. O proprietário `smartbusiness_migrate` continua privilegiado, com `FORCE ROW LEVEL SECURITY` desabilitado.

| Tabela | Escrita permitida à API |
| --- | --- |
| `services` | Inserção e edição de nome, preço, duração, atividade, versão e data de atualização |
| `appointments` | Inserção inicial em `SCHEDULED` e atualização de horários, versão, auditoria e encerramento |
| `stock_movements` | Somente inserção, além da leitura já existente |

O runtime não pode excluir serviços ou atendimentos, trocar a empresa ou modificar o preço e a duração acordados. Chaves compostas com `company_id` impedem vínculos externos com cliente, usuário responsável, serviço e movimentação.

## Horários

O adaptador PostgreSQL em uso transmite os campos de data e hora em UTC sem o deslocamento. O contexto transacional fixa o fuso do PostgreSQL em UTC para conservar o instante durante a gravação, os filtros e a comparação com o relógio do banco. Por exemplo, `11:00-03:00` corresponde a `14:00Z`. A configuração termina no commit ou rollback. Os testes comparam os horários persistidos com instantes explícitos por outra conexão e verificam a conclusão logo após o início.

A correção afeta operações futuras. Se uma instalação de teste anterior gravou reservas em um fuso diferente de UTC, confira os horários originais antes de reaproveitar a base. Não há ajuste automático dos dados existentes.

## Concorrência

- Ao reservar ou remarcar, o backend serializa as operações por profissional e depois por cliente, sempre na mesma empresa. A consulta verifica o estado ativo das referências sob bloqueio compartilhado. Uma conta profissional ocupada por edição pode resultar em 409 transitório.
- O banco impede sobreposição por meio de duas restrições de exclusão GiST com `tstzrange(starts_at, ends_at, '[)')`. Cada uma compara a empresa e um dos participantes. Cancelamentos deixam de ocupar a janela. Atendimentos concluídos preservam o intervalo histórico.
- Se outra transação ocupar o horário entre a consulta e a gravação, a violação de exclusão `23P01` de `Appointment` gera o mesmo HTTP 409 do conflito detectado na consulta. A reserva recusada não consome a chave e a remarcação recusada mantém o horário e a versão anteriores.
- A remarcação e o encerramento bloqueiam a mesma linha e conferem a versão atual. Um gatilho impede reabrir um registro encerrado ou alterar a hora ao encerrar. Os reenvios usam travas transacionais e chaves únicas por empresa.
- A conclusão baixa os produtos em ordem de UUID pelo mesmo mecanismo de saldo usado nas vendas. O vínculo com o atendimento é obrigatório e exclusivo do tipo `SERVICE_USAGE`. Uma restrição única permite uma baixa por produto e atendimento. Um gatilho confere o operador, a conclusão e a igualdade de `xmin` das versões recém-gravadas. Essa comparação vale dentro da transação que insere a baixa. A API mantém a responsabilidade pela autorização e pela correspondência entre o pedido, o saldo e os materiais.

## Verificação local

Use bancos de teste isolados com os dois papéis e o [contrato da API](../especificacoes/07-servicos-e-agenda.md). A [suíte da agenda](../../backend/test/appointments.e2e-spec.ts) cobre conflitos diretos no PostgreSQL, usuários desativados, isolamento entre empresas, reenvios, remarcação simultânea, cancelamento concorrente com conclusão, falha parcial de estoque e disputa da última unidade com Vendas. A [suíte de isolamento](../../backend/test/tenant-rls.e2e-spec.ts) verifica também o proprietário das tabelas de negócio. A limpeza usa apenas as empresas temporárias criadas pela suíte.
