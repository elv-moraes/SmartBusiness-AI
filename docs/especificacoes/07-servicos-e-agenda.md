# Serviços e agenda

Uma oficina reserva uma revisão de uma hora por R$ 150. A agenda guarda o preço e a duração combinados. Se a oficina trocar duas peças, o responsável registra as duas unidades ao concluir o trabalho. Um profissional que atende sem materiais pode usar o mesmo fluxo com `materials: []`.

## Permissões

Use o JWT em todas as requisições. A API confere o perfil do token e a conta ativa da empresa em cada operação, inclusive nos reenvios. Envie somente os campos indicados. O servidor identifica a empresa e o autor.

| Operação | OWNER e MANAGER | EMPLOYEE |
| --- | --- | --- |
| Consultar o catálogo de serviços | Sim | Sim |
| Criar e editar serviços | Sim | Não |
| Consultar profissionais, agenda e histórico do cliente | Sim | Não |
| Agendar, remarcar, concluir e cancelar | Sim | Não |

Qualquer usuário ativo da empresa pode ser o profissional. A atribuição de um atendimento a um funcionário mantém as permissões de [Clientes](06-clientes.md). A gestão opera a agenda nesta versão. As respostas da agenda usam `Cache-Control: private, no-store`. O servidor omite contatos, anotações, chaves de idempotência e o identificador da empresa.

## Catálogo

`POST /services` cadastra um serviço ativo com versão 1.

```json
{
  "name": "Revisão",
  "price": "150.00",
  "durationMinutes": 60
}
```

- O nome tem 2 a 120 caracteres após tirar espaços nas extremidades. Deve ser único na empresa. A comparação distingue maiúsculas de minúsculas.
- O preço é uma string decimal entre `"0"` e `"9999999999.99"`, com até duas casas decimais. A resposta usa duas casas.
- A duração é um número inteiro entre 1 e 1.440 minutos.
- `GET /services` aceita `search` por trecho literal do nome, `isActive=true|false` e paginação. Sem filtro, inclui inativos. `GET /services/:id` busca um serviço.
- `PATCH /services/:id` exige `version` e ao menos um dos campos `name`, `price`, `durationMinutes` e `isActive`. A edição incrementa a versão. Use `isActive` para desativar ou reativar.

## Reservar e remarcar

Consulte `GET /appointments/professionals` para obter o identificador e o nome dos usuários ativos da empresa. Escolha também um cliente ativo e um serviço ativo.

Envie `POST /appointments` com uma `Idempotency-Key` nova.

```json
{
  "customerId": "120e8811-41aa-4222-a47a-b1500efb8131",
  "professionalId": "6afc4cc7-bce7-4de4-984b-aadc46cb973d",
  "serviceId": "dd254b19-17e4-4b30-b500-8c7f04508f2b",
  "startsAt": "2027-01-12T09:00:00-03:00"
}
```

O servidor grava a reserva como `SCHEDULED`, com `version` 1, e calcula o fim pelo tempo do serviço. No exemplo acima, `startsAt` será `12:00Z` e `endsAt` será `13:00Z`. Outra reserva para esse cliente ou profissional pode começar às `13:00Z`. Um minuto antes, o servidor devolve 409. Clientes diferentes podem ser atendidos ao mesmo tempo por profissionais diferentes.

Use ISO 8601 com data, hora, minuto e fuso explícito. Os segundos são opcionais e a fração de segundo pode ter até três casas. A API devolve instantes em UTC. É possível registrar trabalhos passados.

Para mudar o horário, envie `PATCH /appointments/:id`. Se houver conflito, o horário anterior permanece reservado.

```json
{
  "version": 1,
  "startsAt": "2027-01-12T10:00:00-03:00"
}
```

A remarcação exige que as três referências continuem ativas. Preserva o nome, preço e duração originais do serviço, bem como o cliente e o profissional. O detalhe informa o primeiro horário em `originalStartsAt`, o horário atual, a versão e o último autor. Para trocar cliente, profissional ou serviço, cancele e faça outra reserva.

