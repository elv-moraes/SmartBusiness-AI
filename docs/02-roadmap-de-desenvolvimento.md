# Roadmap de Desenvolvimento

## Objetivo

Este documento registra a ordem planejada para o desenvolvimento do Business AI.

Ele serve para:

- indicar o que já foi concluído;
- mostrar a etapa atual;
- organizar as próximas funcionalidades;
- evitar que decisões importantes dependam apenas das conversas;
- manter o desenvolvimento alinhado à arquitetura do produto.

O público inicial inclui pequenos comércios e prestadores de serviços. A gestão e as análises devem funcionar sem uma API de IA generativa. A numeração das fases foi preservada para manter as referências das entregas anteriores.

A consulta de estoque baixo usa os saldos já disponíveis e pode ser entregue antes de outras análises. As análises de vendas e atendimentos dependem do registro dessas operações.

---

# Legenda

- ✅ Concluído
- 🚧 Em desenvolvimento
- ⏳ Planejado
- 🔮 Futuro

---

# Fase 1 — Fundação do Projeto

## 1. Visão e documentação inicial ✅

- Definição do produto
- Público-alvo
- Proposta de valor
- Decisões de arquitetura
- Modelo de domínio
- Jornada do usuário
- Criação do repositório GitHub

## 2. Estrutura inicial do backend ✅

- Criação do backend com NestJS
- Configuração do TypeScript
- Criação da rota principal
- Criação da rota de saúde da API
- Configuração de lint, build e testes

## 3. Banco de dados e Prisma ✅

- Instalação do PostgreSQL
- Criação do banco `smartbusiness_ai`
- Criação do usuário da aplicação
- Integração do Prisma com NestJS
- Configuração do Prisma Client
- Criação da primeira migration

---

# Fase 2 — Estrutura Multiempresa

## 4. Empresas ✅

- Modelo `Company`
- Migration da tabela de empresas
- DTO de atualização e validação dos dados recebidos
- Consulta da empresa autenticada em `GET /companies/me`
- Atualização da própria empresa pelo OWNER em `PATCH /companies/me`
- Testes unitários
- Testes reais com PostgreSQL

## 5. Usuários e vínculo com empresas ✅

- Criar modelo `User`
- Relacionar usuários e empresas
- Definir os papéis iniciais dos usuários
- Criar migration
- Criar módulo de usuários
- Criar DTOs
- Permitir ao proprietário cadastrar, consultar, editar e desativar usuários da própria empresa
- Garantir que cada usuário pertença a uma empresa
- Criar testes

O sistema reconhece três perfis de usuário.

- Proprietário
- Gerente
- Funcionário

## 6. Autenticação e autorização ✅

- Cadastro seguro de senha
- Hashing de senha com Argon2
- Login
- JWT
- Rotas protegidas
- Identificação do usuário autenticado
- Identificação da empresa do usuário
- Controle inicial de permissões
- Impedir acesso aos dados de outra empresa

## 6.1. Primeiro acesso ⏳

O login atual atende usuários de empresas já cadastradas. A [jornada de primeiro acesso](05-jornada-do-usuario.md) ainda depende destas entregas.

- Confirmar o e-mail do responsável e criar a empresa com seu primeiro proprietário
- Configurar fuso, expediente e tipo de atividade
- Permitir que um prestador comece por um serviço sem precisar cadastrar produtos

---

# Fase 3 — Catálogo e Estoque

## 7. Categorias ✅

- Cadastro de categorias
- Vinculação com a empresa
- CRUD de categorias
- Isolamento multiempresa
- Testes

## Preparação técnica de segurança e integridade 🚧

Segurança:

- ✅ Rate limiting, com atenção especial ao login
- ✅ Security headers / Helmet
- ✅ Configuração explícita de CORS
- ✅ Contexto transacional por empresa
- ✅ Separação entre role runtime e role de migrations
- ✅ Privilégios mínimos do `smartbusiness_app`
- ✅ Separação `DATABASE_URL` / `MIGRATION_DATABASE_URL`
- ✅ RLS habilitado e validado localmente em `categories`, com quatro policies e testes automatizados de isolamento e CRUD HTTP
- ✅ RLS habilitado e validado localmente em `products`, com FK composta para categoria da mesma empresa
- ✅ RLS de `stock_movements`, ledger com apenas SELECT/INSERT para runtime
- ✅ RLS de `users` e `companies` com testes reais de PostgreSQL e HTTP
- ✅ Login antes da identificação da empresa por função restrita ao e-mail de uma conta ativa

