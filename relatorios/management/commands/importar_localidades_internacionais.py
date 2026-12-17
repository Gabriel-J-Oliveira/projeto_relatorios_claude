import io
import zipfile
from decimal import Decimal, InvalidOperation
from pathlib import Path

import requests
from django.core.management.base import BaseCommand, CommandError
from django.db import transaction

from relatorios.models import (
    CidadeInternacional,
    DivisaoAdministrativaInternacional,
    PaisInternacional,
    normalizar_texto_busca,
)


BASE_URL = "https://download.geonames.org/export/dump"
PAISES = {
    "AR": "Argentina",
    "BO": "Bolívia",
    "CL": "Chile",
    "CO": "Colômbia",
    "EC": "Equador",
    "GY": "Guiana",
    "PY": "Paraguai",
    "PE": "Peru",
    "SR": "Suriname",
    "UY": "Uruguai",
    "VE": "Venezuela",
}
LOTE = 2000


class Command(BaseCommand):
    help = "Importa/atualiza cidades da América do Sul pelo dump oficial GeoNames."

    def add_arguments(self, parser):
        parser.add_argument("--cache-dir", type=Path, default=Path("/tmp/controlsul-geonames"))
        parser.add_argument("--offline", action="store_true", help="Usa somente os arquivos já baixados em --cache-dir.")
        parser.add_argument("--countries", nargs="+", default=list(PAISES), help="Códigos ISO2 permitidos (AR BO CL CO EC GY PY PE SR UY VE).")

    def _arquivo(self, nome, cache_dir, offline):
        destino = cache_dir / nome
        if offline:
            if destino.exists():
                return destino.read_bytes()
            raise CommandError(f"Arquivo necessário não encontrado no cache: {destino}")
        try:
            response = requests.get(f"{BASE_URL}/{nome}", timeout=(10, 120))
            response.raise_for_status()
        except requests.RequestException as exc:
            raise CommandError(f"Falha ao baixar arquivo GeoNames {nome}.") from exc
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_bytes(response.content)
        return response.content

    def _paises_geonames(self, cache_dir, offline):
        texto = self._arquivo("countryInfo.txt", cache_dir, offline).decode("utf-8-sig")
        encontrados = {}
        for linha in texto.splitlines():
            if not linha or linha.startswith("#"):
                continue
            colunas = linha.split("\t")
            if len(colunas) < 17:
                continue
            codigo = colunas[0].upper()
            if codigo not in PAISES:
                continue
            try:
                geo_id = int(colunas[16])
            except ValueError:
                continue
            encontrados[codigo] = geo_id
        faltantes = set(PAISES) - set(encontrados)
        if faltantes:
            raise CommandError(f"countryInfo.txt não contém os países esperados: {', '.join(sorted(faltantes))}")
        return encontrados

    def _divisoes_geonames(self, cache_dir, offline):
        texto = self._arquivo("admin1CodesASCII.txt", cache_dir, offline).decode("utf-8-sig")
        resultado = {codigo: [] for codigo in PAISES}
        for linha in texto.splitlines():
            colunas = linha.split("\t")
            if len(colunas) < 4:
                continue
            chave, nome, _ascii, geo_id = colunas[:4]
            if "." not in chave or not nome.strip():
                continue
            pais, codigo = chave.split(".", 1)
            pais = pais.upper()
            if pais not in resultado:
                continue
            try:
                geo_id = int(geo_id)
            except ValueError:
                geo_id = None
            resultado[pais].append((codigo, nome.strip(), geo_id))
        return resultado

    def _upsert_divisoes(self, pais, registros):
        linhas = [
            DivisaoAdministrativaInternacional(
                pais_id=pais,
                codigo=codigo,
                nome=nome,
                nome_normalizado=normalizar_texto_busca(nome),
                geoname_id=geo_id,
            )
            for codigo, nome, geo_id in registros
        ]
        linhas.append(
            DivisaoAdministrativaInternacional(
                pais_id=pais,
                codigo="__sem_divisao__",
                nome="Divisão administrativa não informada",
                nome_normalizado=normalizar_texto_busca("Divisão administrativa não informada"),
                sem_divisao_informada=True,
            )
        )
        DivisaoAdministrativaInternacional.objects.bulk_create(
            linhas,
            batch_size=LOTE,
            update_conflicts=True,
            unique_fields=["pais", "codigo"],
            update_fields=["nome", "nome_normalizado", "geoname_id", "sem_divisao_informada"],
        )
        return {
            item.codigo: item.pk
            for item in DivisaoAdministrativaInternacional.objects.filter(pais_id=pais)
        }

    @staticmethod
    def _coord(valor, limite):
        try:
            numero = Decimal(valor).quantize(Decimal("0.0000001"))
        except (InvalidOperation, TypeError, ValueError):
            return None
        return numero if abs(numero) <= limite else None

    def _importar_cidades(self, codigo_pais, divisao_ids, conteudo):
        try:
            with zipfile.ZipFile(io.BytesIO(conteudo)) as arquivo:
                esperado = f"{codigo_pais}.txt".casefold()
                nomes = [
                    nome for nome in arquivo.namelist()
                    if Path(nome).name.casefold() == esperado
                ]
                if len(nomes) != 1:
                    raise CommandError(f"O arquivo {codigo_pais}.zip tem conteúdo inesperado.")
                dados = arquivo.open(nomes[0])
                quantidade = 0
                lote = []
                with dados:
                    for raw in dados:
                        colunas = raw.decode("utf-8").rstrip("\r\n").split("\t")
                        if len(colunas) < 15 or colunas[6] != "P" or colunas[8].upper() != codigo_pais:
                            continue
                        try:
                            geoname_id = int(colunas[0])
                        except ValueError:
                            continue
                        nome = colunas[1].strip()[:120]
                        if not nome:
                            continue
                        admin1 = colunas[10].strip()
                        divisao_id = divisao_ids.get(admin1) or divisao_ids.get("__sem_divisao__")
                        lote.append(CidadeInternacional(
                            pais_id=codigo_pais,
                            divisao_id=divisao_id,
                            geoname_id=geoname_id,
                            nome=nome,
                            nome_normalizado=normalizar_texto_busca(nome),
                            latitude=self._coord(colunas[4], Decimal("90")),
                            longitude=self._coord(colunas[5], Decimal("180")),
                            ativo=True,
                        ))
                        if len(lote) >= LOTE:
                            CidadeInternacional.objects.bulk_create(
                                lote,
                                batch_size=LOTE,
                                update_conflicts=True,
                                unique_fields=["geoname_id"],
                                update_fields=["pais", "divisao", "nome", "nome_normalizado", "latitude", "longitude", "ativo"],
                            )
                            quantidade += len(lote)
                            lote.clear()
                if lote:
                    CidadeInternacional.objects.bulk_create(
                        lote,
                        batch_size=LOTE,
                        update_conflicts=True,
                        unique_fields=["geoname_id"],
                        update_fields=["pais", "divisao", "nome", "nome_normalizado", "latitude", "longitude", "ativo"],
                    )
                    quantidade += len(lote)
                return quantidade
        except (zipfile.BadZipFile, OSError, UnicodeDecodeError) as exc:
            raise CommandError(f"Dump inválido ou ilegível para {codigo_pais}.") from exc

    def handle(self, *args, **options):
        codigos = [codigo.upper() for codigo in options["countries"]]
        invalidos = set(codigos) - set(PAISES)
        if invalidos or not codigos:
            raise CommandError(f"Países fora do escopo GeoNames permitido: {', '.join(sorted(invalidos))}")
        cache_dir = options["cache_dir"]
        geo_ids = self._paises_geonames(cache_dir, options["offline"])
        divisoes = self._divisoes_geonames(cache_dir, options["offline"])
        totais = {}
        for codigo in codigos:
            arquivo_cidades = self._arquivo(f"{codigo}.zip", cache_dir, options["offline"])
            with transaction.atomic():
                PaisInternacional.objects.update_or_create(
                    codigo_iso=codigo,
                    defaults={
                        "nome": PAISES[codigo],
                        "nome_normalizado": normalizar_texto_busca(PAISES[codigo]),
                        "geoname_id": geo_ids[codigo],
                        "ativo": True,
                    },
                )
                divisao_ids = self._upsert_divisoes(codigo, divisoes[codigo])
                totais[codigo] = self._importar_cidades(codigo, divisao_ids, arquivo_cidades)
            self.stdout.write(f"{codigo} ({PAISES[codigo]}): {totais[codigo]} cidades lidas/upsert")
        self.stdout.write(self.style.SUCCESS(
            f"Importação concluída: {sum(totais.values())} registros tratados em {len(totais)} países."
        ))
