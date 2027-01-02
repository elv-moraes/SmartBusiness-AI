# Modelo de domínio do Business AI

Este modelo relaciona os registros usados na gestão e nas análises. O [roadmap](02-roadmap-de-desenvolvimento.md) registra o que já existe na API, incluindo empresas, usuários e catálogo. Os contratos de [produtos](especificacoes/02-produtos.md) e [movimentações de estoque](especificacoes/03-movimentacoes-de-estoque.md) detalham as regras atuais. A API de [Vendas](especificacoes/05-vendas.md) registra produtos e cobra atendimentos concluídos. O [cadastro de clientes](especificacoes/06-clientes.md) já reúne o histórico de compras. A [agenda](especificacoes/07-servicos-e-agenda.md) organiza os atendimentos. O financeiro permanece em planejamento.

## Empresa e usuário

A empresa delimita os dados que cada pessoa pode consultar ou modificar. O usuário autenticado pertence a uma empresa e atua conforme seu perfil de proprietário, gerente ou funcionário. Os dados usados em relatórios e recomendações respeitam a mesma divisão.

## Cliente e fornecedor

Cada cliente pertence a uma empresa. Uma venda pode identificar um cliente da mesma empresa ou ficar sem identificação. O histórico preserva cancelamentos e o resumo inclui somente compras concluídas. A agenda permite consultar os atendimentos do cliente por intervalo e situação. O histórico de pagamentos permanece planejado. Um [fornecedor](especificacoes/08-fornecedores.md) pertence a uma empresa e oferece produtos ou insumos do catálogo dessa empresa. Vários fornecedores podem atender o mesmo produto. Ao repor um item, a gerência pode identificar os fornecedores ativos e os demais produtos com estoque baixo de cada um. Desativar um cadastro mantém os vínculos.

## Categoria, produto e movimentação

A categoria agrupa produtos da mesma empresa. O produto tem preço de venda, custo de compra opcional, saldo e estoque mínimo. Uma análise de margem requer informações de custo.

O saldo inicia em zero. Entradas, ajustes, perdas e devoluções geram movimentações com autor e saldos anterior e posterior. A saída por venda e o retorno no cancelamento compartilham o vínculo com o item vendido.

## Serviço e atendimento

O serviço define o trabalho oferecido, como um corte de cabelo ou um reparo. O atendimento registra quando o trabalho foi agendado, para quem, por qual profissional e em que situação se encontra.

A reserva preserva o preço, o nome e a duração acordados. O profissional é um usuário da mesma empresa. A conclusão registra uma movimentação `SERVICE_USAGE` para cada produto usado e mantém o vínculo com o atendimento. Apenas o consumo de materiais reduz o estoque. Reservas canceladas permanecem no histórico e liberam o horário.

## Venda e itens

Cada item de uma venda direta guarda o produto, nome, quantidade e preço unitário na data da operação. O desconto fixo se aplica ao subtotal. O histórico mantém os valores originais mesmo que o catálogo mude. O cancelamento registra motivo e autor.

Um atendimento concluído pode originar uma única venda. O cliente, o nome do serviço, a duração e o preço vêm do atendimento. Por padrão, a cobrança inclui só o preço do serviço. A gestão pode selecionar os materiais cobrados à parte. A venda registra o nome e o preço de catálogo de cada peça nesse momento e usa a quantidade inteira consumida.

A peça no comprovante referencia a mesma baixa `SERVICE_USAGE` da Agenda. O cancelamento mantém o atendimento concluído e preserva o vínculo com a venda cancelada. Apenas as unidades cobradas à parte que voltaram fisicamente ao estoque geram `SALE_RETURN`.

## Pagamentos e movimentações financeiras

Um atendimento faturado e a venda que o representa compartilham uma única cobrança. Na etapa planejada de Pagamentos, a venda poderá receber vários pagamentos em dinheiro, PIX, cartão ou transferência. Cada recebimento confirmado reduz o saldo em aberto e gera uma única entrada de caixa. O valor restante aparece em contas a receber. As despesas futuras alimentam contas a pagar.

Se a cobrança de R$ 200 receber R$ 80 hoje e R$ 120 amanhã, o negócio registra uma operação de R$ 200 e duas entradas de caixa em datas distintas. Repetir a confirmação do mesmo pagamento deve preservar os valores já registrados.

## Indicadores, alertas e recomendações

Os registros da empresa permitem calcular indicadores e reconhecer situações que requerem atenção. O cálculo de estoque baixo usa o saldo e o mínimo do produto. Uma análise de queda nas vendas precisa de dois períodos comparáveis.

O alerta pertence à empresa do usuário autenticado e indica o registro ou período analisado e a regra acionada. Uma recomendação sugere uma ação. Sua execução exige permissão e passa pelos serviços de domínio. Uma explicação por IA generativa poderá complementar a apresentação no futuro.
