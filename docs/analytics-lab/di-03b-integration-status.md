# DI-03B — Integração funcional e limites

## Estado desta entrega

O dashboard integrado é servido em `https://relatorios.control.local/rv-v2/`.
O build implantado desta rodada é registrado no arquivo remoto
`/opt/rv-v2/REVISION`. A publicação atualiza somente a instância isolada
`rv-v2.service`; não altera a URL produtiva nem aplica migrations no banco
produtivo.

Esta iteração substitui a página de atalhos do modo autenticado por um dashboard
do Analytics Lab que consulta `dashboard_service.get_dashboard_context`, o mesmo
serviço utilizado pelo dashboard oficial. A resposta permanece vinculada à
sessão, ao acesso ERP, às regras de visibilidade, ao escopo individual/global,
à permissão financeira e aos filtros oficiais. Respostas usam `private, no-store`.

O dashboard oferece filtros de período, cliente, técnico (somente quando o
serviço permite) e status. Visão geral, financeiro, clientes, técnicos e
Explorador exibem apenas agregações retornadas pelo serviço. Nenhum dataset
sintético é inicializado no modo autenticado. O Explorador permanece limitado às
agregações oficiais precomputadas; não oferece agrupamento livre nem drill-down.

## Matriz funcional auditada

| Área | Estado | Observação |
| --- | --- | --- |
| Sessão e identidade | Integrada e validada | Sessão Django e verificação `erp.acessar` na entrada e API. |
| Visão geral | Integrada e validada | KPIs e evolução retornados pelo serviço oficial; o estado inicial sem registros é explicitamente vazio. |
| Despesas / Clientes / Técnicos no dashboard | Integradas e validadas | Visões e filtros consultam agregações oficiais permitidas pela sessão. Não inclui ainda agenda, recorrência ou mapa. |
| Explorador do dashboard | Parcialmente integrado | Usa agregações oficiais precomputadas; exploração livre, combinações ad hoc e drill-down permanecem pendentes. |
| Solicitações corporativas | Parcialmente integrada | Os formulários e persistência da DI-03 existem; ainda não há agregado dessas modalidades nos indicadores atuais do dashboard. |
| Filtros e autorização do dashboard | Integrados e validados | Período, cliente, técnico (condicionado à permissão) e status; API privada, sem cache compartilhado. |
| Despesas avulsas | Integrada na DI-03 | Form Studio usa API Django corporativa, rascunhos, itens, anexos e envio. |
| Clientes e Parceiros | Integrada na DI-03 | Mesmo contrato persistente de solicitações corporativas. |
| Lista de relatórios de viagem | Pendente | A navegação ainda leva à view oficial legada; não é contada como integração da nova tela. |
| Criação/edição/autosave RV no workspace novo | Pendente | Requer contrato de persistência e adaptador da UI V1 aos forms/formsets existentes. |
| Geocodificação, rotas e mapas do RV | Pendente | Não conectados à nova tela do Lab. |
| Histórico legado, adiantamentos e cadastros | Pendente | Navegam para páginas oficiais, sem apresentação na UI homologada do Lab. |
| Usuários, permissões, manutenção e ajuda | Pendente | Reutilizam destinos oficiais; não se declara a nova UI integrada. |
| Conferência e consulta financeira de RV | Pendente | Não há sincronização com workflow/snapshots no Lab. |
| PDFs e ZIP | Pendente na nova UI | Os serviços oficiais continuam disponíveis somente nas páginas oficiais. |
| Autorização do dashboard | Integrada | A API segue o limite `exigir_acesso_erp` da view oficial; o serviço restringe registros e dados financeiros. |
| PostgreSQL de homologação | Integrado e validado | DB `rv_v2_homol` isolado no CS-HOST-INFRA; migrations completas aplicadas, sem dados produtivos. |

## Validação da publicação

- Branch `codex/di-03b` publicada no remoto; nenhum merge na `main`.
- O banco de homologação tem escopo isolado e inicia sem registros de negócio; os
  zeros apresentados são respostas reais desse banco vazio, não dados sintéticos.
- Migrações verificadas em `rv_v2_homol`; a 0067 é apenas merge, e a 0065
  internacional não foi modificada.
- Smoke em navegador autenticado: login, rota padrão Overview, 6 indicadores,
  estado vazio dos gráficos e ausência de erros JS/HTTP.
- Responsividade em 1440 px e 390 px; sem overflow horizontal do documento. A
  navegação mobile é uma faixa rolável para alcançar todos os módulos.
- Os testes JavaScript do Lab passaram (31/31). Os testes Django do shell/API
  passaram no PostgreSQL isolado. Testes CSRF são executados separadamente com
  `FORCE_SCRIPT_NAME` neutralizado no contexto do test client; a configuração
  publicada mantém o prefixo `/rv-v2/`.

## Migrações

As migrations corporativas 0065 e 0066 foram mantidas. A migration 0065 de
localidades internacionais publicada em `origin/main` não foi editada. A
0067 é somente uma migration de merge com dependências nas duas linhas:
`0065_cidadeinternacional_and_more` e `0066_corporate_modalities_and_history`.
Ela não contém operações de esquema/dados. A cadeia completa foi aplicada no
PostgreSQL isolado `rv_v2_homol`; a migration 0065 internacional permaneceu intacta.

## Prefixo de implantação

O shell usa `FORCE_SCRIPT_NAME` e `STATIC_URL` para que rotas externas, assets e
API vivam sob `/rv-v2/`. `rv-v2.service` usa Gunicorn na porta 18082, banco e
diretórios próprios, autenticação local e cookies `rv_v2_*`; LDAP, API externa
de clientes e envio de e-mail estão desativados. A conta `rv-v2.tester` é a
única conta de homologação criada nesta instância. Não há ligação com o banco,
arquivos, cookies ou sessões de produção.

URL: `https://relatorios.control.local/rv-v2/`. O prefixo foi incluído no
virtual host existente após `nginx -t`; somente Nginx recebeu reload, sem
reiniciar o ERP nem o Analytics Lab independente. A rota está protegida por
login e acesso ERP. Arquivos `.mjs` recebem MIME JavaScript apenas no prefixo RV-v2.
