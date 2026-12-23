# DI-04C/D · Estado de implementação

## Implementado nesta rodada
- Consulta somente leitura para solicitações aprovadas/rejeitadas, com decisões persistidas, comprovantes, dados operacionais, justificativas, histórico e resumo final.
- PDF interno da solicitação corporativa, sem cobrança ou ZIP de clientes.
- Ação explícita de conferir integralmente os itens ainda pendentes; decisões existentes e itens removidos são preservados.
- Saldo parcial estimado durante a conferência, distinguido do saldo final.
- Teste do contrato da consulta final e ações vazias para modo somente leitura.

## Validação
- `relatorios.test_corporate_reports`: 21 testes aprovados em PostgreSQL isolado.
- `npm run test:lab:unit`: 33 testes aprovados.
- `node --check` nos módulos corporativos e do Lab; `git diff --check` aprovado.

## Pendente
- Integração e reconciliação das solicitações corporativas nos agregados do Dashboard, Financeiro, Mesa de Investigação e Explorador.
- Verificação por navegador do PDF e consulta final nos seis modos; revisão visual cruzada dos dados finalizados.
- Homologação mais ampla das transições dos itens regulares, rejeitados e integralmente removidos.

Os valores de solicitações corporativas não devem entrar em cobrança contratual nem rateio por cliente. Os lançamentos são a unidade de custo; resumo da solicitação não deve ser somado novamente.
