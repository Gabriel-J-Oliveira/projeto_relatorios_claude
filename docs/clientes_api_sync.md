# Sincronizacao de Clientes ControlSul

O sistema usa a base local de `Cliente` para cadastro de relatorios. A API externa da ControlSul e usada apenas para sincronizar dados cadastrais periodicamente.

## Variaveis de ambiente

```env
CLIENTES_API_URL=https://api.controlsul.com/clients
CLIENTES_API_TOKEN=
CLIENTES_API_TIMEOUT=30
CLIENTES_API_ENABLED=True
CLIENTES_API_AUTO_AUTH_ENABLED=False
CLIENTES_API_AUTH_URL=https://api.controlsul.com/login
CLIENTES_API_USERNAME=
CLIENTES_API_PASSWORD=
CLIENTES_API_TOKEN_RENEWAL_DAYS=7
CLIENTES_API_TOKEN_CACHE_FILE=/var/lib/app_relatorios/clientes_api_token.json
```

Com `CLIENTES_API_AUTO_AUTH_ENABLED=True`, o login envia `email` e `password` em JSON para `CLIENTES_API_AUTH_URL`, lê o campo `token` e utiliza `Authorization: Bearer` na consulta de clientes. O cache persistente fica em arquivo privado, com diretório `0700` e arquivo/lock `0600`; o lock serializa renovações entre processos do cron. O JWT e sua assinatura não são validados localmente: se houver um claim `exp`, ele é usado apenas como indicação para renovar com cinco minutos de margem. Na ausência desse claim, renova após `CLIENTES_API_TOKEN_RENEWAL_DAYS` desde a emissão.

Se GET `/clients` responder 401 no modo automático, o token recusado é invalidado, o login é feito novamente e a consulta é repetida uma única vez. Uma segunda recusa encerra a execução. HTTP 403 não dispara renovação. Para usar o token estático legado, mantenha `CLIENTES_API_AUTO_AUTH_ENABLED=False` e configure `CLIENTES_API_TOKEN`.

Nunca registre nem versione token, usuário ou senha. Em produção, prefira conta de serviço dedicada e de privilégio mínimo; não use conta pessoal sem aprovação de segurança. O usuário/senha são lidos do ambiente, não deste repositório.

## Campos sincronizados

Chave de integracao: `cnpj_cpf`.

Campos atualizados pela API:

- `cnpj_cpf`
- `razao_social`
- `nome_fantasia`
- `nome`
- `cep`
- `uf`
- `cidade`
- `logradouro`
- `numero`
- `bairro`
- `complemento`
- `telefone`
- `ativo`
- `api_created_at`
- `api_updated_at`
- `sincronizado_em`
- `origem_api`
- `hash_dados_api`

Campos locais preservados:

- `valor_km`
- `valor_km_atualizado_em`
- `valor_km_atualizado_por`
- `valor_km_observacao`
- `email`
- `contato`
- regras, observacoes e classificacoes internas
- vinculos historicos com relatorios

Clientes inativos na API sao marcados como `ativo=False`. Clientes locais nunca sao apagados automaticamente.

Clientes novos vindos da API entram com `valor_km` vazio. Esse valor e informacao local do sistema de reembolso e deve ser preenchido pelo Financeiro/Admin.

## Comandos

Teste sem gravar:

```bash
python manage.py sincronizar_clientes_api --dry-run
```

Sincronizacao real:

```bash
python manage.py sincronizar_clientes_api
```

Opcoes uteis:

```bash
python manage.py sincronizar_clientes_api --limit 20 --dry-run
python manage.py sincronizar_clientes_api --force
python manage.py sincronizar_clientes_api --verbose
```

Diagnostico para clientes locais/legados:

```bash
python manage.py vincular_clientes_locais_api
python manage.py vincular_clientes_locais_api --mostrar-sem-correspondencia
```

Importar tabela manual/legada de valor KM com matching assistido:

```bash
python manage.py importar_valor_km_clientes caminho/arquivo.csv --dry-run
python manage.py importar_valor_km_clientes caminho/arquivo.csv --confirmar
```

CSV aceito:

```csv
cnpj_cpf,valor_km
80386923000162,1.85
```

ou:

```csv
cliente,valor_km
AGROPECUARIA VALE DO CABACAL S/A,1.85
```

Opcoes principais:

```bash
python manage.py importar_valor_km_clientes tabela.csv --dry-run --limite 20
python manage.py importar_valor_km_clientes tabela.csv --confirmar --threshold-auto 95 --threshold-pendente 85
python manage.py importar_valor_km_clientes tabela.csv --confirmar --sobrescrever
python manage.py importar_valor_km_clientes tabela.csv --confirmar --mapeamento imports/valor_km/mapeamento_valor_km_clientes.csv
```

Regras:

- sem `--confirmar`, nada e gravado;
- `--dry-run` gera os relatorios sem alterar o banco;
- por padrao, cliente que ja possui `valor_km` nao e sobrescrito;
- `--sobrescrever` permite alterar valor existente;
- match automatico ocorre por CNPJ/CPF, nome normalizado exato ou fuzzy com score alto;
- matches duvidosos ficam para revisao manual;
- clientes novos nao sao criados por esse command.

Arquivos gerados em `imports/valor_km/saida/`:

- `valor_km_matches_automaticos.csv`
- `valor_km_pendentes_revisao.csv`
- `valor_km_nao_encontrados.csv`
- `valor_km_resultado_importacao.csv`

Mapeamento manual opcional:

```csv
cliente_csv,cliente_id,valor_km
AGRÍCOLA URTIGÃO,123,1.68
```

## Agendamento

A API externa pode ficar offline diariamente entre 20:30 e 07:30. Isso nao impede o uso do sistema, porque os relatorios usam a base local.

Exemplo de cron de hora em hora:

```cron
0 * * * * /caminho/venv/bin/python /caminho/projeto/manage.py sincronizar_clientes_api >> /home/app_relatorios_logs/clientes_sync_cron.log 2>&1
```

Se a API estiver offline, o command falha de forma controlada, registra log e preserva a base local.

## Logs

Loggers usados:

- `relatorios.services.clientes_api_service`
- `relatorios.services.clientes_sync_service`

Eventos registrados:

- inicio e fim da sincronizacao
- totais criados, atualizados, inativados e ignorados
- API offline, timeout ou credencial invalida
- autenticação automática e renovação preventiva ou após HTTP 401, sem token ou senha
- conclusão da sincronização com totais, inclusive em dry-run
- cliente invalido ignorado

O token e o header `Authorization` nao devem aparecer nos logs.

## Uso no sistema

A selecao de clientes em relatorios continua usando somente a base local. A busca considera:

- nome fantasia
- razao social
- nome legado
- CNPJ/CPF
- cidade
- UF

Clientes inativos nao aparecem para novos relatorios, mas relatorios antigos continuam abrindo normalmente.

Clientes ativos sem `valor_km`:

- aparecem em alerta/modal para Financeiro/Admin;
- nao aparecem para Tecnico como configuracao editavel;
- bloqueiam envio/aprovacao de relatorios ate o preenchimento;
- nao recebem fallback silencioso para o valor KM ControlSul.
