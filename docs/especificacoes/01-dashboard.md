# Painel de gestão

O painel planejado deve permitir que o empreendedor identifique em menos de um minuto quanto entrou no caixa, o que está pendente e qual ação merece atenção.

## Visão principal

| Área | O que mostrar | Como conferir |
| --- | --- | --- |
| Movimento do período | Vendas e serviços concluídos, com comparação ao dia anterior e ao período escolhido | Abrir as operações incluídas. |
| Caixa | Recebimentos, pagamentos e saldo | Consultar as movimentações efetivadas. |
| Pendências | Contas a pagar e a receber, com vencimentos | Abrir os títulos em aberto. |
| Comércio | Estoque crítico, itens mais vendidos e de menor saída | Ver os produtos e as movimentações correspondentes. |
| Serviços | Próximos atendimentos, trabalhos concluídos e valores pendentes | Abrir a agenda ou o atendimento. |
| Clientes | Novos clientes e clientes sem atividade no período definido | Consultar o histórico autorizado. |

O empreendedor poderá alternar entre dia, semana, mês e períodos anteriores. O sistema deve respeitar o fuso da empresa, indicar a última atualização e distinguir períodos completos de períodos ainda em andamento.

## Regras de leitura

- Uma venda a prazo compõe o valor vendido. Só os pagamentos efetivados entram nos recebimentos.
- Uma operação com serviço e peças entra uma vez no total. O detalhamento separa o valor dos itens.
- O lucro estimado precisa indicar os custos considerados. Quando faltarem dados, o painel deve explicar a limitação.
- Um indicador sem histórico suficiente deve mostrar essa condição. Zero é reservado a resultados medidos.
- Em uma operação exclusivamente de serviços, o painel pode omitir o estoque.

## Alertas e resumo do expediente

Cada alerta informa o fato observado, a regra acionada e como conferir os dados. Por exemplo, um produto com três unidades e mínimo de cinco está duas unidades abaixo do mínimo.

Antes do horário de fechamento, o sistema poderá apresentar um resumo calculado localmente com as principais variações e pendências. Uma explicação futura em linguagem natural é opcional. Os números e alertas devem continuar acessíveis sem um provedor de IA generativa.

Uma eventual pontuação geral de saúde da empresa depende de critérios documentados e validados com os usuários. A primeira entrega prioriza os indicadores individuais.
