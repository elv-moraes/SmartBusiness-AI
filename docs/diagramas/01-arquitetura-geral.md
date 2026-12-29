# Arquitetura geral do Business AI

Este desenho apresenta a arquitetura planejada. Consulte o [roadmap](../02-roadmap-de-desenvolvimento.md) para ver o que já existe.

```mermaid
flowchart TD
    Web["Interface web"] --> API["API NestJS"]
    API --> Access["Autenticação e permissões"]
    Access --> Domain["Serviços de gestão"]
    Access --> Reports["Indicadores e relatórios"]
    Domain --> Data["Prisma e contexto da empresa"]
    Reports --> Data
    Data --> DB["PostgreSQL"]
    Reports --> Rules["Regras, estatísticas e previsões"]
    Rules --> Alerts["Alertas e recomendações"]
    Alerts -.-> Text["Explicação opcional por IA"]
```

## Caminho dos dados

- A interface solicita uma operação. A API valida identidade, permissão e dados recebidos.
- Os serviços de gestão aplicam as regras do negócio. Os relatórios consultam apenas informações permitidas para a empresa e o perfil autenticado.
- O backend mantém os filtros de empresa e usa o contexto transacional nas consultas protegidas por RLS.
- As regras de análise usam dados autorizados. O alerta de estoque, por exemplo, é calculado a partir do saldo e do mínimo de cada produto.
- O caminho pontilhado representa uma extensão futura. O backend deve calcular e disponibilizar o alerta completo antes de qualquer chamada externa.

## Integrações

Integrações futuras com WhatsApp, PIX, bancos, marketplaces e emissão fiscal devem passar pelos serviços de domínio. Uma API pública deve seguir as mesmas validações. Nenhum desses canais recebe acesso direto ao banco.

Uma falha no provedor opcional de texto deve preservar a operação, os números e as explicações básicas. A chamada externa fica fora das transações de negócio. Veja as [decisões de arquitetura](../03-decisoes-de-arquitetura.md).
