# Empresa

## Objetivo

Representa a empresa que utiliza o Business AI.

Toda informação cadastrada no sistema pertence obrigatoriamente a uma empresa.

A entidade Empresa é a base da arquitetura multiempresa (multi-tenant).

---

## Contrato atual

O [modelo `Company`](../../backend/prisma/schema.prisma) contém `id`, `name`, `document`, `email`, `phone`, `createdAt` e `updatedAt`. Documento, e-mail e telefone são opcionais. O e-mail da empresa é um contato. O login usa o e-mail do usuário.

O [controller de empresas](../../backend/src/companies/companies.controller.ts) permite consultar a própria empresa em `GET /companies/me`. O perfil `OWNER` também pode alterar seus dados em `PATCH /companies/me`. O primeiro cadastro da empresa e de seu proprietário está planejado na [jornada de primeiro acesso](../05-jornada-do-usuario.md).

## Campos planejados

O quadro abaixo descreve a proposta futura. Os nomes e a obrigatoriedade dos campos poderão mudar. As integrações atuais devem seguir o contrato da API.

| Campo | Tipo | Obrigatório | Descrição |
|--------|------|-------------|-----------|
| id | UUID | Sim | Identificador único da empresa |
| nome_fantasia | Texto | Sim | Nome comercial |
| razao_social | Texto | Não | Razão social |
| cnpj | Texto | Não | Cadastro Nacional da Pessoa Jurídica |
| segmento | Texto | Sim | Segmento da empresa |
| email | Texto | Sim | E-mail principal |
| telefone | Texto | Não | Telefone |
| horario_abertura | Hora | Sim | Início do expediente |
| horario_fechamento | Hora | Sim | Encerramento do expediente |
| fuso_horario | Texto | Sim | Fuso utilizado |
| plano | Texto | Sim | Gratuito, Pro ou Premium |
| ativo | Boolean | Sim | Situação da empresa |
| criado_em | Data/Hora | Sim | Data de criação |
| atualizado_em | Data/Hora | Sim | Última atualização |

---

## Relacionamentos

O modelo prevê estes vínculos por empresa.

- Usuários, clientes e fornecedores
- Produtos e movimentações de estoque
- Vendas e movimentações financeiras
- Serviços e atendimentos
- Indicadores e alertas calculados com os dados da empresa

---

## Regras de negócio planejadas

- Nenhum dado poderá existir sem estar vinculado a uma empresa.
- Usuários pertencem a apenas uma empresa.
- A agenda, os períodos dos relatórios e o resumo próximo ao fechamento deverão respeitar o fuso configurado pela empresa.
- O bloqueio por empresa inativa depende de um campo de situação da empresa. Hoje, `isActive` em `User` indica a situação de uma conta individual.

---

## Observações

No futuro poderão existir recursos específicos conforme o plano contratado.

A arquitetura deverá permitir expansão sem alterações estruturais.
