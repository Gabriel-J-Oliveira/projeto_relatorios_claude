"""Reconcile the authorized RV dataset on the internal PostgreSQL host.

Run as postgres via peer authentication. Default is rollback, including
constraint validation. Never pass credentials or copy attachment binaries.
"""

import argparse
from collections import Counter
from hashlib import sha256
import json

import psycopg
from psycopg import sql
from psycopg.rows import dict_row
from psycopg.types.json import Jsonb


PREFIX = "relatorios_"
SOURCE = "app_relatorios"
DESTINATION = "rv_v2_homol"
REPORT = "relatoriotecnico"
EXPENSE = "itemdespesa"
LEG = "trechokm"
SNAPSHOT = "relatoriosnapshotfinanceiro"
CHILDREN = (
    (EXPENSE, "relatorio_id", REPORT), (LEG, "relatorio_id", REPORT),
    ("relatoriocliente", "relatorio_id", REPORT), ("relatoriotecnicoequipe", "relatorio_id", REPORT),
    ("cidadeatendimento", "relatorio_id", REPORT), ("adiantamento", "relatorio_id", REPORT),
    ("historicorelatorio", "relatorio_id", REPORT),
    ("despesacliente", "despesa_id", EXPENSE), ("despesatecnico", "despesa_id", EXPENSE),
    ("despesarateio", "despesa_id", EXPENSE), ("trechokmcliente", "trecho_id", LEG),
    ("trechorateiokm", "trecho_id", LEG), (SNAPSHOT, "relatorio_id", REPORT),
)
ACTORS = {"criado_por_id", "aprovado_por_id", "usuario_id", "rejeitado_por_id",
          "alterado_por_id", "finalizado_por_id", "valor_km_atualizado_por_id",
          "setor_atualizado_por_id"}
# Keep authoritative monetary fields, but do not copy production identities
# or storage paths nested in a snapshot (JSON has no FK protection).
PRIVATE_JSON = {"email", "telefone", "documento", "username", "path", "url"}


def clean_json(obj):
    if isinstance(obj, list):
        return [clean_json(item) for item in obj]
    if isinstance(obj, dict):
        return {key: ("" if key in PRIVATE_JSON else clean_json(value)) for key, value in obj.items()}
    return obj


def ident(name):
    return sql.Identifier("public", PREFIX + name)


def rows(conn, table, key=None, ids=None):
    query = sql.SQL("SELECT * FROM {}").format(ident(table))
    if key is None:
        return conn.execute(query).fetchall()
    return conn.execute(query + sql.SQL(" WHERE {} = ANY(%s)").format(sql.Identifier(key)), (list(ids),)).fetchall()


def write(conn, table, row, existing=None):
    names = [key for key in row if existing is None or key != "id"]
    if existing is None:
        query = sql.SQL("INSERT INTO {} ({}) VALUES ({})").format(
            ident(table), sql.SQL(",").join(map(sql.Identifier, names)), sql.SQL(",").join(sql.Placeholder() for _ in names)
        )
    else:
        query = sql.SQL("UPDATE {} SET {} WHERE id = %s").format(
            ident(table), sql.SQL(",").join(sql.SQL("{} = %s").format(sql.Identifier(name)) for name in names)
        )
    params = [Jsonb(row[key]) if isinstance(row[key], (dict, list)) else row[key] for key in names]
    if existing is not None:
        params.append(existing)
    key = "codigo_iso" if table == "paisinternacional" else "id"
    return conn.execute(query + sql.SQL(" RETURNING {}").format(sql.Identifier(key)), params).fetchone()[key]


