# Modelo de domínio do Business AI

Este modelo relaciona os registros usados na gestão e nas análises. Os contratos atuais estão nas especificações de [produtos](especificacoes/02-produtos.md) e [movimentações de estoque](especificacoes/03-movimentacoes-de-estoque.md). Os demais fluxos abaixo descrevem o planejamento.

## Empresa e usuário

A empresa delimita os dados que cada pessoa pode consultar ou modificar. O usuário autenticado pertence a uma empresa e atua conforme seu perfil de proprietário, gerente ou funcionário. Os dados usados em relatórios e recomendações respeitam a mesma divisão.

## Cliente e fornecedor

O cliente pode comprar produtos, contratar serviços ou fazer ambos. Seu histórico reúne compras, atendimentos e pagamentos. O fornecedor atende a empresa com produtos ou insumos e poderá ser consultado durante a reposição.

## Categoria, produto e movimentação

A categoria agrupa produtos da mesma empresa. O produto tem preço de venda, custo de compra opcional, saldo e estoque mínimo. Uma análise de margem requer informações de custo.

O saldo inicia em zero. Entradas, ajustes, perdas e devoluções geram movimentações com autor e saldos anterior e posterior. Futuras saídas por venda e seus estornos precisarão manter o mesmo histórico auditável.

## Serviço e atendimento

O serviço define o trabalho oferecido, como um corte de cabelo ou um reparo. O atendimento registra quando o trabalho foi agendado, para quem, por qual profissional e em que situação se encontra.

Um atendimento pode consumir materiais. Nesse caso, cada saída física precisa de uma movimentação vinculada à operação de origem. A mão de obra não possui saldo em estoque.

## Venda e itens

Uma venda poderá reunir produtos e serviços. Cada item deverá preservar quantidade e preço na data da operação. Uma mudança posterior no catálogo deve manter intacto o histórico.

Se a mesma peça aparecer no atendimento e na cobrança, o sistema deverá vincular ambos ao mesmo consumo. O registro da cobrança não pode provocar uma segunda baixa.

## Pagamentos e movimentações financeiras

Uma operação pode ter vários pagamentos em dinheiro, PIX, cartão ou transferência. O valor em aberto alimenta contas a receber. As despesas futuras alimentam contas a pagar. Entradas e saídas efetivas de caixa devem ter origem rastreável.

## Indicadores, alertas e recomendações

Os registros da empresa permitem calcular indicadores e reconhecer situações que requerem atenção. O cálculo de estoque baixo usa o saldo e o mínimo do produto. Uma análise de queda nas vendas precisa de dois períodos comparáveis.

Um alerta deve identificar a empresa, o registro ou período analisado e a regra acionada. Uma recomendação sugere uma ação. Sua execução exige permissão e passa pelos serviços de domínio. Uma explicação por IA generativa poderá complementar a apresentação no futuro.
