# Business AI

> **Gerencie melhor. Decida com inteligência.**

O Business AI é um sistema web de gestão em desenvolvimento para **pequenos comércios e prestadores de serviços**. Uma loja poderá acompanhar o que precisa repor. Uma oficina poderá organizar os atendimentos, as peças usadas e os valores a receber.

A gestão e as análises devem funcionar sem uma API de IA generativa. O próprio sistema calculará os indicadores e explicará os alertas com os dados da empresa. No futuro, um módulo opcional poderá transformar esses resultados em respostas em linguagem natural.

## O que já funciona

O backend em NestJS, TypeScript, Prisma e PostgreSQL oferece autenticação, permissões por perfil, gestão de usuários, consulta e edição da própria empresa, categorias, produtos e movimentações manuais de estoque. Os módulos de catálogo e estoque têm testes de isolamento entre empresas e de concorrência.

## O que está planejado

- Clientes, fornecedores, serviços e agenda.
- Vendas, pagamentos, despesas e contas a receber.
- Painel de indicadores, relatórios, previsões e recomendações explicáveis.
- Interface web em React, TypeScript, Vite e Tailwind CSS.

## Documentação

| Para conhecer | Consulte |
| --- | --- |
| Público e proposta de valor | [Visão do produto](docs/01-visao-do-produto.md) |
| Funcionalidades e prioridades | [Módulos](docs/02-modulos-do-sistema.md) e [roadmap](docs/02-roadmap-de-desenvolvimento.md) |
| Segurança, dados e integrações | [Arquitetura](docs/03-decisoes-de-arquitetura.md) e [diagrama](docs/diagramas/01-arquitetura-geral.md) |
| Operação de uma loja e de um prestador | [Modelo de domínio](docs/04-modelo-de-dominio.md) e [jornadas](docs/05-jornada-do-usuario.md) |

Versão em desenvolvimento · v0.1.0

Desenvolvido por **Elves Moraes** durante os estudos de Engenharia de Software.
