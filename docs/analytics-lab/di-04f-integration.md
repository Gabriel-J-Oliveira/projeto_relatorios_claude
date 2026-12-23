# DI-04F · Consolidação corporativa

## Escopo integrado

- DI-04E (`66a7e2c`) foi integrada à linha DI-04C/D (`50c9383`) na branch `codex/di-04f-integration`.
- Políticas corporativas reutilizam o CRUD existente, com escopo global ou por empresa, vigência, modalidade, teto, diária máxima, tarifa/km e requisitos documentais. A resolução prioriza política específica da empresa e depois global.
- A submissão captura os termos aplicáveis no snapshot do item. Revisões posteriores usam esse snapshot e não alteram valores já submetidos. As permissões existentes do registry são reutilizadas; sem acesso financeiro, a consulta fica limitada ao criador.
- A consulta final/PDF interno preserva custo, reembolso, adiantamento e saldo; custo corporativo continua fora de cobrança e rateio de clientes.
- A navegação Relatórios agora oferece abas de viagens e solicitações corporativas. A aba corporativa só aparece quando o bootstrap autoriza a rota.

## Migrations e dados

- DI-04E acrescenta `0069_di04e_corporate_policy_fields` e `0070_di04e_snapshot_policy_corporativa`, dependentes de `0068_cliente_unificacao_assistida`.
- Antes da publicação foi verificado no PostgreSQL `rv_v2_homol` que 0069 e 0070 já estavam aplicadas; não havia migration pendente. Foi preservado um backup consistente em `/opt/rv-v2/backups/rv-v2-di04f-pre-migration-20261223T151247Z.dump` (11.838.082 bytes; `pg_restore --list` validou o arquivo).
- O banco não possui políticas corporativas configuradas. Não foram criados limites ou tarifas fictícios.
- Cenários persistentes existentes preservados: DA-0001, DH-0001, DE-0001, DU-0001, DKM-0001 em conferência; DCP-0001 aprovado. Cada um possui ao menos um item.
- Solicitações antigas sem `politica_snapshot` permanecem sem alteração financeira ou retrofit. A regra existente de modalidade única por solicitação e o fluxo de aprovação com valor zero continuam inalterados.

## Validação

- `makemigrations --check --dry-run`: sem alterações de modelo pendentes.
- Testes Django corporativos, políticas e adaptador Analytics: 29 aprovados, 2 ignorados no Windows (renderização real com WeasyPrint é Linux-only e um skip preexistente).
- `npm run test:lab:unit`: 35/35.
- `node --check` nos módulos do shell/listagens corporativas e teste direto dos estados permitidos/ativos das abas.
- A suíte SQLite local desativa migrations para escapar do SQL específico de PostgreSQL em migrations históricas; a validação do grafo completo e o teste real do PDF são executados no ambiente Linux de homologação.
- No Linux RV-v2, `manage.py check` passou e `manage.py migrate --check` não encontrou migrations pendentes. O teste `test_final_internal_pdf_renders_with_real_weasyprint` passou com WeasyPrint 68.1 e gerou PDF real (>1 KB). O teste usou SQLite em memória; o usuário do serviço não tem `CREATEDB`, portanto não foi utilizado o banco persistente nem o banco produtivo.
- Na verificação HTTP pós-publicação, login retornou 200, shell protegido redirecionou a sessão anônima (302) para login e os módulos de listagem e CSS publicados retornaram 200. O Chrome disponível estava sem sessão autenticada; assim, a navegação visual integrada autenticada não foi declarada como validada.

## Navegação e roteiro

- Central: `https://relatorios.control.local/rv-v2/analytics-lab/#reports/corporate`
- Lista de viagens: `https://relatorios.control.local/rv-v2/analytics-lab/#reports`
- Consulta final: `https://relatorios.control.local/rv-v2/analytics-lab/#reports/corporate-final/{id}`
- PDF: `https://relatorios.control.local/rv-v2/relatorios/corporativas/{id}/pdf-interno/`
- Conferir DA-0001; consultar o PDF interno de DCP-0001; conferir campos e política histórica em Hospedagem, KM e despesas avulsas; verificar que despesa corporativa não aparece como rateio/cobrança por cliente.

## Publicação DI-04F

- Branch de integração: `codex/di-04f-integration`; release de aplicação `bea53584d4a5c2016b49e0fd47a5b5045542103d`, publicada apenas no `rv-v2.service`.
- O banco persistente permaneceu sem alterações nesta publicação: 0069/0070 já estavam aplicadas; `migrate --check` confirmou ausência de pendências. O backup pré-migration segue em `/opt/rv-v2/backups/rv-v2-di04f-pre-migration-20261223T151247Z.dump`; o backup de código pré-release está em `/opt/rv-v2/backups/rv-v2-di04f-pre-code-bea5358.tar.gz`.
- Serviço `rv-v2` ativo após reinício. Nenhuma operação foi realizada na produção, no ERP V1, na autenticação ou em registros persistentes.