def catalogs(source, dest, allocate):
    for table, permitted, masked in (
        ("cliente", {"nome", "razao_social", "nome_fantasia", "cidade", "uf", "ativo", "valor_km",
                     "valor_km_observacao", "origem_api", "valor_km_pendente_api_novo"}, {"cnpj_cpf", "email",
                     "telefone", "contato", "logradouro", "numero", "bairro", "cep", "complemento", "hash_dados_api"}),
        ("tecnico", {"nome", "ativo", "funcao_setor"}, {"telefone", "ad_distinguished_name", "ad_username", "ad_user_principal_name"}),
    ):
        source_rows, dest_rows = rows(source, table), {row["criado_em"]: row for row in rows(dest, table)}
        mapping, added = {}, 0
        for entry in source_rows:
            key = entry["id"]
            match = dest_rows.get(entry["criado_em"])
            safe = {k: v for k, v in entry.items() if k in permitted}
            if match:
                changes = {k: v for k, v in safe.items() if match[k] != v}
                mapping[key] = write(dest, table, changes, match["id"]) if changes else match["id"]
                continue
            sanitized = {k: (None if k in ACTORS else "" if k in masked else v) for k, v in entry.items()}
            if table == "tecnico":
                sanitized.update(email=f"rv-v2-import-{key}@example.invalid", setor_id=None,
                                 ad_sincronizado_em=None)
            mapping[key] = write(dest, table, {**sanitized, "id": allocate(table)})
            added += 1
        print(f"{table}: {len(mapping)} matched/imported; {added} inserted")
        yield mapping


