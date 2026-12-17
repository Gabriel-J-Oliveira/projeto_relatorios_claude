# Atribuição e atualização do catálogo internacional

O catálogo de países, divisões administrativas e lugares povoados internacionais usa dados do GeoNames. O catálogo brasileiro permanece no IBGE e não é sobrescrito.

Crédito: GeoNames, https://www.geonames.org/ — dados distribuídos sob Creative Commons Attribution 4.0 (CC BY 4.0): https://creativecommons.org/licenses/by/4.0/.

Fonte de dumps: https://www.geonames.org/export/ e https://download.geonames.org/export/dump/. GeoNames fornece os dados “as is”; nomes, divisões e coordenadas devem ser tratados como referência geográfica e podem exigir revisão operacional.

## Importar ou atualizar

Executar em ambiente com acesso HTTPS a `download.geonames.org`, usando a conta administrativa do deploy:

```bash
python manage.py importar_localidades_internacionais
```

Arquivos baixados são mantidos em `/tmp/controlsul-geonames` por padrão. Para reutilizar uma cópia controlada:

```bash
python manage.py importar_localidades_internacionais --cache-dir /caminho/privado/geonames
python manage.py importar_localidades_internacionais --offline --cache-dir /caminho/privado/geonames
```

O comando faz upsert por identificador GeoNames em lotes; não apaga cidades, nem altera relatórios que as referenciem. Pode ser executado novamente para atualizar registros. A aplicação em tempo de uso consulta somente o banco local.

Países externos abrangidos nesta versão: AR, BO, CL, CO, EC, GY, PY, PE, SR, UY e VE. Brasil (BR) continua usando exclusivamente o cadastro oficial do IBGE.

## Políticas e itinerários mistos

As políticas atuais de localidade são brasileiras. Nenhuma equivalência de província ou capital estrangeira é inferida. Como despesas não estão associadas individualmente a uma cidade, quando um relatório inclui qualquer localidade internacional sua política de despesa retorna “sem política específica” e pode seguir para revisão manual autorizada. A despesa e o relatório continuam salváveis.

## Reconciliação de migrations

Esta correção foi criada sobre `origin/main` e introduz a migration `0065` após `0064_hospedagem_porto_alegre`. A branch DI-02/03 não publicada também tem uma migration `0065` e segue até `0066`. Ao reconciliar os branches, não renumerar ou substituir migrations: preservar ambas as `0065`, então criar uma migration de merge que dependa da migration `0066` de DI-03 e da migration `0065` deste hotfix. Revisar o grafo com `showmigrations` e validar o merge no PostgreSQL antes de qualquer deploy conjunto.