Integridade e concorrência:

- ✅ Optimistic locking no CRUD de Products (`version`, atualização atômica e conflito 409); expansão às demais operações continua pendente
- ✅ Transações e atualizações atômicas para movimentações manuais de estoque; Vendas permanece pendente
- ✅ Idempotência por empresa/chave nas movimentações manuais; idempotência global e integrações permanecem pendentes
- ✅ Histórico imutável de movimentações manuais de estoque
- ⏳ Automações e integrações futuras usando os mesmos serviços de domínio e validações

## 8. Produtos ✅

- Cadastro de produtos
- Preço de compra
- Preço de venda
- Categoria
- Código interno
- Estoque atual
- Estoque mínimo
- Status ativo ou inativo
- Isolamento multiempresa
- Testes

Implementado e validado localmente: preços decimais, código interno único por empresa, paginação/filtros, permissões, desativação por `isActive`, RLS e concorrência. Saldo inicia em zero e não pode ser definido/alterado pelo cliente. Contrato e evidências em [Produtos](especificacoes/02-produtos.md).

## 9. Movimentações manuais de estoque ✅

- Entrada, ajuste positivo/negativo, perda e devolução de cliente
- Ledger imutável para runtime, vínculo composto com Product e RLS
- Saldo atualizado atomicamente junto com o histórico
- Idempotência, proteção contra saldo negativo e testes concorrentes
- Proibição de sobrescrita de saldo pelo CRUD de Products
- ⏳ Saída por venda/SALE: futura implementação no domínio de Vendas