def reconcile(source, dest):
    for table in [REPORT, *[table for table, _, _ in CHILDREN], "cliente", "tecnico", "anexorelatorio"]:
        dest.execute(sql.SQL("LOCK TABLE {} IN SHARE ROW EXCLUSIVE MODE").format(ident(table)))
    for table in ("paisinternacional", "divisaoadministrativainternacional", "cidadeinternacional", "municipio"):
        dest.execute(sql.SQL("LOCK TABLE {} IN SHARE ROW EXCLUSIVE MODE").format(ident(table)))
    production = rows(source, REPORT)
    local = rows(dest, REPORT)
    by_origin = {row["criado_em"]: row for row in local}
    taken = {row["numero"]: row for row in local if row["numero"]}
    pending = {row["id"]: row for row in production if row["criado_em"] not in by_origin
               or row["atualizado_em"] > by_origin[row["criado_em"]]["atualizado_em"]}
    numbers = set()
    next_ids = {}

    def allocate(table):
        if table not in next_ids:
            next_ids[table] = dest.execute(sql.SQL("SELECT coalesce(max(id),0)+1 AS next FROM {}").format(ident(table))).fetchone()["next"]
        result = next_ids[table]
        next_ids[table] += 1
        return result

    clients, techs = catalogs(source, dest, allocate)
    cities = rows(source, "cidadeatendimento", "relatorio_id", pending)
    geo = {}
    for table, columns, natural in (
        ("paisinternacional", (), ("codigo_iso",)),
        ("divisaoadministrativainternacional", (), ("pais_id", "codigo")),
        ("cidadeinternacional", ("cidade_internacional_atendimento_id", "cidade_internacional_id"), ("geoname_id",)),
        ("municipio", ("municipio_atendimento_id", "municipio_id"), ("codigo_ibge",)),
    ):
        wanted = {row.get(col) for col in columns for row in [*pending.values(), *cities]} - {None}
        source_rows = rows(source, table, "id", wanted) if columns else rows(source, table)
        local_rows = {tuple(row[name] for name in natural): row for row in rows(dest, table)}
        key = "codigo_iso" if table == "paisinternacional" else "id"
        mapping = geo[table] = {}
        for row in source_rows:
            match = local_rows.get(tuple(row[name] for name in natural))
            data = dict(row)
            if table == "cidadeinternacional" and data["divisao_id"] is not None:
                data["divisao_id"] = geo["divisaoadministrativainternacional"][data["divisao_id"]]
            if match:
                mapping[row[key]] = match[key]
                continue
            if key == "id":
                data[key] = allocate(table)
            mapping[row[key]] = write(dest, table, data)

    def fix_locality(row):
        for field, table in (("cidade_internacional_atendimento_id", "cidadeinternacional"),
                             ("cidade_internacional_id", "cidadeinternacional"),
                             ("municipio_atendimento_id", "municipio"), ("municipio_id", "municipio")):
            if row.get(field) is not None:
                row[field] = geo[table][row[field]]

    maps = {REPORT: {}, EXPENSE: {}, LEG: {}}
    counts = Counter()
    for key, row in pending.items():
        match = by_origin.get(row["criado_em"])
        collision = taken.get(row["numero"])
        if collision and (not match or collision["id"] != match["id"]):
            if collision["criado_em"] in {entry["criado_em"] for entry in production}:
                raise ValueError("Number collision between two imported records")
            alias = f"TESTE-{collision['id']}-{collision['numero']}-H"
            write(dest, REPORT, {"numero": alias}, collision["id"])
            counts["renumbered_test"] += 1
        data = {k: None if k in ACTORS else v for k, v in row.items()}
        for col, mapping in (("cliente_id", clients), ("tecnico_responsavel_id", techs), ("tecnico_reembolso_id", techs)):
            if row[col] is not None:
                data[col] = mapping[row[col]]
        fix_locality(data)
        if not match:
            data["id"] = allocate(REPORT)
        maps[REPORT][key] = write(dest, REPORT, data, match["id"] if match else None)
        numbers.add(row["numero"])
        counts["updated" if match else "inserted"] += 1

    # Do not replace a local attachment or an immutable snapshot. Shared selected
    # records must still be clean copies, without local files or decisions.
    ids = list(maps[REPORT].values())
    if rows(dest, "anexorelatorio", "relatorio_id", ids) or rows(dest, SNAPSHOT, "relatorio_id", ids):
        raise ValueError("Local attachment or snapshot on a selected report; reconcile manually")
    existing_parents = {
        REPORT: ids,
        EXPENSE: [row["id"] for row in rows(dest, EXPENSE, "relatorio_id", ids)],
        LEG: [row["id"] for row in rows(dest, LEG, "relatorio_id", ids)],
    }
    for table, fk, parent in reversed(CHILDREN):
        dest.execute(sql.SQL("DELETE FROM {} WHERE {} = ANY(%s)").format(ident(table), sql.Identifier(fk)),
                     (existing_parents[parent],))

    for table, fk, parent in CHILDREN:
        source_rows = rows(source, table, fk, maps[parent])
        for row in source_rows:
            target_parent = maps[parent][row[fk]]
            data = {k: (None if k in ACTORS or k == "comprovante" else v)
                    for k, v in row.items()}
            data[fk] = target_parent
            if data.get("cliente_id") is not None:
                data["cliente_id"] = clients[data["cliente_id"]]
            if data.get("tecnico_id") is not None:
                data["tecnico_id"] = techs[data["tecnico_id"]]
            if table == "cidadeatendimento":
                fix_locality(data)
            if table == SNAPSHOT:
                payload = clean_json(row["payload"])
                payload["anexos"] = []
                if payload.get("relatorio", {}).get("id") in maps[REPORT]:
                    payload["relatorio"]["id"] = target_parent
                for name, mapping in (("despesas", maps[EXPENSE]), ("trechos_km", maps[LEG])):
                    for item in payload.get(name, []):
                        if item.get("id") in mapping:
                            item["id"] = mapping[item["id"]]
                for item in payload.get("clientes", []):
                    if item.get("id") in clients:
                        item["id"] = clients[item["id"]]
                data["payload"] = payload
                data["checksum"] = sha256(json.dumps(payload, sort_keys=True, ensure_ascii=False, default=str).encode("utf-8")).hexdigest()
                if payload.get("totais") != row["payload"].get("totais"):
                    raise ValueError("Financial snapshot totals changed during import")
            new_id = write(dest, table, {**data, "id": allocate(table)})
            if table in maps:
                maps[table][row["id"]] = new_id
        counts[table] = len(source_rows)
    dest.execute("SET CONSTRAINTS ALL IMMEDIATE")
    for table, next_id in next_ids.items():
        seq = dest.execute("SELECT pg_get_serial_sequence(%s, 'id') AS name", (PREFIX+table,)).fetchone()["name"]
        if seq:
            dest.execute(sql.SQL("ALTER SEQUENCE {} RESTART WITH {}").format(
                sql.Identifier(*seq.split(".")), sql.Literal(next_id)))
    print(dict(counts))
    print("Reconciled numbers:", sorted(number for number in numbers if number))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true", help="Commit to rv_v2_homol instead of rollback")
    args = parser.parse_args()
    with psycopg.connect(dbname=SOURCE, row_factory=dict_row) as source, psycopg.connect(dbname=DESTINATION, row_factory=dict_row) as dest:
        source.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        if source.execute("SHOW transaction_read_only").fetchone()["transaction_read_only"] != "on":
            raise RuntimeError("Source must be read-only")
        if dest.execute("SELECT current_database() AS name").fetchone()["name"] != DESTINATION:
            raise RuntimeError("Unexpected destination")
        reconcile(source, dest)
        if not args.apply:
            dest.rollback()
        print("Committed" if args.apply else "Rolled back (dry run)")


if __name__ == "__main__":
    main()
