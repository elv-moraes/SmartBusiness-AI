# Business AI

> **Gerencie melhor. Decida com inteligência.**

O Business AI é um sistema web de gestão em desenvolvimento para **pequenos comércios e prestadores de serviços**. Uma loja poderá acompanhar o que precisa repor. Uma oficina poderá organizar os atendimentos, as peças usadas e os valores a receber.

A gestão e as análises devem funcionar sem uma API de IA generativa. O próprio sistema calculará os indicadores e explicará os alertas com os dados da empresa. No futuro, um módulo opcional poderá transformar esses resultados em respostas em linguagem natural.

## O que já funciona

O backend em NestJS, TypeScript, Prisma e PostgreSQL oferece autenticação, permissões por perfil, gestão de usuários, consulta e edição da própria empresa, categorias, produtos, movimentações manuais e alertas de estoque.

A [venda de produtos](docs/especificacoes/05-vendas.md) guarda os preços da operação, calcula o desconto e atualiza o estoque. O cancelamento preserva o histórico e registra quais itens voltaram. Há testes de isolamento entre empresas e de vendas simultâneas.

O [cadastro de clientes](docs/especificacoes/06-clientes.md) reúne contatos, anotações e histórico de compras. Proprietários e gerentes podem consultar quanto cada cliente comprou e há quantos dias fez a última compra. A identificação do cliente é opcional na venda direta.

A [agenda de serviços](docs/especificacoes/07-servicos-e-agenda.md) permite reservar, remarcar e encerrar atendimentos. A oficina registra as peças usadas ao concluir cada trabalho. Quem presta serviços sem materiais pode começar pelo catálogo de serviços e atender sem cadastrar produtos.

Na [cobrança de um atendimento concluído](docs/especificacoes/05-vendas.md), a oficina pode cobrar o preço combinado do serviço e selecionar as peças cobradas à parte. A compra aparece uma única vez no histórico do cliente. O estoque já reflete o consumo registrado na conclusão.

Em [Fornecedores](docs/especificacoes/08-fornecedores.md), proprietários e gerentes consultam contatos por produto e identificam outros itens do mesmo fornecedor que atingiram o estoque mínimo.

## O que está planejado

- Ampliação do apoio a compras e reposição.
- Pagamentos, despesas e contas a receber.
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