Escopo da [Issue #3](https://github.com/elv-moraes/SmartBusiness-AI/issues/3) concluído e validado localmente. Contrato e evidências: [Movimentações de Estoque](especificacoes/03-movimentacoes-de-estoque.md).

## 9.1. Consulta de estoque baixo ✅

- ✅ [Consulta por empresa](especificacoes/04-alertas-de-estoque.md) em `GET /stock-alerts`, com filtros por situação e categoria
- ✅ Produtos ativos com mínimo positivo e saldo igual ou inferior ao mínimo
- ⏳ Envio automático de avisos e integração ao painel

---

# Fase 4 — Relacionamentos Comerciais

## 10. Clientes ⏳

- Cadastro de clientes
- Histórico de compras e atendimentos
- Dados de contato
- Clientes ativos e inativos
- Análise de frequência e inatividade

## 10.1. Serviços e agenda ⏳

- Cadastro de serviços com preço e duração
- Agenda por cliente, profissional e horário
- Conclusão e cancelamento de atendimentos
- Registro dos materiais efetivamente utilizados e vínculo com as movimentações de estoque
- Identificação do atendimento de origem para a cobrança na fase 5 e a conciliação na fase 6

## 11. Fornecedores ⏳

- Cadastro de fornecedores
- Dados de contato
- Produtos fornecidos
- Base para compras e reposição de estoque

---

# Fase 5 — Vendas

## 12. Vendas e itens da venda ⏳

- Registro de vendas
- Inclusão de produtos e serviços com baixa de estoque apenas para itens físicos
- Quantidade vendida
- Preço no momento da venda
- Descontos
- Total da venda
- Baixa automática de estoque apenas para itens físicos que ainda não tiveram saída registrada no atendimento
- Cancelamento controlado
- Histórico completo

## 13. Pagamentos ⏳

- Dinheiro
- PIX
- Cartão
- Transferência
- Mais de uma forma de pagamento por venda
- Situação do pagamento
- Pagamentos parciais vinculados à cobrança e cálculo do saldo em aberto

---

# Fase 6 — Gestão Financeira

## 14. Movimentações financeiras ⏳

- Entradas
- Saídas
- Origem da movimentação
- Histórico financeiro
- Rastreabilidade

## 15. Contas a pagar e receber ⏳

- Cadastro de despesas futuras
- Cadastro de valores a receber
- Controle do valor restante de cada cobrança, considerando os pagamentos parciais
- Datas de vencimento
- Situação de pagamento
- Alertas de vencimento

## 16. Balanço e relatórios ⏳

- Resultado diário
- Resultado de períodos anteriores
- Receita
- Despesas
- Lucro estimado
- Produtos mais vendidos
- Estoque crítico

---

# Fase 7 — Indicadores e inteligência de negócio

## 17. Cálculos, estatísticas e previsões ⏳

- Definir a origem dos dados, a fórmula e o período de cada indicador
- Analisar vendas, atendimentos e recebimentos respeitando a empresa e o perfil
- Comparar períodos equivalentes e indicar quando o histórico é insuficiente
- Avaliar a precisão de previsões com dados passados antes de disponibilizá-las

## 18. Alertas e recomendações por regras de negócio ⏳

- Apresentação dos alertas de estoque no painel e recomendações de reposição com base nos dados disponíveis
- Queda nas vendas
- Crescimento das despesas
- Produtos parados
- Clientes inativos
- Sugestões de promoção
- Resumo inteligente do negócio

## 19. Notificações no final do expediente ⏳

- Identificar o horário de funcionamento da empresa
- Gerar resumo próximo ao encerramento
- Mostrar informações do dia
- Comparar com dias anteriores
- Evitar notificações desnecessárias

---

# Fase 8 — Frontend

## 20. Fundação do frontend ⏳

Tecnologias planejadas:

- React
- TypeScript
- Vite
- Tailwind CSS

Atividades:

- Criar estrutura do frontend
- Configurar comunicação com a API
- Criar sistema visual
- Criar navegação
- Criar tratamento de erros
- Criar estados de carregamento

## 21. Telas principais ⏳

- Cadastro
- Login
- Painel principal
- Empresas
- Usuários
- Categorias
- Produtos
- Estoque
- Clientes
- Vendas
- Financeiro
- Agenda e serviços
- Alertas e recomendações
- Configurações

---

# Fase 9 — Qualidade, Segurança e Publicação

## 22. Qualidade e segurança ⏳

- Ampliar testes unitários
- Ampliar a cobertura de integração e de ponta a ponta dos novos módulos
- Revisar validações
- Padronizar tratamento de erros
- Revisar permissões
- Revisar isolamento multiempresa
- Atualizar dependências de forma controlada
- Criar logs seguros
- Impedir exposição de dados confidenciais

## 23. Integração contínua ⏳

- Configurar GitHub Actions
- Executar lint automaticamente
- Executar testes automaticamente
- Executar build automaticamente
- Impedir integração de código com erros

## 23.1. Validação com os dois públicos ⏳

- Acompanhar uma loja ao registrar entrada de mercadoria e consultar o estoque
- Acompanhar um prestador ao agendar, concluir e cobrar um atendimento sem produtos
- Verificar que uma peça registrada no atendimento e na cobrança gera uma única baixa
- Conferir que um serviço de R$ 200 com R$ 80 pagos deixa R$ 120 a receber e soma apenas R$ 80 às entradas de caixa
- Conferir se o empreendedor consegue explicar a origem dos valores do painel
- Repetir os fluxos sem credenciais de IA generativa e verificar se estão completos

## 24. Publicação ⏳

- Preparar ambiente de produção
- Hospedar banco de dados
- Hospedar backend
- Hospedar frontend
- Configurar domínio
- Configurar HTTPS
- Configurar variáveis de ambiente
- Criar backups
- Monitorar disponibilidade e erros

---

# Fase 10 — Expansões Futuras

## 25. Integrações externas 🔮

- WhatsApp
- PIX
- Bancos
- Emissão de notas fiscais
- Marketplaces
- Sistemas contábeis

## 25.1. IA generativa opcional 🔮

- Oferecer explicações de indicadores e resumos em linguagem natural
- Isolar o provedor e controlar orçamento e consumo por empresa
- Enviar somente dados autorizados e necessários
- Testar os fluxos principais sem chave externa, com falha do provedor e com o limite de custo atingido

## 26. Novos segmentos 🔮

- Restaurantes
- Pequenas indústrias
- Outros tipos de negócios

---

# Etapa Atual

A API já indica os produtos com estoque baixo ou esgotado. A pendência de alertas nesta fase cobre o envio automático de avisos e a apresentação no painel.

> **Fase 3 — Catálogo e Estoque**

Categorias, [Produtos](especificacoes/02-produtos.md) e [Movimentações manuais de estoque](especificacoes/03-movimentacoes-de-estoque.md) foram validados em banco local. A [Issue #5](https://github.com/elv-moraes/SmartBusiness-AI/issues/5) completa a cobertura de RLS nas cinco tabelas de negócio atuais. Consulte [Isolamento de usuários, empresas e login](banco-de-dados/05-rls-usuarios-empresas.md) para ver os limites da proteção e os testes.

Continuam pendentes os alertas de estoque baixo, Vendas/SALE e a expansão dos controles de concorrência e idempotência para novos fluxos.