## Consultar a agenda e o histórico

- `GET /appointments` aceita `customerId`, `professionalId`, `serviceId`, `status`, `startDate` e `endDate`. Ordena por início e depois por identificador. O filtro de período inclui qualquer atendimento que ocupe parte da janela, inclusive um iniciado antes dela. O limite final é exclusivo.
- `GET /appointments?customerId=<uuid>` mostra o histórico do cliente, inclusive cancelamentos. Para mostrar só os trabalhos realizados, acrescente `&status=COMPLETED`.
- `GET /appointments/:id` detalha a reserva, autores, datas, motivo de cancelamento e materiais. Cada material contém `productId`, `quantity` e `movementId`.
- As três listas aceitam `page` e `limit`, com padrões 1 e 20 e limite de 100 registros por página. A resposta contém `data` e `meta` com `page`, `limit`, `total` e `totalPages`. Profissionais e serviços são ordenados por nome e identificador.

## Concluir ou cancelar

Envie `POST /appointments/:id/complete` com a versão atual e uma nova `Idempotency-Key`. A conclusão só é permitida a partir do horário agendado. O exemplo usa a versão 2 após a remarcação.

```json
{
  "version": 2,
  "materials": [
    { "productId": "a2d49e10-ff02-4a4d-8caa-ba8947850327", "quantity": 2 }
  ]
}
```

A lista é obrigatória e pode ser vazia. Informe no máximo 100 produtos ativos distintos da empresa, cada um com quantidade inteira entre 1 e 2.147.483.647. A transação grava `COMPLETED` e uma [movimentação de estoque](03-movimentacoes-de-estoque.md) do tipo `SERVICE_USAGE` por produto. Uma falha desfaz a conclusão e todas as baixas.

Para cancelar uma reserva ainda agendada, envie `POST /appointments/:id/cancel` com outra chave e um motivo de 2 a 500 caracteres.

```json
{
  "version": 1,
  "reason": "Cliente solicitou o cancelamento"
}
```

`CANCELLED` libera o horário e mantém o registro. Reservar, remarcar e cancelar preservam o estoque. Um atendimento encerrado é definitivo. O encerramento preserva os termos da reserva mesmo se o cadastro tiver sido desativado depois.

## Reenvios e conflitos

A chave de idempotência tem de 1 a 128 caracteres ASCII visíveis, sem espaços. Cada empresa tem um conjunto de chaves para criação e outro compartilhado entre conclusão e cancelamento. Repita o corpo original e a mesma chave se a conexão cair. A resposta traz o estado atual. O servidor compara o horário inicial da reserva como instante e os materiais por produto e quantidade, independentemente da ordem. Uma tentativa que falhou permite reutilizar a chave.

| HTTP | Significado |
| --- | --- |
| 200 ou 201 | Consulta ou edição, ou POST aceito inclusive em reenvio |
| 400 | Corpo, versão, filtro ou chave inválidos, ou produto repetido |
| 401 ou 403 | Sessão inválida ou acesso insuficiente |
| 404 | Registro ausente ou de outra empresa |
| 409 | Horário ocupado, profissional em atualização, cadastro inativo, nome em uso, versão antiga, encerramento inválido, saldo insuficiente ou chave usada com outro comando |

Ao receber 409, consulte a agenda, o estoque ou o cadastro antes de tentar novamente. Não gere uma nova chave para repetir um pedido de resultado incerto.

## Cobrança após a conclusão

A conclusão registra o consumo e mantém a cobrança separada. Depois de concluir, use [`POST /sales/appointments/:appointmentId`](05-vendas.md) para cobrar o serviço. Informe em `materialProductIds` apenas os produtos cobrados à parte. O comprovante reutiliza os `movementId` de `materials`. Registrar as mesmas peças em uma venda direta independente causaria outra baixa. Consulte a venda por `GET /sales?appointmentId=<uuid>` e as [garantias no banco](../banco-de-dados/08-rls-servicos-agenda.md).
