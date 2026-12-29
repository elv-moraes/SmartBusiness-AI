# Módulos do Business AI

Este mapa descreve o produto planejado. O [roadmap](02-roadmap-de-desenvolvimento.md) registra o progresso da implementação.

## Gestão do negócio

| Módulo | Responsabilidade |
| --- | --- |
| Empresas e usuários | Autenticar pessoas, aplicar permissões e separar as informações de cada empresa. |
| Clientes | Manter contatos, anotações, histórico de compras e atendimentos e valores a receber. |
| Fornecedores | Relacionar contatos aos produtos fornecidos e apoiar compras e reposição. |
| Produtos e estoque | Manter categorias, códigos internos, códigos de barras, preços, margens, mínimos, saldos e histórico de movimentações. |
| Serviços e agenda | Definir o serviço, preço, duração e responsável. Organizar horários e registrar o que foi realizado. |
| Vendas e pagamentos | Registrar itens, descontos, cancelamentos, formas de pagamento e comprovantes. |
| Financeiro | Conciliar recebimentos e despesas com caixa, contas a pagar e contas a receber. |

Uma operação mista, como uma oficina, combina serviços e materiais. Somente os itens físicos afetam o saldo de produtos. Uma cobrança deve aparecer uma única vez no financeiro.

## Painel, relatórios e análises

O [painel](especificacoes/01-dashboard.md) reúne resultados e atalhos para consultar os registros que deram origem aos números.

- As consultas de gestão calculam totais por período, produtos com maior saída, agenda e recebimentos pendentes.
- As regras identificam situações como estoque baixo, conta próxima do vencimento e cliente inativo.
- A análise estatística pode apontar variações e estimar demanda quando houver histórico suficiente. Uma previsão deve indicar o período e as limitações dos dados.
- Uma automação só executa uma ação autorizada, pelos mesmos serviços e controles usados pela aplicação.

## Extensão futura

O módulo opcional de IA generativa poderá resumir relatórios ou responder a perguntas sobre indicadores já calculados. Sua ausência deve preservar todos os fluxos de gestão. As regras de acesso e custos estão nas [decisões de arquitetura](03-decisoes-de-arquitetura.md).
