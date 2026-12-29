"""
Models v3 — Relatórios de Viagem
Mudanças:
- centro_custo movido de ItemDespesa para RelatorioTecnico
- campo reembolsavel removido de ItemDespesa
- RelatorioTecnicoEquipe mantido para múltiplos técnicos
"""

import mimetypes
import hashlib
import unicodedata
import uuid
from pathlib import Path

from django.db import IntegrityError, models
from django.db.models import Q
from django.conf import settings
from django.core.validators import MinValueValidator
from django.core.exceptions import ValidationError
from django.utils import timezone
from django.utils.text import slugify
from decimal import Decimal

from .storage import anexos_storage, help_images_storage
from .validators import validar_anexo_upload


def _valor_monetario(valor):
    return (valor or Decimal("0.00")).quantize(Decimal("0.01"))


def _tipo_mime_por_nome(nome_arquivo):
    tipo_mime, _encoding = mimetypes.guess_type(nome_arquivo or "")
    return tipo_mime or "application/octet-stream"


def calcular_sha256_arquivo(arquivo):
    if not arquivo:
        return ""
    try:
        if hasattr(arquivo, "seek"):
            arquivo.seek(0)
        digest = hashlib.sha256()
        chunks = arquivo.chunks() if hasattr(arquivo, "chunks") else iter(lambda: arquivo.read(1024 * 1024), b"")
        for chunk in chunks:
            if not chunk:
                continue
            digest.update(chunk)
        return digest.hexdigest()
    finally:
        if hasattr(arquivo, "seek"):
            try:
                arquivo.seek(0)
            except Exception:
                pass


def valor_km_control_sul():
    try:
        from relatorios.services.politica_valor_service import valor_km_control_sul as _valor

        return _valor()
    except Exception:
        return Decimal(str(getattr(settings, "VALOR_KM_CONTROLSUL", "1.35"))).quantize(
            Decimal("0.01")
        )


class _CidadeAtendimentoLegada:
    def __init__(self, cidade="", uf="", tipo_localidade="", tipo_localidade_label=""):
        self.cidade = cidade or ""
        self.uf = uf or ""
        self.tipo_localidade = tipo_localidade or ""
        self.tipo_localidade_label = tipo_localidade_label or ""
        self.endereco = ""
        self.observacao = ""
        self.municipio_id = None

    def __str__(self):
        return f"{self.cidade}/{self.uf}" if self.uf else self.cidade

    @property
    def nome(self):
        return str(self)

    @property
    def municipio_oficial(self):
        return False


def _numero_documento_normalizado(valor):
    return " ".join(str(valor or "").strip().split()).upper()


def normalizar_texto_busca(valor):
    texto = unicodedata.normalize("NFKD", str(valor or ""))
    texto = "".join(ch for ch in texto if not unicodedata.combining(ch))
    return " ".join(texto.lower().strip().split())


def normalizar_nome_pessoa(nome):
    texto = normalizar_texto_busca(nome)
    texto = "".join(ch if ch.isalnum() or ch.isspace() else " " for ch in texto)
    return " ".join(texto.split())


# ─────────────────────────────────────────────────────────────────
# CHOICES
# ─────────────────────────────────────────────────────────────────


class StatusRelatorio(models.TextChoices):
    RASCUNHO = "rascunho", "Rascunho"
    CONFERENCIA = "conferencia_pendente", "Conferência pendente"
    AJUSTE = "ajuste_pendente", "Ajuste pendente"
    APROVADO = "aprovado", "Aprovado"
    REJEITADO = "rejeitado", "Rejeitado"


class StatusSolicitacaoCorporativa(models.TextChoices):
    RASCUNHO = "rascunho", "Rascunho"
    CONFERENCIA = "conferencia_pendente", "Conferência pendente"
    AJUSTE = "ajuste_pendente", "Ajuste pendente"
    APROVADO = "aprovado", "Aprovado"
    REJEITADO = "rejeitado", "Rejeitado"


class OrigemSolicitacaoCorporativa(models.TextChoices):
    DESPESAS_AVULSAS = "despesas_avulsas", "Despesas avulsas"
    CLIENTES_PARCEIROS = "clientes_parceiros", "Clientes e parceiros"


class ModalidadeSolicitacaoCorporativa(models.TextChoices):
    ALIMENTACAO = "alimentacao", "Alimentação"
    HOTEL = "hotel", "Hospedagem"
    ESTACIONAMENTO = "estacionamento", "Estacionamento"
    UBER = "uber", "Uber"
    QUILOMETRAGEM = "quilometragem", "Quilometragem"
    CLIENTES_PARCEIROS = "clientes_parceiros", "Clientes e parceiros"
    LEGADO = "legado", "Legado multicategoria/não classificado"


PREFIXO_MODALIDADE_SOLICITACAO = {
    ModalidadeSolicitacaoCorporativa.ALIMENTACAO: "DA",
    ModalidadeSolicitacaoCorporativa.HOTEL: "DH",
    ModalidadeSolicitacaoCorporativa.ESTACIONAMENTO: "DE",
    ModalidadeSolicitacaoCorporativa.UBER: "DU",
    ModalidadeSolicitacaoCorporativa.QUILOMETRAGEM: "DKM",
    ModalidadeSolicitacaoCorporativa.CLIENTES_PARCEIROS: "DCP",
    ModalidadeSolicitacaoCorporativa.LEGADO: "DLEG",
}


class CategoriaDespesaCorporativa(models.TextChoices):
    ALIMENTACAO = "alimentacao", "Alimentação"
    ESTACIONAMENTO = "estacionamento", "Estacionamento"
    HOTEL = "hotel", "Hotel"
    UBER = "uber", "Uber"
    QUILOMETRAGEM = "quilometragem", "Quilometragem"
    PASSAGEM = "passagem", "Passagem"
    TAXI = "taxi", "Táxi"
    LOCACAO = "locacao", "Locação"
    COMBUSTIVEL = "combustivel", "Combustível"
    PEDAGIO = "pedagio", "Pedágio"
    OUTROS = "outros", "Outros"


class PagadorSolicitacaoCorporativa(models.TextChoices):
    COLABORADOR = "colaborador", "Colaborador"
    EMPRESA = "empresa", "Empresa"


class TipoRelatorio(models.TextChoices):
    ADMINISTRATIVO = "administrativo", "Administrativo"
    INSTITUCIONAL = "institucional", "Institucional"
    OPERACIONAL = "operacional", "Operacional"
    TREINAMENTO = "treinamento", "Treinamento"


class TipoReembolso(models.TextChoices):
    REEMBOLSAVEL = "reembolsavel", "Reembolsável"
    NAO_REEMBOLSAVEL = "nao_reembolsavel", "Não reembolsável"


class EmpresaGrupo(models.TextChoices):
    BLAZIUS_E_LORENZETTI = "blazius_e_lorenzetti", "BLAZIUS E LORENZETTI"
    CONTROLSUL = "controlsul", "CONTROLSUL"
    FISCALMAX = "fiscalmax", "FISCALMAX"
    CASA_CHICO_DE_PNEUS = "casa_chico_de_pneus", "CASA CHICO DE PNEUS"


class EscopoPoliticaValor(models.TextChoices):
    GLOBAL = "global", "Global"
    EMPRESAS = "empresas", "Empresas específicas"


class EstadoPermissaoUsuario(models.TextChoices):
    PERMITIR = "permitir", "Permitir"
    NEGAR = "negar", "Negar"


class EstadoHistoricoPermissao(models.TextChoices):
    HERDAR = "herdar", "Herdar"
    PERMITIR = "permitir", "Permitir"
    NEGAR = "negar", "Negar"


class StatusFinanceiroItem(models.TextChoices):
    APROVADO = "aprovado", "Aprovado"
    REJEITADO = "rejeitado", "Rejeitado"


class StatusRateio(models.TextChoices):
    AUTO = "auto", "Automático"
    ADJUSTED = "adjusted", "Ajustado"
    APPROVED = "approved", "Aprovado"


class TipoEventoHistorico(models.TextChoices):
    CRIADO = "criado", "Relatório criado"
    ENVIADO = "enviado", "Relatório enviado para conferência"
    AJUSTE_SOLICITADO = "ajuste_solicitado", "Financeiro solicitou ajustes"
    REENVIADO = "reenviado", "Relatório reenviado para conferência"
    APROVADO = "aprovado", "Relatório aprovado"
    REJEITADO = "rejeitado", "Relatório rejeitado definitivamente"
    REABERTO = "reaberto", "Relatório reaberto"
    ITEM_REJEITADO = "item_rejeitado", "Item rejeitado pelo financeiro"
    ITEM_REATIVADO = "item_reativado", "Item reativado pelo financeiro"
    VALOR_ALTERADO = "valor_alterado", "Valor aprovado alterado"
    EMAIL_ENVIADO = "email_enviado", "Email enviado"
    EMAIL_FALHA = "email_falha", "Falha no envio de email"


class StatusEmailLog(models.TextChoices):
    PENDENTE = "pendente", "Pendente"
    ENVIADO = "enviado", "Enviado"
    FALHA = "falha", "Falha"


class TipoLocalidade(models.TextChoices):
    CAPITAL = "capital", "Capital"
    INTERIOR = "interior", "Interior"
    FRONTEIRA = "fronteira", "Fronteira"
    INTERNACIONAL = "internacional", "Internacional"


TIPOS_LOCALIDADE_BRASIL = [
    choice for choice in TipoLocalidade.choices if choice[0] != TipoLocalidade.INTERNACIONAL
]


class TipoDespesa(models.TextChoices):
    ALIMENTACAO = "alimentacao", "Alimentação"
    HOSPEDAGEM = "hospedagem", "Hospedagem"
    COMBUSTIVEL = "combustivel", "Combustível"
    PEDAGIO = "pedagio", "Pedágio"
    PASSAGEM = "passagem", "Passagem"
    TRANSPORTE = "transporte", "Transporte"
    ESTACIONAMENTO = "estacionamento", "Estacionamento"
    MATERIAL = "material", "Material / Ferramentas"
    COMUNICACAO = "comunicacao", "Comunicação / Telefone"
    OUTROS = "outros", "Outros"


class QuemPagou(models.TextChoices):
    TECNICO = "tecnico", "Técnico"
    EMPRESA = "empresa", "Empresa"


class TipoDocumentoComprovante(models.TextChoices):
    NOTA_FISCAL = "nota_fiscal", "Nota Fiscal"
    RECIBO = "recibo", "Recibo"


class PapelTecnico(models.TextChoices):
    RESPONSAVEL = "responsavel", "Responsável"
    APOIO = "apoio", "Apoio"


class UF(models.TextChoices):
    AC = "AC", "Acre"
    AL = "AL", "Alagoas"
    AP = "AP", "Amapá"
    AM = "AM", "Amazonas"
    BA = "BA", "Bahia"
    CE = "CE", "Ceará"
    DF = "DF", "Distrito Federal"
    ES = "ES", "Espírito Santo"
    GO = "GO", "Goiás"
    MA = "MA", "Maranhão"
    MT = "MT", "Mato Grosso"
    MS = "MS", "Mato Grosso do Sul"
    MG = "MG", "Minas Gerais"
    PA = "PA", "Pará"
    PB = "PB", "Paraíba"
    PR = "PR", "Paraná"
    PE = "PE", "Pernambuco"
    PI = "PI", "Piauí"
    RJ = "RJ", "Rio de Janeiro"
    RN = "RN", "Rio Grande do Norte"
    RS = "RS", "Rio Grande do Sul"
    RO = "RO", "Rondônia"
    RR = "RR", "Roraima"
    SC = "SC", "Santa Catarina"
    SP = "SP", "São Paulo"
    SE = "SE", "Sergipe"
    TO = "TO", "Tocantins"


class OrigemSetorUsuario(models.TextChoices):
    IMPORTACAO = "importacao", "Importação"
    AD = "ad", "AD"
    USUARIO = "usuario", "Usuário"
    ADMIN = "admin", "Admin"


class StatusImportacaoSetor(models.TextChoices):
    PENDENTE = "pendente", "Pendente"
    APLICADO = "aplicado", "Aplicado"
    AMBIGUO = "ambiguo", "Ambíguo"
    INATIVO = "inativo", "Inativo"


class Setor(models.Model):
    nome = models.CharField("Nome", max_length=120, unique=True)
    slug = models.SlugField("Slug", max_length=140, unique=True)
    ativo = models.BooleanField("Ativo", default=True)
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Setor"
        verbose_name_plural = "Setores"
        ordering = ["nome"]

    def __str__(self):
        return self.nome


# ─────────────────────────────────────────────────────────────────
# TECNICO
# ─────────────────────────────────────────────────────────────────


class PerfilUsuario(models.Model):
    usuario = models.OneToOneField(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="perfil_usuario",
    )
    cadastro_confirmado_em = models.DateTimeField(
        "Cadastro confirmado em",
        null=True,
        blank=True,
        db_index=True,
    )
    tours_guiados_vistos = models.JSONField(
        "Tours guiados vistos",
        default=dict,
        blank=True,
    )
    setor = models.ForeignKey(
        Setor,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="perfis",
        verbose_name="Setor",
    )
    funcao_setor = models.CharField("Função/cargo", max_length=100, blank=True)
    setor_confirmado = models.BooleanField("Setor confirmado", default=False)
    setor_origem = models.CharField(
        "Origem do setor",
        max_length=20,
        choices=OrigemSetorUsuario.choices,
        blank=True,
    )
    setor_atualizado_em = models.DateTimeField(
        "Setor atualizado em",
        null=True,
        blank=True,
    )
    setor_atualizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="perfis_setor_atualizados",
        verbose_name="Setor atualizado por",
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Perfil de usuário"
        verbose_name_plural = "Perfis de usuários"

    def __str__(self):
        return f"Perfil de {self.usuario}"


class Tecnico(models.Model):
    nome = models.CharField("Nome completo", max_length=150)
    email = models.EmailField("E-mail", unique=True)
    ad_username = models.CharField(
        "Usuário AD",
        max_length=150,
        unique=True,
        null=True,
        blank=True,
        db_index=True,
    )
    ad_user_principal_name = models.CharField(
        "User Principal Name",
        max_length=255,
        blank=True,
    )
    ad_distinguished_name = models.TextField("DN no AD", blank=True)
    origem_ad = models.BooleanField("Origem AD", default=False, db_index=True)
    ad_sincronizado_em = models.DateTimeField(
        "Sincronizado com AD em",
        null=True,
        blank=True,
    )
    telefone = models.CharField("Telefone", max_length=20, blank=True)
    setor = models.ForeignKey(
        Setor,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tecnicos",
        verbose_name="Setor",
    )
    funcao_setor = models.CharField("Função/cargo", max_length=100, blank=True)
    setor_confirmado = models.BooleanField("Setor confirmado", default=False)
    setor_origem = models.CharField(
        "Origem do setor",
        max_length=20,
        choices=OrigemSetorUsuario.choices,
        blank=True,
    )
    setor_atualizado_em = models.DateTimeField(
        "Setor atualizado em",
        null=True,
        blank=True,
    )
    setor_atualizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tecnicos_setor_atualizados",
        verbose_name="Setor atualizado por",
    )
    ativo = models.BooleanField("Ativo", default=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Técnico"
        verbose_name_plural = "Técnicos"
        ordering = ["nome"]

    @property
    def possui_vinculo_ad(self):
        return bool(
            self.origem_ad
            or self.ad_username
            or self.ad_user_principal_name
            or self.ad_distinguished_name
            or self.ad_sincronizado_em
        )

    def __str__(self):
        return self.nome


class UsuarioSetorImportado(models.Model):
    ativo = models.BooleanField("Ativo", default=True)
    nome = models.CharField("Nome", max_length=150)
    nome_normalizado = models.CharField("Nome normalizado", max_length=160, db_index=True)
    setor = models.ForeignKey(
        Setor,
        on_delete=models.PROTECT,
        related_name="usuarios_importados",
        verbose_name="Setor",
    )
    funcao = models.CharField("Função", max_length=100, blank=True)
    aplicado_em = models.DateTimeField("Aplicado em", null=True, blank=True)
    usuario_vinculado = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="setores_importados",
        verbose_name="Usuário vinculado",
    )
    tecnico_vinculado = models.ForeignKey(
        "Tecnico",
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="setores_importados",
        verbose_name="Técnico vinculado",
    )
    status = models.CharField(
        "Status",
        max_length=20,
        choices=StatusImportacaoSetor.choices,
        default=StatusImportacaoSetor.PENDENTE,
        db_index=True,
    )
    observacao = models.TextField("Observação", blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Usuário/setor importado"
        verbose_name_plural = "Usuários/setores importados"
        ordering = ["nome"]
        indexes = [
            models.Index(fields=["nome_normalizado", "ativo"]),
            models.Index(fields=["status", "ativo"]),
        ]

    def save(self, *args, **kwargs):
        self.nome_normalizado = normalizar_nome_pessoa(self.nome)
        super().save(*args, **kwargs)


class CategoriaAjuda(models.Model):
    titulo = models.CharField("Título", max_length=120)
    slug = models.SlugField("Slug", max_length=140, unique=True)
    descricao = models.TextField("Descrição", blank=True)
    icone = models.CharField("Ícone Bootstrap", max_length=80, default="bi-question-circle")
    ordem = models.PositiveIntegerField("Ordem", default=0)
    ativo = models.BooleanField("Ativo", default=True)
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Categoria de ajuda"
        verbose_name_plural = "Categorias de ajuda"
        ordering = ["ordem", "titulo"]

    def __str__(self):
        return self.titulo

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.titulo)
        super().save(*args, **kwargs)


class PublicoArtigoAjuda(models.TextChoices):
    TODOS = "todos", "Todos"
    GERAL = "geral", "Geral"
    TECNICO = "tecnico", "Técnico"
    FINANCEIRO = "financeiro", "Financeiro"
    ADMIN = "admin", "Admin"


class FormatoArtigoAjuda(models.TextChoices):
    MARKDOWN = "markdown", "Markdown"
    HTML = "html", "HTML"


class ArtigoAjuda(models.Model):
    categoria = models.ForeignKey(
        CategoriaAjuda,
        on_delete=models.PROTECT,
        related_name="artigos",
        verbose_name="Categoria",
    )
    titulo = models.CharField("Título", max_length=180)
    slug = models.SlugField("Slug", max_length=200, unique=True)
    resumo = models.TextField("Resumo", blank=True)
    conteudo = models.TextField("Conteúdo")
    formato = models.CharField(
        "Formato",
        max_length=20,
        choices=FormatoArtigoAjuda.choices,
        default=FormatoArtigoAjuda.HTML,
    )
    tags = models.JSONField("Tags", default=list, blank=True)
    publico_para = models.JSONField("Público-alvo", default=list, blank=True)
    importante = models.BooleanField("Importante", default=False)
    link_rapido = models.BooleanField("Link rápido", default=False)
    tour_url = models.CharField("URL do tour", max_length=255, blank=True)
    artigos_relacionados = models.ManyToManyField(
        "self",
        symmetrical=False,
        blank=True,
        related_name="relacionado_em",
        verbose_name="Artigos relacionados",
    )
    ativo = models.BooleanField("Ativo", default=True)
    criado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="artigos_ajuda_criados",
    )
    atualizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="artigos_ajuda_atualizados",
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Artigo de ajuda"
        verbose_name_plural = "Artigos de ajuda"
        ordering = ["categoria__ordem", "titulo"]

    def __str__(self):
        return self.titulo

    def save(self, *args, **kwargs):
        if not self.slug:
            self.slug = slugify(self.titulo)
        super().save(*args, **kwargs)

    @property
    def tags_lista(self):
        if isinstance(self.tags, list):
            return self.tags
        return []

    @property
    def publico_lista(self):
        if isinstance(self.publico_para, list) and self.publico_para:
            return self.publico_para
        return [PublicoArtigoAjuda.TODOS]


def _help_image_upload_to(instance, filename):
    extensao = Path(filename or "").suffix.lower()
    return f"{timezone.now():%Y/%m}/{uuid.uuid4().hex}{extensao}"


class ImagemAjuda(models.Model):
    artigo = models.ForeignKey(
        ArtigoAjuda,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="imagens",
        verbose_name="Artigo",
    )
    arquivo = models.FileField(
        "Arquivo",
        upload_to=_help_image_upload_to,
        storage=help_images_storage,
    )
    nome_original = models.CharField("Nome original", max_length=255)
    tipo_mime = models.CharField("Tipo MIME", max_length=120, blank=True)
    tamanho_bytes = models.PositiveIntegerField("Tamanho", default=0)
    enviado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="imagens_ajuda_enviadas",
    )
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Imagem de ajuda"
        verbose_name_plural = "Imagens de ajuda"
        ordering = ["-criado_em"]

    def __str__(self):
        return self.nome_original or self.arquivo.name

    def __str__(self):
        return f"{self.nome} - {self.setor}"


# ─────────────────────────────────────────────────────────────────
# CLIENTE
# ─────────────────────────────────────────────────────────────────
class Cliente(models.Model):
    unificado_com = models.ForeignKey(
        "self",
        verbose_name="Cadastro canônico",
        null=True,
        blank=True,
        on_delete=models.PROTECT,
        related_name="aliases_unificados",
        help_text="Cadastro redundante mantido para preservar a identidade histórica.",
    )
    nome = models.CharField("Nome / Razão Social", max_length=200)
    razao_social = models.CharField(
        "Razao social",
        max_length=200,
        blank=True,
    )
    nome_fantasia = models.CharField(
        "Nome fantasia",
        max_length=200,
        blank=True,
    )

    cnpj_cpf = models.CharField(
        "CNPJ / CPF",
        max_length=20,
        blank=True,
        null=True,
        unique=True,
    )

    cidade = models.CharField(
        "Cidade",
        max_length=100,
        blank=True,
        null=True,
    )
    cep = models.CharField(
        "CEP",
        max_length=12,
        blank=True,
    )

    uf = models.CharField(
        "UF",
        max_length=2,
        choices=UF.choices,
        blank=True,
        null=True,
    )
    logradouro = models.CharField(
        "Logradouro",
        max_length=200,
        blank=True,
    )
    numero = models.CharField(
        "Numero",
        max_length=30,
        blank=True,
    )
    bairro = models.CharField(
        "Bairro",
        max_length=100,
        blank=True,
    )
    complemento = models.CharField(
        "Complemento",
        max_length=150,
        blank=True,
    )

    contato = models.CharField(
        "Contato",
        max_length=100,
        blank=True,
        null=True,
    )

    telefone = models.CharField(
        "Telefone",
        max_length=20,
        blank=True,
        null=True,
    )

    email = models.EmailField(
        "E-mail",
        blank=True,
        null=True,
    )

    ativo = models.BooleanField("Ativo", default=True)

    valor_km = models.DecimalField(
        "Valor por KM (R$)",
        max_digits=10,
        decimal_places=2,
        blank=True,
        null=True,
    )
    valor_km_atualizado_em = models.DateTimeField(
        "Valor KM atualizado em",
        blank=True,
        null=True,
    )
    valor_km_atualizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        verbose_name="Valor KM atualizado por",
        blank=True,
        null=True,
        on_delete=models.SET_NULL,
        related_name="clientes_valor_km_atualizados",
    )
    valor_km_observacao = models.TextField("Observacao do valor KM", blank=True)
    valor_km_pendente_api_novo = models.BooleanField(
        "Valor KM pendente desde importacao API",
        default=False,
        db_index=True,
    )

    criado_em = models.DateTimeField(auto_now_add=True)
    api_created_at = models.DateTimeField("Criado na API", blank=True, null=True)
    api_updated_at = models.DateTimeField("Atualizado na API", blank=True, null=True)
    sincronizado_em = models.DateTimeField(
        "Sincronizado em",
        blank=True,
        null=True,
        db_index=True,
    )
    origem_api = models.BooleanField("Origem API", default=False, db_index=True)
    hash_dados_api = models.CharField(
        "Hash dos dados da API",
        max_length=64,
        blank=True,
        db_index=True,
    )

    class Meta:
        verbose_name = "Cliente"
        verbose_name_plural = "Clientes"
        ordering = ["nome"]

    def __str__(self):
        return self.nome_exibicao

    @property
    def nome_exibicao(self):
        return self.nome_fantasia or self.razao_social or self.nome

    @property
    def cidade_uf(self):
        if self.cidade and self.uf:
            return f"{self.cidade}/{self.uf}"
        return self.cidade or self.uf or "-"


class ClienteUnificacao(models.Model):
    """Trilha auditável de identidade externa consolidada em cadastro local."""

    cliente_origem = models.OneToOneField(
        Cliente,
        verbose_name="Cadastro de origem",
        on_delete=models.PROTECT,
        related_name="unificacao_origem",
    )
    cliente_canonico = models.ForeignKey(
        Cliente,
        verbose_name="Cadastro canônico",
        on_delete=models.PROTECT,
        related_name="unificacoes_recebidas",
    )
    documento_api_normalizado = models.CharField(
        "Documento API normalizado",
        max_length=14,
        blank=True,
        null=True,
        unique=True,
    )
    operador = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        null=True,
        blank=True,
        on_delete=models.SET_NULL,
        related_name="unificacoes_clientes_realizadas",
    )
    justificativa = models.TextField()
    dados_origem_antes = models.JSONField(default=dict)
    dados_canonico_antes = models.JSONField(default=dict)
    referencias_antes = models.JSONField(default=dict)
    referencias_transferidas = models.JSONField(default=dict)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["-criado_em", "-pk"]
        verbose_name = "Unificação de cliente"
        verbose_name_plural = "Unificações de clientes"

    def __str__(self):
        return f"Cliente {self.cliente_origem_id} -> {self.cliente_canonico_id}"


class EmpresaGrupoCliente(models.Model):
    empresa_grupo = models.CharField(
        "Empresa do grupo",
        max_length=30,
        choices=EmpresaGrupo.choices,
        unique=True,
    )
    cliente = models.OneToOneField(
        Cliente,
        verbose_name="Cliente canonico",
        on_delete=models.PROTECT,
        related_name="empresa_grupo_canonica",
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Cliente canonico da empresa do grupo"
        verbose_name_plural = "Clientes canonicos das empresas do grupo"
        ordering = ["empresa_grupo"]

    def __str__(self):
        return f"{self.get_empresa_grupo_display()} -> {self.cliente}"


class PaisInternacional(models.Model):
    codigo_iso = models.CharField("Código ISO", max_length=2, primary_key=True)
    nome = models.CharField("País", max_length=100)
    nome_normalizado = models.CharField("País normalizado", max_length=100, db_index=True)
    geoname_id = models.PositiveIntegerField("Identificador GeoNames", unique=True)
    ativo = models.BooleanField(default=True)

    class Meta:
        ordering = ["nome"]
        verbose_name = "País internacional"
        verbose_name_plural = "Países internacionais"

    def __str__(self):
        return self.nome

    def save(self, *args, **kwargs):
        self.nome_normalizado = normalizar_texto_busca(self.nome)
        super().save(*args, **kwargs)


class DivisaoAdministrativaInternacional(models.Model):
    pais = models.ForeignKey(PaisInternacional, on_delete=models.PROTECT, related_name="divisoes")
    codigo = models.CharField("Código da divisão", max_length=24)
    nome = models.CharField("Divisão administrativa", max_length=120)
    nome_normalizado = models.CharField(max_length=120, db_index=True)
    geoname_id = models.PositiveIntegerField("Identificador GeoNames", null=True, blank=True, unique=True)
    sem_divisao_informada = models.BooleanField(default=False)

    class Meta:
        ordering = ["nome"]
        constraints = [
            models.UniqueConstraint(fields=["pais", "codigo"], name="uniq_divisao_geo_pais_codigo"),
        ]
        indexes = [models.Index(fields=["pais", "nome_normalizado"])]
        verbose_name = "Divisão administrativa internacional"
        verbose_name_plural = "Divisões administrativas internacionais"

    def __str__(self):
        return f"{self.nome}, {self.pais.nome}"

    def save(self, *args, **kwargs):
        self.nome_normalizado = normalizar_texto_busca(self.nome)
        super().save(*args, **kwargs)


class CidadeInternacional(models.Model):
    pais = models.ForeignKey(PaisInternacional, on_delete=models.PROTECT, related_name="cidades")
    divisao = models.ForeignKey(
        DivisaoAdministrativaInternacional,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="cidades",
    )
    geoname_id = models.PositiveIntegerField("Identificador GeoNames", unique=True)
    nome = models.CharField("Cidade", max_length=120)
    nome_normalizado = models.CharField(max_length=120, db_index=True)
    latitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    longitude = models.DecimalField(max_digits=10, decimal_places=7, null=True, blank=True)
    ativo = models.BooleanField(default=True)

    class Meta:
        ordering = ["nome", "pk"]
        indexes = [
            models.Index(fields=["pais", "divisao", "nome_normalizado"]),
            models.Index(fields=["ativo", "nome_normalizado"]),
        ]
        verbose_name = "Cidade internacional"
        verbose_name_plural = "Cidades internacionais"

    def __str__(self):
        divisao = self.divisao
        if divisao and not divisao.sem_divisao_informada:
            return f"{self.nome} — {divisao.nome}, {self.pais.nome}"
        return f"{self.nome} — {self.pais.nome}"

    def clean(self):
        super().clean()
        if self.divisao_id and self.divisao.pais_id != self.pais_id:
            raise ValidationError({"divisao": "A divisão administrativa deve pertencer ao país selecionado."})

    def save(self, *args, **kwargs):
        self.nome_normalizado = normalizar_texto_busca(self.nome)
        self.full_clean(exclude=None)
        super().save(*args, **kwargs)


class Municipio(models.Model):
    codigo_ibge = models.CharField("Código IBGE", max_length=7, unique=True)
    nome = models.CharField("Município", max_length=120)
    nome_normalizado = models.CharField("Nome normalizado", max_length=120, db_index=True)
    uf = models.CharField("UF", max_length=2, choices=UF.choices, db_index=True)
    uf_nome = models.CharField("Nome da UF", max_length=80)
    eh_capital = models.BooleanField("É capital", default=False)
    tipo_localidade_padrao = models.CharField(
        "Localidade padrão",
        max_length=16,
        choices=TIPOS_LOCALIDADE_BRASIL,
        default=TipoLocalidade.INTERIOR,
    )
    aliases = models.JSONField("Aliases", default=list, blank=True)
    ativo = models.BooleanField("Ativo", default=True)
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Município"
        verbose_name_plural = "Municípios"
        ordering = ["nome", "uf"]
        indexes = [
            models.Index(fields=["uf", "nome_normalizado"]),
            models.Index(fields=["ativo", "nome_normalizado"]),
        ]

    def __str__(self):
        return f"{self.nome}/{self.uf}"

    def save(self, *args, **kwargs):
        self.nome_normalizado = normalizar_texto_busca(self.nome)
        if self.eh_capital and self.tipo_localidade_padrao == TipoLocalidade.INTERIOR:
            self.tipo_localidade_padrao = TipoLocalidade.CAPITAL
        super().save(*args, **kwargs)

    @property
    def label(self):
        return f"{self.nome}/{self.uf}"


# ─────────────────────────────────────────────────────────────────
# POLÍTICA DE VALORES
# ─────────────────────────────────────────────────────────────────


class PoliticaValor(models.Model):
    class TipoPolitica(models.TextChoices):
        GERAL = "geral", "Geral"
        REFEICAO = "refeicao", "Refeição"
        PASSAGEM = "passagem", "Passagem"
        HOSPEDAGEM = "hospedagem", "Hospedagem"
        KM_DIARIO = "km_diario", "KM diário / Uber / Táxi"
        VALOR_KM = "valor_km", "Valor KM"

    escopo = models.CharField(
        "Escopo",
        max_length=12,
        choices=EscopoPoliticaValor.choices,
        default=EscopoPoliticaValor.GLOBAL,
        db_index=True,
    )
    chave = models.CharField("Chave da política", max_length=80, blank=True, db_index=True)
    tipo_politica = models.CharField(
        "Tipo da política",
        max_length=20,
        choices=TipoPolitica.choices,
        default=TipoPolitica.GERAL,
    )
    tipo_despesa = models.CharField(
        "Tipo de despesa",
        max_length=30,
        choices=TipoDespesa.choices,
        blank=True,
    )
    modalidade_corporativa = models.CharField(
        "Modalidade corporativa",
        max_length=24,
        choices=[("", "Não se aplica"), *ModalidadeSolicitacaoCorporativa.choices[:-1]],
        blank=True,
        db_index=True,
    )
    limite_diarias = models.PositiveSmallIntegerField(
        "Limite de diárias", null=True, blank=True,
        help_text="Deixe em branco quando não houver limite definido.",
    )
    exigir_comprovante = models.BooleanField("Exigir comprovante", default=False)
    exigir_documento_fiscal = models.BooleanField("Exigir documento fiscal", default=False)
    tipo_localidade = models.CharField(
        "Tipo de localidade",
        max_length=16,
        choices=TIPOS_LOCALIDADE_BRASIL,
        blank=True,
    )
    cidade = models.CharField("Cidade", max_length=80, blank=True)
    origem = models.CharField("Origem", max_length=80, blank=True)
    destino = models.CharField("Destino", max_length=80, blank=True)
    descricao = models.CharField("Descrição", max_length=100)
    limite_valor = models.DecimalField(
        "Limite de valor (R$)",
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    valor_km = models.DecimalField(
        "Valor por km (R$)",
        max_digits=6,
        decimal_places=4,
        null=True,
        blank=True,
    )
    vigencia_inicio = models.DateField("Vigência início")
    vigencia_fim = models.DateField("Vigência fim", null=True, blank=True)
    ativo = models.BooleanField("Ativo", default=True)

    class Meta:
        verbose_name = "Política de Valor"
        verbose_name_plural = "Políticas de Valores"
        ordering = ["-vigencia_inicio"]

    def __str__(self):
        chave = f"{self.chave} - " if self.chave else ""
        return f"{chave}{self.descricao} — {self.limite_valor or self.valor_km}"

    def clean(self):
        super().clean()
        if self.vigencia_fim and self.vigencia_fim < self.vigencia_inicio:
            raise ValidationError(
                {"vigencia_fim": "A vigência fim não pode ser anterior à vigência início."}
            )
        if (
            self.escopo == EscopoPoliticaValor.GLOBAL
            and self.pk
            and self.empresas_grupo.exists()
        ):
            raise ValidationError(
                {"escopo": "Políticas globais não devem possuir empresas específicas."}
            )

    @classmethod
    def limite_para(cls, tipo_despesa, data, tipo_localidade=""):
        from relatorios.services.politica_valor_service import resolver_politica_despesa

        politica = resolver_politica_despesa(
            tipo_despesa=tipo_despesa,
            data=data,
            tipo_localidade=tipo_localidade,
        )
        return politica.valor if politica else None

    @classmethod
    def vigente_por_chave(cls, chave, data, empresa_grupo=None):
        empresas_sem_fallback_global = {EmpresaGrupo.CASA_CHICO_DE_PNEUS}
        qs_base = (
            cls.objects.filter(
                chave=chave,
                ativo=True,
                vigencia_inicio__lte=data,
            )
            .filter(
                models.Q(vigencia_fim__isnull=True) | models.Q(vigencia_fim__gte=data)
            )
            .order_by("-vigencia_inicio", "-pk")
        )
        if empresa_grupo:
            politica_empresa = (
                qs_base.filter(
                    escopo=EscopoPoliticaValor.EMPRESAS,
                    empresas_grupo__empresa_grupo=empresa_grupo,
                )
                .distinct()
                .first()
            )
            if politica_empresa:
                return politica_empresa
            if empresa_grupo in empresas_sem_fallback_global:
                return None
        return qs_base.filter(escopo=EscopoPoliticaValor.GLOBAL).first()

    @classmethod
    def valor_km_vigente(cls, data):
        p = (
            cls.objects.filter(
                valor_km__isnull=False,
                escopo=EscopoPoliticaValor.GLOBAL,
                ativo=True,
                vigencia_inicio__lte=data,
            )
            .filter(
                models.Q(vigencia_fim__isnull=True) | models.Q(vigencia_fim__gte=data)
            )
            .order_by("-vigencia_inicio", "-pk")
            .first()
        )
        return p.valor_km if p else Decimal("0.00")


class PoliticaValorEmpresaGrupo(models.Model):
    politica = models.ForeignKey(
        PoliticaValor,
        on_delete=models.CASCADE,
        related_name="empresas_grupo",
        verbose_name="Política",
    )
    empresa_grupo = models.CharField(
        "Empresa do grupo",
        max_length=30,
        choices=EmpresaGrupo.choices,
    )

    class Meta:
        verbose_name = "Empresa específica da política"
        verbose_name_plural = "Empresas específicas da política"
        constraints = [
            models.UniqueConstraint(
                fields=["politica", "empresa_grupo"],
                name="uniq_politica_valor_empresa_grupo",
            )
        ]

    def __str__(self):
        return f"{self.politica} / {self.get_empresa_grupo_display()}"

    def clean(self):
        super().clean()
        if not self.politica:
            return
        from relatorios.services.politica_valor_service import (
            validar_configuracao_politica_empresas,
        )

        validar_configuracao_politica_empresas(
            self.politica,
            [self.empresa_grupo],
        )


# ─────────────────────────────────────────────────────────────────
# RELATÓRIO TÉCNICO
# ─────────────────────────────────────────────────────────────────


class RelatorioTecnico(models.Model):
    # Identificação
    numero = models.CharField(
        "Número",
        max_length=30,
        unique=True,
        null=True,
        blank=True,
    )
    status = models.CharField(
        "Status",
        max_length=30,
        choices=StatusRelatorio.choices,
        default=StatusRelatorio.RASCUNHO,
    )

    # Vínculos
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        related_name="relatorios",
        verbose_name="Cliente",
    )
    tecnico_responsavel = models.ForeignKey(
        Tecnico,
        on_delete=models.PROTECT,
        related_name="relatorios_responsavel",
        verbose_name="Técnico responsável",
    )
    tecnicos_adicionais = models.ManyToManyField(
        Tecnico,
        through="RelatorioTecnicoEquipe",
        related_name="relatorios_equipe",
        blank=True,
        verbose_name="Equipe adicional",
    )
    tecnico_reembolso = models.ForeignKey(
        Tecnico,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="relatorios_reembolso",
        verbose_name="Técnico reembolsado",
    )

    # Atendimento
    municipio_atendimento = models.ForeignKey(
        Municipio,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="relatorios_atendimento",
        verbose_name="Município de atendimento",
    )
    cidade_internacional_atendimento = models.ForeignKey(
        "CidadeInternacional",
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="relatorios_atendimento",
        verbose_name="Cidade internacional de atendimento",
    )
    cidade_atendimento_normalizada = models.CharField(
        "Cidade normalizada",
        max_length=200,
        blank=True,
    )
    uf_atendimento_normalizada = models.CharField(
        "UF normalizada",
        max_length=2,
        blank=True,
    )
    tipo_localidade_calculada = models.CharField(
        "Localidade calculada",
        max_length=16,
        choices=TipoLocalidade.choices,
        blank=True,
    )
    localidade_override = models.BooleanField("Localidade alterada manualmente", default=False)
    motivo_override_localidade = models.TextField("Motivo da alteração de localidade", blank=True)
    cidade_atendimento = models.CharField("Cidade de atendimento", max_length=360)
    uf_atendimento = models.CharField(
        "UF",
        max_length=2,
        choices=UF.choices,
        default=UF.PR,
    )
    tipo_localidade = models.CharField(
        "Tipo de localidade",
        max_length=16,
        choices=TipoLocalidade.choices,
        default=TipoLocalidade.INTERIOR,
    )
    data_inicio = models.DateField("Data início")
    data_fim = models.DateField("Data fim")
    motivo = models.TextField("Motivo / Descrição do serviço")

    # Centro de custo único para todo o relatório (movido de ItemDespesa)
    centro_custo = models.CharField(
        "Centro de custo / Classificação",
        max_length=100,
        blank=True,
        help_text="Aplicado a todos os itens deste relatório.",
    )

    tipo_relatorio = models.CharField(
        "Tipo de relatorio",
        max_length=20,
        choices=TipoRelatorio.choices,
        default=TipoRelatorio.OPERACIONAL,
    )
    tipo_reembolso = models.CharField(
        "Tipo de reembolso",
        max_length=20,
        choices=TipoReembolso.choices,
        default=TipoReembolso.REEMBOLSAVEL,
    )
    empresa_grupo = models.CharField(
        "Empresa do grupo",
        max_length=30,
        choices=EmpresaGrupo.choices,
        blank=True,
    )

    # Financeiro
    valor_adiantamento = models.DecimalField(
        "Adiantamento recebido (R$)",
        max_digits=10,
        decimal_places=2,
        blank=True,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    km_excedente_interno = models.DecimalField(
        "KM excedente / deslocamento interno",
        max_digits=8,
        decimal_places=2,
        blank=True,
        default=Decimal("0.00"),
        validators=[MinValueValidator(Decimal("0.00"))],
    )
    observacao_km_excedente = models.CharField(
        "Observação do KM excedente",
        max_length=255,
        blank=True,
    )

    observacoes = models.TextField("Observações gerais", blank=True)
    motivo_rejeicao = models.TextField("Justificativa financeira", blank=True)
    aprovado_em = models.DateTimeField("Aprovado em", null=True, blank=True)
    aprovado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="relatorios_aprovados",
        verbose_name="Aprovado por",
    )
    criado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="relatorios_criados",
        verbose_name="Criado por",
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Relatório Técnico"
        verbose_name_plural = "Relatórios Técnicos"
        ordering = ["-data_inicio", "-criado_em"]
        constraints = [
            models.CheckConstraint(
                condition=Q(municipio_atendimento__isnull=True) | Q(cidade_internacional_atendimento__isnull=True),
                name="relatorio_uma_cidade_atendimento",
            ),
        ]
        indexes = [
            models.Index(fields=["status", "data_inicio"]),
            models.Index(fields=["data_inicio", "data_fim"]),
            models.Index(fields=["criado_em"]),
        ]

    def __str__(self):
        return f"{self.identificador} — {self.cliente}"

    def sincronizar_municipio_atendimento(self):
        if self.cidade_internacional_atendimento_id:
            internacional = self.cidade_internacional_atendimento
            self.municipio_atendimento = None
            self.cidade_atendimento = str(internacional)
            self.uf_atendimento = ""
            self.cidade_atendimento_normalizada = internacional.nome_normalizado
            self.uf_atendimento_normalizada = ""
            self.tipo_localidade = TipoLocalidade.INTERNACIONAL
            self.tipo_localidade_calculada = TipoLocalidade.INTERNACIONAL
            return
        municipio = self.municipio_atendimento
        if not municipio:
            self.cidade_atendimento_normalizada = normalizar_texto_busca(self.cidade_atendimento)
            self.uf_atendimento_normalizada = self.uf_atendimento or ""
            self.tipo_localidade_calculada = self.tipo_localidade or ""
            return
        self.cidade_atendimento = municipio.nome
        self.uf_atendimento = municipio.uf
        self.cidade_atendimento_normalizada = municipio.nome_normalizado
        self.uf_atendimento_normalizada = municipio.uf
        self.tipo_localidade_calculada = municipio.tipo_localidade_padrao
        if not self.localidade_override:
            self.tipo_localidade = municipio.tipo_localidade_padrao

    @property
    def tipo_localidade_efetiva(self):
        if self.cidade_internacional_atendimento_id:
            return TipoLocalidade.INTERNACIONAL
        if self.localidade_override and self.tipo_localidade:
            return self.tipo_localidade
        if self.municipio_atendimento_id:
            return self.municipio_atendimento.tipo_localidade_padrao
        return self.tipo_localidade

    @property
    def cidade_politica(self):
        if self.cidade_internacional_atendimento_id:
            return self.cidade_internacional_atendimento.nome
        if self.municipio_atendimento_id:
            return self.municipio_atendimento.nome
        return self.cidade_atendimento

    @property
    def uf_politica(self):
        if self.cidade_internacional_atendimento_id:
            return ""
        if self.municipio_atendimento_id:
            return self.municipio_atendimento.uf
        return self.uf_atendimento

    @property
    def tem_localidade_internacional(self):
        if self.cidade_internacional_atendimento_id:
            return True
        if not self.pk:
            return False
        cached = getattr(self, "_tem_localidade_internacional", None)
        if cached is None:
            prefetched = getattr(self, "_prefetched_objects_cache", {})
            if "cidades_atendimento" in prefetched:
                cached = any(
                    cidade.cidade_internacional_id
                    for cidade in prefetched["cidades_atendimento"]
                )
            else:
                cached = self.cidades_atendimento.filter(cidade_internacional__isnull=False).exists()
            self._tem_localidade_internacional = cached
        return cached

    def save(self, *args, **kwargs):
        self.sincronizar_municipio_atendimento()
        super().save(*args, **kwargs)

    @property
    def identificador(self):
        return self.numero or f"Rascunho #{self.pk or 'novo'}"

    def clientes_relacionados(self):
        clientes = Cliente.objects.filter(relatorios_cliente__relatorio=self).order_by(
            "relatorios_cliente__ordem",
            "nome",
        )
        if clientes.exists():
            return clientes
        if self.cliente_id:
            return Cliente.objects.filter(pk=self.cliente_id)
        return Cliente.objects.none()

    def tem_multiplos_clientes(self):
        return self.clientes_relacionados().count() > 1

    def clientes_exibicao(self):
        prefetched = getattr(self, "_prefetched_objects_cache", {})
        if "clientes_vinculados" in prefetched:
            vinculos = sorted(
                prefetched["clientes_vinculados"],
                key=lambda vinculo: (vinculo.ordem, vinculo.cliente.nome),
            )
        else:
            vinculos = list(
                self.clientes_vinculados.select_related("cliente").order_by(
                    "ordem", "cliente__nome"
                )
            )
        clientes = [vinculo.cliente for vinculo in vinculos]
        if not clientes and self.cliente_id:
            clientes = [self.cliente]
        return clientes

    def cliente_principal_exibicao(self):
        clientes = self.clientes_exibicao()
        return clientes[0] if clientes else None

    def clientes_secundarios_exibicao(self):
        return self.clientes_exibicao()[1:]

    def clientes_total_exibicao(self):
        return len(self.clientes_exibicao())

    def tecnicos_exibicao(self):
        tecnicos = []
        vistos = set()
        if self.tecnico_responsavel_id:
            tecnicos.append(self.tecnico_responsavel)
            vistos.add(self.tecnico_responsavel_id)
        prefetched = getattr(self, "_prefetched_objects_cache", {})
        if "equipe" in prefetched:
            equipe = sorted(
                prefetched["equipe"],
                key=lambda membro: membro.tecnico.nome,
            )
        else:
            equipe = self.equipe.select_related("tecnico").order_by("tecnico__nome")
        for membro in equipe:
            if membro.tecnico_id in vistos:
                continue
            vistos.add(membro.tecnico_id)
            tecnicos.append(membro.tecnico)
        return tecnicos

    def tecnicos_envolvidos_ids(self):
        ids = []
        if self.tecnico_responsavel_id:
            ids.append(self.tecnico_responsavel_id)
        if self.pk:
            ids.extend(self.equipe.values_list("tecnico_id", flat=True))
        return set(ids)

    def tecnico_reembolso_exibicao(self):
        if self.tecnico_reembolso_id:
            return self.tecnico_reembolso
        tecnicos = self.tecnicos_exibicao()
        return tecnicos[0] if len(tecnicos) == 1 else None

    def tecnico_principal_exibicao(self):
        tecnicos = self.tecnicos_exibicao()
        return tecnicos[0] if tecnicos else None

    def tecnicos_secundarios_exibicao(self):
        return self.tecnicos_exibicao()[1:]

    def tecnicos_total_exibicao(self):
        return len(self.tecnicos_exibicao())

    def cidades_exibicao(self):
        prefetched = getattr(self, "_prefetched_objects_cache", {})
        if "cidades_atendimento" in prefetched:
            cidades = sorted(
                prefetched["cidades_atendimento"],
                key=lambda cidade: (cidade.ordem, cidade.pk or 0),
            )
        else:
            cidades = list(
                self.cidades_atendimento.select_related(
                    "municipio",
                    "cidade_internacional__pais",
                    "cidade_internacional__divisao",
                ).order_by("ordem", "pk")
            )
        if not cidades and (self.cidade_atendimento or self.uf_atendimento):
            if self.cidade_internacional_atendimento_id:
                return [
                    _CidadeAtendimentoLegada(
                        cidade=str(self.cidade_internacional_atendimento),
                        tipo_localidade=TipoLocalidade.INTERNACIONAL,
                        tipo_localidade_label=TipoLocalidade.INTERNACIONAL.label,
                    )
                ]
            cidades = [
                _CidadeAtendimentoLegada(
                    cidade=self.cidade_atendimento,
                    uf=self.uf_atendimento,
                    tipo_localidade=self.tipo_localidade_efetiva,
                    tipo_localidade_label=self.get_tipo_localidade_display(),
                )
            ]
        return cidades

    def cidade_principal_exibicao(self):
        cidades = self.cidades_exibicao()
        return cidades[0] if cidades else None

    def cidades_secundarias_exibicao(self):
        return self.cidades_exibicao()[1:]

    def cidades_total_exibicao(self):
        return len(self.cidades_exibicao())

    # ── Financeiro ──────────────────────────────────────────────

    @property
    def total_despesas_tecnico(self):
        prefetched = getattr(self, "_prefetched_objects_cache", {})
        if "despesas" in prefetched:
            total = sum(
                (despesa.valor for despesa in prefetched["despesas"] if despesa.quem_pagou == QuemPagou.TECNICO),
                Decimal("0.00"),
            )
            return _valor_monetario(total)
        total = self.despesas.filter(quem_pagou=QuemPagou.TECNICO).aggregate(
            t=models.Sum("valor")
        )["t"] or Decimal("0.00")
        return _valor_monetario(total)

    @property
    def total_despesas_empresa(self):
        prefetched = getattr(self, "_prefetched_objects_cache", {})
        if "despesas" in prefetched:
            total = sum(
                (despesa.valor for despesa in prefetched["despesas"] if despesa.quem_pagou == QuemPagou.EMPRESA),
                Decimal("0.00"),
            )
            return _valor_monetario(total)
        total = self.despesas.filter(quem_pagou=QuemPagou.EMPRESA).aggregate(
            t=models.Sum("valor")
        )["t"] or Decimal("0.00")
        return _valor_monetario(total)

    @property
    def total_despesas_itens(self):
        return _valor_monetario(
            self.total_despesas_tecnico + self.total_despesas_empresa
        )

    @property
    def total_km(self):
        total = Decimal("0.00")
        for trecho in self.trechos.all():
            calculos = list(trecho.rateios.all())
            if calculos and self.status in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
                total += sum(
                    (calculo.valor_calculado for calculo in calculos),
                    Decimal("0.00"),
                )
            else:
                total += trecho.valor_calculado_clientes
        total += self.total_km_excedente
        return _valor_monetario(total)

    @property
    def total_km_reembolso_tecnico(self):
        total = Decimal("0.00")
        for trecho in self.trechos.all():
            if trecho.rejeitado or trecho.status_financeiro == StatusFinanceiroItem.REJEITADO:
                continue
            total += trecho.valor_reembolso_tecnico
        total += self.total_km_excedente_reembolso_tecnico
        return _valor_monetario(total)

    @property
    def total_km_reembolso_tecnico_solicitado(self):
        total = sum(
            (trecho.valor_reembolso_tecnico_solicitado for trecho in self.trechos.all()),
            Decimal("0.00"),
        )
        total += self.total_km_excedente_reembolso_tecnico
        return _valor_monetario(total)

    @property
    def total_km_excesso_reducao_clientes(self):
        return _valor_monetario(self.total_km - self.total_km_reembolso_tecnico)

    def rateio_km_excedente_clientes(self):
        km_total = self.km_excedente_interno or Decimal("0.00")
        clientes = list(self.clientes_exibicao())
        if km_total <= 0 or not clientes:
            return []
        from relatorios.services.km_financeiro_service import ratear_km_trecho

        linhas = []
        valor_reembolso = valor_km_control_sul()
        for parcela in ratear_km_trecho(km_total, clientes):
            valor_calculado = parcela["valor_calculado"]
            valor_reembolso_tecnico = parcela["valor_reembolso_tecnico"]
            excesso_reducao = _valor_monetario(
                valor_calculado - valor_reembolso_tecnico
            )
            tipo_diferenca = "NEUTRO"
            if excesso_reducao > 0:
                tipo_diferenca = "EXCESSO"
            elif excesso_reducao < 0:
                tipo_diferenca = "REDUCAO"
            linhas.append(
                {
                    "cliente": parcela["cliente"],
                    "km": parcela["km_cliente"],
                    "valor_km": parcela["valor_km"],
                    "valor_km_cliente_contratual": parcela["valor_km"],
                    "valor_calculado": valor_calculado,
                    "valor_cobranca_cliente": valor_calculado,
                    "valor_km_control_sul": valor_reembolso,
                    "valor_km_reembolso_tecnico": valor_reembolso,
                    "valor_reembolso_tecnico": valor_reembolso_tecnico,
                    "excesso_reducao": excesso_reducao,
                    "diferenca": excesso_reducao,
                    "tipo_diferenca": tipo_diferenca,
                }
            )
        return linhas

    @property
    def total_km_excedente(self):
        return _valor_monetario(
            sum(
                (linha["valor_calculado"] for linha in self.rateio_km_excedente_clientes()),
                Decimal("0.00"),
            )
        )

    @property
    def total_km_excedente_reembolso_tecnico(self):
        return _valor_monetario(
            sum(
                (linha["valor_reembolso_tecnico"] for linha in self.rateio_km_excedente_clientes()),
                Decimal("0.00"),
            )
        )

    @property
    def total_despesas(self):
        return _valor_monetario(
            self.total_despesas_tecnico
            + self.total_despesas_empresa
            + self.total_km_reembolso_tecnico_solicitado
        )

    @property
    def total_solicitado(self):
        return self.total_despesas

    @property
    def total_aprovado_despesas(self):
        total = sum(
            (despesa.valor_final for despesa in self.despesas.all()),
            Decimal("0.00"),
        )
        return _valor_monetario(total)

    @property
    def total_despesas_reembolsaveis(self):
        total = sum(
            (
                despesa.valor_final
                for despesa in self.despesas.all()
                if despesa.quem_pagou == QuemPagou.TECNICO
            ),
            Decimal("0.00"),
        )
        return _valor_monetario(total)

    @property
    def total_aprovado_km(self):
        return self.total_km_reembolso_tecnico

    @property
    def valor_km_ressarcir(self):
        return self.total_km_reembolso_tecnico

    @property
    def valor_km_cobrar_cliente(self):
        return self.total_km

    @property
    def total_aprovado(self):
        return _valor_monetario(self.total_aprovado_despesas + self.total_aprovado_km)

    @property
    def diferenca_removida(self):
        total = Decimal("0.00")
        for despesa in self.despesas.all():
            total += max(
                _valor_monetario(despesa.valor) - _valor_monetario(despesa.valor_final),
                Decimal("0.00"),
            )
        for trecho in self.trechos.all():
            if trecho.rejeitado or trecho.status_financeiro == StatusFinanceiroItem.REJEITADO:
                total += trecho.valor_reembolso_tecnico_solicitado
        return _valor_monetario(total)

    @property
    def valor_removido_reembolso(self):
        return self.diferenca_removida

    @property
    def tem_politica_aplicada_automaticamente(self):
        return any(
            despesa.politica_aplicada_automaticamente
            for despesa in self.despesas.all()
        )

    @property
    def total_a_reembolsar(self):
        return _valor_monetario(
            self.total_despesas_reembolsaveis
            + self.valor_km_ressarcir
            - self.valor_adiantamento
        )

    @property
    def saldo(self):
        return _valor_monetario(
            self.total_despesas_tecnico + self.total_km_reembolso_tecnico - self.valor_adiantamento
        )

    @property
    def saldo_aprovado(self):
        return self.total_a_reembolsar

    @property
    def total_km_percorrido(self):
        prefetched = getattr(self, "_prefetched_objects_cache", {})
        if "trechos" in prefetched:
            total = sum((trecho.km for trecho in prefetched["trechos"]), Decimal("0.00"))
        else:
            total = self.trechos.aggregate(t=models.Sum("km"))["t"] or Decimal("0.00")
        return total + (self.km_excedente_interno or Decimal("0.00"))

    @property
    def status_badge_cor(self):
        return {
            StatusRelatorio.RASCUNHO: "secondary",
            StatusRelatorio.CONFERENCIA: "warning",
            StatusRelatorio.AJUSTE: "orange",
            StatusRelatorio.APROVADO: "success",
            StatusRelatorio.REJEITADO: "danger",
        }.get(self.status, "secondary")

    @property
    def tipo_reembolso_badge_cor(self):
        return {
            TipoReembolso.REEMBOLSAVEL: "success",
            TipoReembolso.NAO_REEMBOLSAVEL: "secondary",
        }.get(self.tipo_reembolso, "secondary")

    def clean(self):
        erros = {}
        if self.data_fim and self.data_inicio:
            if self.data_fim < self.data_inicio:
                erros["data_fim"] = "Data fim não pode ser anterior à data início."
        hoje = timezone.localdate()
        if self.data_inicio and self.data_inicio > hoje:
            erros["data_inicio"] = "Data início não pode ser futura."
        if self.data_fim and self.data_fim > hoje:
            erros["data_fim"] = "Data fim não pode ser futura."

        if self.km_excedente_interno is not None and self.km_excedente_interno < 0:
            erros["km_excedente_interno"] = "KM excedente nao pode ser negativo."

        if erros:
            raise ValidationError(erros)

    def pode_enviar(self):
        erros = []
        if (
            not self.despesas.exists()
            and not self.trechos.exists()
            and (self.km_excedente_interno or Decimal("0.00")) <= 0
        ):
            erros.append("Adicione pelo menos uma despesa ou trecho de KM.")
        return erros


class RelatorioAutoSave(models.Model):
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="autosaves_relatorios",
    )
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="autosaves",
        null=True,
        blank=True,
    )
    chave = models.CharField(max_length=80, db_index=True)
    payload = models.JSONField(default=dict, blank=True)
    arquivos = models.JSONField(default=list, blank=True)
    pagina = models.CharField(max_length=500, blank=True)
    user_agent = models.CharField(max_length=500, blank=True)
    campos_count = models.PositiveIntegerField(default=0)
    despesas_count = models.PositiveIntegerField(default=0)
    trechos_count = models.PositiveIntegerField(default=0)
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "AutoSave de relatorio"
        verbose_name_plural = "AutoSaves de relatorios"
        unique_together = [("usuario", "chave")]
        indexes = [
            models.Index(fields=["usuario", "chave"], name="relatorios__usuario_02e670_idx"),
            models.Index(fields=["relatorio", "atualizado_em"], name="relatorios__relator_9ad763_idx"),
        ]

    def __str__(self):
        destino = self.relatorio_id or self.chave
        return f"AutoSave {destino} - {self.usuario}"


class HistoricoRelatorio(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="historicos",
    )
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="historicos_relatorios",
    )
    acao = models.CharField("Ação", max_length=100)
    tipo_evento = models.CharField(
        "Tipo de evento",
        max_length=30,
        choices=TipoEventoHistorico.choices,
        default=TipoEventoHistorico.CRIADO,
        db_index=True,
    )
    descricao = models.TextField("Descrição", blank=True)
    created_at = models.DateTimeField("Criado em", auto_now_add=True)
    data_hora = models.DateTimeField("Data/hora", auto_now_add=True, db_index=True)
    dados_json = models.JSONField("Dados JSON", default=dict, blank=True)

    class Meta:
        verbose_name = "Histórico do Relatório"
        verbose_name_plural = "Históricos dos Relatórios"
        ordering = ["-data_hora", "-created_at"]

    def __str__(self):
        return f"{self.relatorio.numero} — {self.acao}"

    @property
    def badge_cor(self):
        return {
            TipoEventoHistorico.CRIADO: "secondary",
            TipoEventoHistorico.ENVIADO: "warning",
            TipoEventoHistorico.AJUSTE_SOLICITADO: "orange",
            TipoEventoHistorico.REENVIADO: "warning",
            TipoEventoHistorico.APROVADO: "success",
            TipoEventoHistorico.REJEITADO: "danger",
            TipoEventoHistorico.REABERTO: "warning",
            TipoEventoHistorico.ITEM_REJEITADO: "danger",
            TipoEventoHistorico.ITEM_REATIVADO: "primary",
            TipoEventoHistorico.VALOR_ALTERADO: "info",
            TipoEventoHistorico.EMAIL_ENVIADO: "success",
            TipoEventoHistorico.EMAIL_FALHA: "danger",
        }.get(self.tipo_evento, "secondary")


class EmailLog(models.Model):
    tipo = models.CharField("Tipo", max_length=80, db_index=True)
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="emails_log",
    )
    destinatarios = models.JSONField("Destinatários", default=list, blank=True)
    assunto = models.CharField("Assunto", max_length=255)
    corpo = models.TextField("Corpo", blank=True)
    status = models.CharField(
        "Status",
        max_length=20,
        choices=StatusEmailLog.choices,
        default=StatusEmailLog.PENDENTE,
        db_index=True,
    )
    tentativas = models.PositiveIntegerField("Tentativas", default=0)
    ultimo_erro = models.TextField("Último erro", blank=True)
    criado_em = models.DateTimeField("Criado em", auto_now_add=True)
    enviado_em = models.DateTimeField("Enviado em", null=True, blank=True)
    reenviado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="emails_reenviados",
        verbose_name="Reenviado por",
    )
    ultimo_reenvio_em = models.DateTimeField("Último reenvio em", null=True, blank=True)
    atualizado_em = models.DateTimeField("Atualizado em", auto_now=True)

    class Meta:
        verbose_name = "Log de e-mail"
        verbose_name_plural = "Logs de e-mail"
        ordering = ["-criado_em"]
        indexes = [
            models.Index(fields=["status", "tipo"]),
            models.Index(fields=["relatorio", "tipo"]),
        ]

    def __str__(self):
        return f"{self.tipo} - {self.get_status_display()}"


def registrar_historico(relatorio, usuario, acao, descricao, dados_json=None):
    from .services.historico_service import registrar_evento

    return registrar_evento(
        relatorio=relatorio,
        usuario=usuario,
        tipo_evento=acao,
        descricao=descricao,
        dados_json=dados_json,
    )


class SequencialRelatorio(models.Model):
    chave = models.CharField("Chave", max_length=50, unique=True)
    proximo_numero = models.PositiveIntegerField("Próximo número", default=1)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Sequencial de Relatório"
        verbose_name_plural = "Sequenciais de Relatórios"

    def __str__(self):
        return f"{self.chave}: {self.proximo_numero}"


class RelatorioSnapshotFinanceiro(models.Model):
    relatorio = models.OneToOneField(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="snapshot_financeiro",
    )
    schema_version = models.PositiveSmallIntegerField(default=1)
    numero = models.CharField(max_length=30, db_index=True)
    status = models.CharField(max_length=30, choices=StatusRelatorio.choices)
    total_solicitado = models.DecimalField(max_digits=12, decimal_places=2)
    total_aprovado = models.DecimalField(max_digits=12, decimal_places=2)
    diferenca_removida = models.DecimalField(max_digits=12, decimal_places=2)
    payload = models.JSONField(default=dict, blank=True)
    checksum = models.CharField(max_length=64, unique=True)
    finalizado_em = models.DateTimeField()
    finalizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="snapshots_financeiros_finalizados",
    )
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Snapshot financeiro do relatorio"
        verbose_name_plural = "Snapshots financeiros dos relatorios"
        ordering = ["-finalizado_em"]
        indexes = [
            models.Index(fields=["status", "finalizado_em"]),
        ]

    def __str__(self):
        return f"Snapshot {self.numero} ({self.get_status_display()})"

    def save(self, *args, **kwargs):
        if self.pk and not getattr(self, "_permitir_atualizacao_snapshot", False):
            raise ValidationError("Snapshot financeiro e imutavel.")
        super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Snapshot financeiro nao pode ser excluido.")


class RelatorioSnapshotFinanceiroVersao(models.Model):
    """Append-only copy of each final financial decision."""

    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.PROTECT,
        related_name="snapshots_financeiros_versoes",
    )
    versao = models.PositiveIntegerField()
    schema_version = models.PositiveSmallIntegerField(default=1)
    numero = models.CharField(max_length=30, db_index=True)
    status = models.CharField(max_length=30, choices=StatusRelatorio.choices)
    total_solicitado = models.DecimalField(max_digits=12, decimal_places=2)
    total_aprovado = models.DecimalField(max_digits=12, decimal_places=2)
    diferenca_removida = models.DecimalField(max_digits=12, decimal_places=2)
    payload = models.JSONField(default=dict)
    checksum = models.CharField(max_length=64)
    finalizado_em = models.DateTimeField()
    finalizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="snapshots_financeiros_versoes_finalizados",
    )
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        ordering = ["relatorio_id", "versao"]
        constraints = [
            models.UniqueConstraint(
                fields=["relatorio", "versao"],
                name="uniq_rv_snapshot_financeiro_version",
            )
        ]
        indexes = [
            models.Index(fields=["status", "finalizado_em"]),
        ]

    def save(self, *args, **kwargs):
        if self.pk:
            raise ValidationError("Versoes de snapshot financeiro sao imutaveis.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Versoes de snapshot financeiro nao podem ser excluidas.")


class TarefaFinalizacaoRelatorio(models.Model):
    class Status(models.TextChoices):
        PENDENTE = "pending", "Pendente"
        PROCESSANDO = "processing", "Processando documentos"
        NOTIFICANDO = "notifying", "Notificacao em andamento"
        ENVIADO = "sent", "Concluido"
        FALHOU = "failed", "Falha"
        INCERTO = "uncertain", "Envio incerto"

    idempotency_key = models.UUIDField(default=uuid.uuid4, unique=True, editable=False)
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.PROTECT,
        related_name="tarefas_finalizacao",
    )
    snapshot = models.ForeignKey(
        RelatorioSnapshotFinanceiroVersao,
        on_delete=models.PROTECT,
        related_name="tarefas_finalizacao",
    )
    status = models.CharField(max_length=16, choices=Status.choices, default=Status.PENDENTE, db_index=True)
    tentativas_documentos = models.PositiveSmallIntegerField(default=0)
    max_tentativas_documentos = models.PositiveSmallIntegerField(default=5)
    disponivel_em = models.DateTimeField(default=timezone.now, db_index=True)
    reservado_em = models.DateTimeField(null=True, blank=True, db_index=True)
    worker_id = models.CharField(max_length=120, blank=True)
    pdf_interno = models.FileField(
        upload_to="finalizacoes_relatorios/%Y/%m/",
        storage=anexos_storage,
        blank=True,
    )
    zip_clientes = models.FileField(
        upload_to="finalizacoes_relatorios/%Y/%m/",
        storage=anexos_storage,
        blank=True,
    )
    documentos_iniciados_em = models.DateTimeField(null=True, blank=True)
    documentos_gerados_em = models.DateTimeField(null=True, blank=True)
    notificacao_iniciada_em = models.DateTimeField(null=True, blank=True)
    notificacao_enviada_em = models.DateTimeField(null=True, blank=True)
    ultimo_erro = models.TextField(blank=True)
    solicitado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="tarefas_finalizacao_solicitadas",
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        ordering = ["criado_em", "pk"]
        constraints = [
            models.UniqueConstraint(fields=["snapshot"], name="uniq_rv_finalizacao_snapshot")
        ]
        indexes = [
            models.Index(fields=["status", "disponivel_em"], name="rv_final_job_ready_idx"),
        ]
        permissions = [
            ("reprocess_finalizacaorelatorio", "Pode reprocessar documentos de finalizacao de relatorio"),
        ]

    def __str__(self):
        return f"Finalizacao #{self.relatorio_id} v{self.snapshot.versao} ({self.get_status_display()})"


class OrigemRelatorioLegado(models.TextChoices):
    LEGADO_PLANILHA = "legado_planilha", "Planilha antiga"


class RelatorioLegado(models.Model):
    origem = models.CharField(
        "Origem",
        max_length=30,
        choices=OrigemRelatorioLegado.choices,
        default=OrigemRelatorioLegado.LEGADO_PLANILHA,
        db_index=True,
    )
    is_legado = models.BooleanField("Legado", default=True, db_index=True)
    is_historico_frio = models.BooleanField("Histórico frio", default=True, db_index=True)
    numero_original_legado = models.CharField("Número original", max_length=40, db_index=True)
    arquivo_origem_legado = models.CharField("Arquivo de origem", max_length=255, blank=True)
    linha_origem_legado = models.PositiveIntegerField("Linha de origem", null=True, blank=True)
    importado_em = models.DateTimeField("Importado em", auto_now_add=True)
    importado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="relatorios_legados_importados",
        verbose_name="Importado por",
    )
    observacao_legado = models.TextField("Observação legado", blank=True)
    dados_legado_json = models.JSONField("Dados brutos do legado", default=dict, blank=True)
    escritorio = models.CharField("Escritório", max_length=120, blank=True)
    cliente_nome = models.CharField("Cliente legado", max_length=255, blank=True)
    cliente_vinculado = models.ForeignKey(
        Cliente,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="relatorios_legados",
        verbose_name="Cliente vinculado",
    )
    tecnico_nome = models.CharField("Técnico legado", max_length=180, blank=True)
    tecnico_nome_normalizado = models.CharField("Técnico normalizado", max_length=200, blank=True, db_index=True)
    tecnico_vinculado = models.ForeignKey(
        Tecnico,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="relatorios_legados",
        verbose_name="Técnico vinculado",
    )
    cidade = models.CharField("Cidade", max_length=160, blank=True)
    uf = models.CharField("UF", max_length=2, blank=True)
    tipo_localidade = models.CharField("Localidade", max_length=20, blank=True)
    colaboradores = models.JSONField("Colaboradores", default=list, blank=True)
    diarias = models.JSONField("Diárias", default=list, blank=True)
    periodos = models.JSONField("Períodos", default=list, blank=True)
    data_texto = models.CharField("Data/período original", max_length=120, blank=True)
    data_inicio = models.DateField("Data início", null=True, blank=True)
    data_fim = models.DateField("Data fim", null=True, blank=True)
    motivo = models.TextField("Motivo", blank=True)
    gasto = models.CharField("Gasto", max_length=80, blank=True)
    reembolso = models.CharField("Reembolso", max_length=40, blank=True)
    valor_adiantamento = models.DecimalField("Adiantamento", max_digits=12, decimal_places=2, null=True, blank=True)
    total_despesas = models.DecimalField("Total despesas", max_digits=12, decimal_places=2, default=Decimal("0.00"))
    total_km = models.DecimalField("Total KM", max_digits=12, decimal_places=2, null=True, blank=True)
    valor_km = models.DecimalField("Valor/KM", max_digits=10, decimal_places=2, null=True, blank=True)
    total_km_valor = models.DecimalField("Total KM valor", max_digits=12, decimal_places=2, null=True, blank=True)
    total_geral = models.DecimalField("Total geral", max_digits=12, decimal_places=2, default=Decimal("0.00"))
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Relatório legado"
        verbose_name_plural = "Relatórios legados"
        ordering = ["-data_inicio", "-numero_original_legado"]
        constraints = [
            models.UniqueConstraint(fields=["origem", "numero_original_legado"], name="uniq_relatorio_legado_origem_numero")
        ]
        indexes = [
            models.Index(fields=["origem", "numero_original_legado"]),
            models.Index(fields=["data_inicio"]),
            models.Index(fields=["cliente_nome"]),
            models.Index(fields=["tecnico_nome_normalizado"]),
        ]

    def __str__(self):
        return f"Legado #{self.numero_original_legado} - {self.cliente_nome or 'sem cliente'}"

    @property
    def periodo_exibicao(self):
        if self.data_inicio and self.data_fim and self.data_inicio != self.data_fim:
            return f"{self.data_inicio:%d/%m/%Y} a {self.data_fim:%d/%m/%Y}"
        if self.data_inicio:
            return f"{self.data_inicio:%d/%m/%Y}"
        return self.data_texto

    @property
    def cidade_exibicao(self):
        if self.uf and self.cidade:
            return f"{self.uf} - {self.cidade}"
        return self.cidade or self.uf

    @property
    def tem_km(self):
        return bool((self.total_km and self.total_km > 0) or (self.total_km_valor and self.total_km_valor > 0))


class DespesaLegada(models.Model):
    relatorio = models.ForeignKey(
        RelatorioLegado,
        on_delete=models.CASCADE,
        related_name="despesas",
        verbose_name="Relatório legado",
    )
    ordem = models.PositiveIntegerField("Ordem", default=0)
    data = models.DateField("Data", null=True, blank=True)
    data_original = models.CharField("Data original", max_length=80, blank=True)
    documento = models.CharField("Documento", max_length=120, blank=True)
    descricao = models.CharField("Descrição", max_length=255, blank=True)
    tipo_codigo = models.CharField("Tipo código", max_length=20, blank=True)
    tipo_descricao = models.CharField("Tipo", max_length=80, blank=True)
    quantidade = models.DecimalField("Quantidade", max_digits=12, decimal_places=2, null=True, blank=True)
    valor = models.DecimalField("Valor", max_digits=12, decimal_places=2, default=Decimal("0.00"))
    dados_legado_json = models.JSONField("Dados brutos", default=dict, blank=True)

    class Meta:
        verbose_name = "Despesa legada"
        verbose_name_plural = "Despesas legadas"
        ordering = ["relatorio", "ordem"]
        indexes = [models.Index(fields=["relatorio", "ordem"])]

    def __str__(self):
        return f"{self.relatorio_id} #{self.ordem} - {self.descricao}"


class KmLegado(models.Model):
    relatorio = models.OneToOneField(
        RelatorioLegado,
        on_delete=models.CASCADE,
        related_name="km_legado",
        verbose_name="Relatório legado",
    )
    km = models.DecimalField("KM", max_digits=12, decimal_places=2, null=True, blank=True)
    valor_km = models.DecimalField("Valor/KM", max_digits=10, decimal_places=2, null=True, blank=True)
    valor_total = models.DecimalField("Valor total", max_digits=12, decimal_places=2, null=True, blank=True)
    dados_legado_json = models.JSONField("Dados brutos", default=dict, blank=True)

    class Meta:
        verbose_name = "KM legado"
        verbose_name_plural = "KMs legados"

    def __str__(self):
        return f"KM legado do relatório {self.relatorio_id}"


class CidadeAtendimento(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="cidades_atendimento",
        verbose_name="Relatório",
    )
    municipio = models.ForeignKey(
        Municipio,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="cidades_atendimento",
        verbose_name="Município",
    )
    cidade_internacional = models.ForeignKey(
        CidadeInternacional,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="cidades_atendimento",
        verbose_name="Cidade internacional",
    )
    cidade = models.CharField("Cidade", max_length=120)
    uf = models.CharField("UF", max_length=2, choices=UF.choices, blank=True)
    tipo_localidade = models.CharField(
        "Localidade",
        max_length=16,
        choices=TipoLocalidade.choices,
        blank=True,
    )
    endereco = models.CharField("Endereço", max_length=255, blank=True)
    ordem = models.PositiveIntegerField("Ordem", default=0)
    observacao = models.CharField("Observação", max_length=255, blank=True)

    class Meta:
        verbose_name = "Cidade de atendimento"
        verbose_name_plural = "Cidades de atendimento"
        ordering = ["ordem", "pk"]
        constraints = [
            models.CheckConstraint(
                condition=Q(municipio__isnull=True) | Q(cidade_internacional__isnull=True),
                name="cidade_atendimento_um_catalogo",
            ),
        ]
        indexes = [
            models.Index(fields=["relatorio", "ordem"], name="relatorios__relator_4caa1d_idx"),
            models.Index(fields=["cidade", "uf"], name="relatorios__cidade_25b8d7_idx"),
        ]

    def __str__(self):
        if self.cidade_internacional_id:
            return str(self.cidade_internacional)
        return f"{self.cidade}/{self.uf}" if self.uf else self.cidade

    @property
    def nome(self):
        return str(self)

    @property
    def tipo_localidade_label(self):
        return self.get_tipo_localidade_display() if self.tipo_localidade else ""

    @property
    def municipio_oficial(self):
        return bool(self.municipio_id)

    def sincronizar_municipio(self):
        if self.cidade_internacional_id:
            self.municipio = None
            self.cidade = self.cidade_internacional.nome
            self.uf = ""
            self.tipo_localidade = TipoLocalidade.INTERNACIONAL
            return
        if not self.municipio_id:
            self.cidade = (self.cidade or "").strip()
            self.uf = (self.uf or "").strip().upper()
            return
        self.cidade = self.municipio.nome
        self.uf = self.municipio.uf
        self.tipo_localidade = self.municipio.tipo_localidade_padrao

    def save(self, *args, **kwargs):
        self.sincronizar_municipio()
        super().save(*args, **kwargs)


# ─────────────────────────────────────────────────────────────────
# EQUIPE DO RELATÓRIO
# ─────────────────────────────────────────────────────────────────


class RelatorioTecnicoEquipe(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="equipe",
    )
    tecnico = models.ForeignKey(
        Tecnico,
        on_delete=models.PROTECT,
    )
    papel = models.CharField(
        "Papel",
        max_length=15,
        choices=PapelTecnico.choices,
        default=PapelTecnico.APOIO,
    )

    class Meta:
        verbose_name = "Técnico da Equipe"
        verbose_name_plural = "Técnicos da Equipe"
        unique_together = [("relatorio", "tecnico")]

    def __str__(self):
        return f"{self.tecnico.nome} ({self.get_papel_display()})"


class RelatorioCliente(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="clientes_vinculados",
    )
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        related_name="relatorios_cliente",
    )
    ordem = models.PositiveSmallIntegerField("Ordem", default=0)
    motivo_viagem = models.TextField("Motivo da viagem", blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Cliente do Relatorio"
        verbose_name_plural = "Clientes do Relatorio"
        ordering = ["ordem", "cliente__nome"]
        unique_together = [("relatorio", "cliente")]

    def __str__(self):
        return f"{self.relatorio.identificador} - {self.cliente}"


# ─────────────────────────────────────────────────────────────────
# ITEM DE DESPESA
# ─────────────────────────────────────────────────────────────────


class ItemDespesa(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="despesas",
    )
    ordem = models.PositiveSmallIntegerField("Ordem", default=0)
    data = models.DateField("Data", null=True, blank=True)
    tipo = models.CharField(
        "Tipo",
        max_length=20,
        choices=TipoDespesa.choices,
    )
    descricao = models.CharField("Descrição / Fornecedor", max_length=255)
    valor = models.DecimalField(
        "Valor (R$)",
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    valor_aprovado = models.DecimalField(
        "Valor aprovado (R$)",
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    status_financeiro = models.CharField(
        "Status financeiro",
        max_length=10,
        choices=StatusFinanceiroItem.choices,
        default=StatusFinanceiroItem.APROVADO,
    )
    motivo_recusa = models.TextField("Motivo da recusa", blank=True)
    rejeitado = models.BooleanField("Rejeitado pelo financeiro", default=False)
    motivo_rejeicao = models.TextField("Motivo da rejeição", blank=True)
    rejeitado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="despesas_rejeitadas",
        verbose_name="Rejeitado por",
    )
    rejeitado_em = models.DateTimeField("Rejeitado em", null=True, blank=True)
    quem_pagou = models.CharField(
        "Quem pagou",
        max_length=10,
        choices=QuemPagou.choices,
        default=QuemPagou.TECNICO,
    )
    comprovante = models.FileField(
        "Comprovante",
        upload_to="comprovantes/%Y/%m/",
        storage=anexos_storage,
        blank=True,
        null=True,
    )
    data_inicio_hospedagem = models.DateField(
        "Entrada da hospedagem",
        null=True,
        blank=True,
    )
    data_fim_hospedagem = models.DateField(
        "Saída da hospedagem",
        null=True,
        blank=True,
    )
    tipo_documento_comprovante = models.CharField(
        "Tipo do documento",
        max_length=20,
        choices=TipoDocumentoComprovante.choices,
        blank=True,
    )
    numero_documento_comprovante = models.CharField(
        "Nº do documento",
        max_length=80,
        blank=True,
    )
    observacoes = models.TextField("Observações", blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Item de Despesa"
        verbose_name_plural = "Itens de Despesa"
        ordering = ["ordem", "data", "tipo"]
        indexes = [
            models.Index(fields=["relatorio", "data"]),
            models.Index(fields=["relatorio", "tipo"]),
            models.Index(fields=["status_financeiro", "rejeitado"]),
        ]

    def __str__(self):
        return f"{self.get_tipo_display()} — R$ {self.valor}"

    @property
    def valor_final(self):
        if self.rejeitado or self.status_financeiro == StatusFinanceiroItem.REJEITADO:
            return Decimal("0.00")
        return _valor_monetario(
            self.valor_aprovado if self.valor_aprovado is not None else self.valor
        )

    @property
    def valor_ajustado(self):
        return (
            not self.rejeitado
            and self.status_financeiro == StatusFinanceiroItem.APROVADO
            and self.valor_aprovado is not None
            and self.valor_aprovado != self.valor
        )

    @property
    def politica_aplicada_automaticamente(self):
        limite = self.valor_politica
        if limite is None:
            return False
        return (
            not self.rejeitado
            and self.status_financeiro == StatusFinanceiroItem.APROVADO
            and self.valor_aprovado is not None
            and _valor_monetario(self.valor_aprovado) == _valor_monetario(limite)
            and _valor_monetario(self.valor) > _valor_monetario(limite)
        )

    @property
    def politica_alterada_manualmente(self):
        limite = self.valor_politica
        if limite is None:
            return False
        return (
            not self.rejeitado
            and self.status_financeiro == StatusFinanceiroItem.APROVADO
            and self.valor_aprovado is not None
            and _valor_monetario(self.valor) > _valor_monetario(limite)
            and _valor_monetario(self.valor_aprovado) != _valor_monetario(limite)
        )

    @property
    def valor_politica(self):
        politica = self.politica_aplicavel
        if not politica:
            return None
        from relatorios.services.politica_valor_service import calcular_limite_politica_despesa

        return calcular_limite_politica_despesa(
            politica,
            tipo_despesa=self.tipo,
            quantidade_tecnicos=self.quantidade_tecnicos_participantes,
            diarias=self.quantidade_diarias_hospedagem,
        )

    @property
    def valor_politica_diaria(self):
        politica = self.politica_aplicavel
        return politica.valor if politica else None

    @property
    def quantidade_tecnicos_participantes(self):
        if not self.pk:
            return 1
        return max(self.tecnicos_vinculados.count(), 1)

    @property
    def quantidade_diarias_hospedagem(self):
        if self.tipo != TipoDespesa.HOSPEDAGEM:
            return 0
        from relatorios.services.periodo_despesa_service import calcular_diarias_periodo

        return calcular_diarias_periodo(
            self.data_inicio_hospedagem,
            self.data_fim_hospedagem,
        )

    @property
    def politica_aplicavel(self):
        if not self.tipo or not self.data:
            return None
        from relatorios.services.politica_valor_service import resolver_politica_despesa

        relatorio = self.relatorio if self.relatorio_id else None
        return resolver_politica_despesa(
            tipo_despesa=self.tipo,
            data=self.data,
            tipo_localidade=getattr(relatorio, "tipo_localidade_efetiva", ""),
            cidade=getattr(relatorio, "cidade_politica", ""),
            municipio=getattr(relatorio, "municipio_atendimento", None),
            descricao=self.descricao,
            valor_informado=self.valor,
            empresa_grupo=getattr(relatorio, "empresa_grupo", ""),
            itinerario_internacional=getattr(relatorio, "tem_localidade_internacional", False),
        )

    @property
    def excesso_politica(self):
        limite = self.valor_politica
        if limite is None:
            return Decimal("0.00")
        return _valor_monetario(max(self.valor - limite, Decimal("0.00")))

    @property
    def acima_politica(self):
        return self.excesso_politica > Decimal("0.00")

    @property
    def politica_localidade_label(self):
        politica = self.politica_aplicavel
        if politica:
            return politica.descricao
        if self.relatorio_id and self.relatorio.tem_localidade_internacional:
            return "Sem política específica para itinerário internacional"
        return "Sem politica definida"

    @property
    def politica_chave(self):
        politica = self.politica_aplicavel
        return politica.chave if politica else ""

    @property
    def politica_tipo(self):
        politica = self.politica_aplicavel
        return politica.tipo_politica if politica else ""

    def clean(self):
        erros = {}
        if self.relatorio_id and self.data:
            rel = self.relatorio
            if self.data < rel.data_inicio or self.data > rel.data_fim:
                erros["data"] = (
                    f"Data fora do período do relatório "
                    f"({rel.data_inicio:%d/%m/%Y} a {rel.data_fim:%d/%m/%Y})."
                )
        if self.data and self.data > timezone.localdate():
            erros["data"] = "Data não pode ser futura."
        try:
            validar_anexo_upload(self.comprovante)
        except ValidationError as exc:
            erros["comprovante"] = exc.messages[0] if exc.messages else str(exc)
        numero_normalizado = _numero_documento_normalizado(self.numero_documento_comprovante)
        if self.numero_documento_comprovante and self.numero_documento_comprovante != numero_normalizado:
            self.numero_documento_comprovante = numero_normalizado

        if (
            self.tipo_documento_comprovante == TipoDocumentoComprovante.NOTA_FISCAL
            and not self.numero_documento_comprovante
        ):
            erros["numero_documento_comprovante"] = (
                "Informe o número do documento para Nota Fiscal."
            )
        validar_periodo_hospedagem = (
            self.tipo == TipoDespesa.HOSPEDAGEM
            and (
                not self.pk
                or self.data_inicio_hospedagem
                or self.data_fim_hospedagem
            )
        )
        if validar_periodo_hospedagem:
            if not self.data_inicio_hospedagem:
                erros["data_inicio_hospedagem"] = "Informe a data de entrada da hospedagem."
            if not self.data_fim_hospedagem:
                erros["data_fim_hospedagem"] = "Informe a data de saída da hospedagem."
            if self.data_inicio_hospedagem and self.data_fim_hospedagem:
                if self.data_fim_hospedagem <= self.data_inicio_hospedagem:
                    erros["data_fim_hospedagem"] = (
                        "A data de saída deve ser posterior à data de entrada."
                    )
        if numero_normalizado:
            duplicados = ItemDespesa.objects.filter(
                numero_documento_comprovante__iexact=numero_normalizado
            )
            if self.pk:
                duplicados = duplicados.exclude(pk=self.pk)
            if duplicados.exists():
                erros["numero_documento_comprovante"] = (
                    "Já existe uma despesa cadastrada com este número de nota/documento."
                )
        if erros:
            raise ValidationError(erros)


class DespesaCliente(models.Model):
    despesa = models.ForeignKey(
        ItemDespesa,
        on_delete=models.CASCADE,
        related_name="clientes_vinculados",
    )
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        related_name="despesas_cliente",
    )

    class Meta:
        verbose_name = "Cliente da Despesa"
        verbose_name_plural = "Clientes da Despesa"
        unique_together = [("despesa", "cliente")]

    def __str__(self):
        return f"{self.despesa_id} - {self.cliente}"


class DespesaTecnico(models.Model):
    despesa = models.ForeignKey(
        ItemDespesa,
        on_delete=models.CASCADE,
        related_name="tecnicos_vinculados",
    )
    tecnico = models.ForeignKey(
        Tecnico,
        on_delete=models.PROTECT,
        related_name="despesas_participantes",
    )

    class Meta:
        verbose_name = "Técnico da Despesa"
        verbose_name_plural = "Técnicos da Despesa"
        unique_together = [("despesa", "tecnico")]

    def __str__(self):
        return f"{self.despesa_id} - {self.tecnico}"


# ─────────────────────────────────────────────────────────────────
# TRECHO DE KM
# ─────────────────────────────────────────────────────────────────


class DespesaRateio(models.Model):
    despesa = models.ForeignKey(
        ItemDespesa,
        on_delete=models.CASCADE,
        related_name="rateios",
    )
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        related_name="rateios_despesas",
    )
    valor_original = models.DecimalField(max_digits=10, decimal_places=2)
    valor_final = models.DecimalField(max_digits=10, decimal_places=2)
    percentual = models.DecimalField(
        max_digits=7,
        decimal_places=4,
        null=True,
        blank=True,
    )
    status = models.CharField(
        max_length=10,
        choices=StatusRateio.choices,
        default=StatusRateio.AUTO,
    )
    alterado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rateios_despesa_alterados",
    )
    motivo_ajuste = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Rateio da Despesa"
        verbose_name_plural = "Rateios das Despesas"
        ordering = ["cliente__nome"]
        unique_together = [("despesa", "cliente")]

    def __str__(self):
        return f"{self.despesa_id} - {self.cliente} - R$ {self.valor_final}"


class TrechoKm(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="trechos",
    )
    ordem = models.PositiveSmallIntegerField("Ordem", default=0)
    data = models.DateField("Data", null=True, blank=True)
    origem = models.CharField("Origem", max_length=150)
    origem_endereco_completo = models.CharField(
        "Endereço completo da origem",
        max_length=255,
        blank=True,
    )
    origem_lat = models.DecimalField(
        "Latitude origem",
        max_digits=10,
        decimal_places=7,
        null=True,
        blank=True,
    )
    origem_lon = models.DecimalField(
        "Longitude origem",
        max_digits=10,
        decimal_places=7,
        null=True,
        blank=True,
    )
    destino = models.CharField("Destino", max_length=150)
    destino_endereco_completo = models.CharField(
        "Endereço completo do destino",
        max_length=255,
        blank=True,
    )
    destino_lat = models.DecimalField(
        "Latitude destino",
        max_digits=10,
        decimal_places=7,
        null=True,
        blank=True,
    )
    destino_lon = models.DecimalField(
        "Longitude destino",
        max_digits=10,
        decimal_places=7,
        null=True,
        blank=True,
    )
    km = models.DecimalField(
        "Quilômetros",
        max_digits=8,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    km_calculado_api = models.DecimalField(
        "KM calculado pela API",
        max_digits=8,
        decimal_places=2,
        null=True,
        blank=True,
    )
    km_informado = models.DecimalField(
        "KM informado",
        max_digits=8,
        decimal_places=2,
        null=True,
        blank=True,
    )
    diferenca_km_percentual = models.DecimalField(
        "Diferença KM (%)",
        max_digits=7,
        decimal_places=2,
        null=True,
        blank=True,
    )
    fonte_calculo_rota = models.CharField(
        "Fonte do cálculo da rota",
        max_length=30,
        blank=True,
        default="",
    )
    calculado_em = models.DateTimeField("Calculado em", null=True, blank=True)
    rota_geojson = models.JSONField("Geometria da rota", default=dict, blank=True)
    valor_km = models.DecimalField(
        "Valor por km (R$)",
        max_digits=6,
        decimal_places=4,
        default=Decimal("0.00"),
    )
    valor_km_aprovado = models.DecimalField(
        "Valor por km aprovado (R$)",
        max_digits=10,
        decimal_places=2,
        null=True,
        blank=True,
    )
    comprovante = models.FileField(
        "Comprovante",
        upload_to="comprovantes_km/%Y/%m/",
        storage=anexos_storage,
        blank=True,
        null=True,
    )
    tipo_documento_comprovante = models.CharField(
        "Tipo do documento",
        max_length=20,
        choices=TipoDocumentoComprovante.choices,
        blank=True,
    )
    numero_documento_comprovante = models.CharField(
        "Nº do documento",
        max_length=80,
        blank=True,
    )
    status_financeiro = models.CharField(
        "Status financeiro",
        max_length=10,
        choices=StatusFinanceiroItem.choices,
        default=StatusFinanceiroItem.APROVADO,
    )
    motivo_recusa = models.TextField("Motivo da recusa", blank=True)
    rejeitado = models.BooleanField("Rejeitado pelo financeiro", default=False)
    motivo_rejeicao = models.TextField("Motivo da rejeição", blank=True)
    rejeitado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="trechos_km_rejeitados",
        verbose_name="Rejeitado por",
    )
    rejeitado_em = models.DateTimeField("Rejeitado em", null=True, blank=True)
    valor_calculado = models.DecimalField(
        "Valor calculado (R$)",
        max_digits=10,
        decimal_places=2,
        default=Decimal("0.00"),
        editable=False,
    )
    observacao = models.CharField("Observação", max_length=255, blank=True)

    class Meta:
        verbose_name = "Trecho de KM"
        verbose_name_plural = "Trechos de KM"
        ordering = ["ordem", "data"]
        indexes = [
            models.Index(fields=["relatorio", "data"]),
            models.Index(fields=["status_financeiro", "rejeitado"]),
            models.Index(fields=["diferenca_km_percentual"]),
        ]

    def __str__(self):
        return f"{self.origem} → {self.destino} ({self.km} km)"

    @property
    def valor_km_final(self):
        return (
            self.valor_km_aprovado
            if self.valor_km_aprovado is not None
            else self.valor_km
        )

    @property
    def valor_final(self):
        if self.rejeitado or self.status_financeiro == StatusFinanceiroItem.REJEITADO:
            return Decimal("0.00")
        if self.valor_km_aprovado is not None:
            return _valor_monetario(self.km * self.valor_km_aprovado)
        return _valor_monetario(self.valor_calculado_clientes)

    @property
    def valor_km_control_sul(self):
        return valor_km_control_sul()

    @property
    def valor_reembolso_tecnico(self):
        if self.rejeitado or self.status_financeiro == StatusFinanceiroItem.REJEITADO:
            return Decimal("0.00")
        return _valor_monetario(self.km * self.valor_km_control_sul)

    @property
    def valor_reembolso_tecnico_solicitado(self):
        return _valor_monetario(self.km * self.valor_km_control_sul)

    @property
    def excesso_reducao_km(self):
        return _valor_monetario(self.valor_final_clientes - self.valor_reembolso_tecnico)

    @property
    def valor_calculado_clientes(self):
        calculos = list(self.rateios.all())
        if self.relatorio.status not in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
            clientes = self._clientes_para_cobranca_km()
            if not clientes:
                return Decimal("0.00")
            from relatorios.services.km_financeiro_service import ratear_km_trecho

            return _valor_monetario(
                sum(
                    (linha["valor_calculado"] for linha in ratear_km_trecho(self.km, clientes)),
                    Decimal("0.00"),
                )
            )
        if not calculos:
            clientes = self._clientes_para_cobranca_km()
            if not clientes:
                return Decimal("0.00")
            from relatorios.services.km_financeiro_service import ratear_km_trecho

            return _valor_monetario(
                sum(
                    (linha["valor_calculado"] for linha in ratear_km_trecho(self.km, clientes)),
                    Decimal("0.00"),
                )
            )
        total = sum(
            (calculo.valor_calculado for calculo in calculos),
            Decimal("0.00"),
        )
        return _valor_monetario(total)

    @property
    def valor_final_clientes(self):
        calculos = list(self.rateios.all())
        if not calculos:
            if self.rejeitado or self.status_financeiro == StatusFinanceiroItem.REJEITADO:
                return Decimal("0.00")
            if self.valor_km_aprovado is not None:
                return self.valor_final
            return self.valor_calculado_clientes
        if self.relatorio.status not in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
            from relatorios.services.km_financeiro_service import rateios_efetivos_trecho

            return _valor_monetario(
                sum(
                    (linha["valor_final"] for linha in rateios_efetivos_trecho(self)),
                    Decimal("0.00"),
                )
            )
        total = sum(
            (calculo.valor_final for calculo in calculos),
            Decimal("0.00"),
        )
        return _valor_monetario(total)

    def _clientes_para_cobranca_km(self):
        from relatorios.services.km_financeiro_service import clientes_do_trecho

        return clientes_do_trecho(self)

    @property
    def tem_multiplos_clientes(self):
        return self.clientes_vinculados.count() > 1

    @property
    def valor_ajustado(self):
        return (
            not self.rejeitado
            and self.status_financeiro == StatusFinanceiroItem.APROVADO
            and self.valor_km_aprovado is not None
            and self.valor_km_aprovado != self.valor_km
        )

    @property
    def km_divergente_rota(self):
        return (
            self.diferenca_km_percentual is not None
            and self.diferenca_km_percentual > Decimal("15.00")
        )

    def atualizar_dados_geograficos(self):
        self.km_informado = self.km
        if not self.km_calculado_api or self.km_calculado_api <= 0:
            self.diferenca_km_percentual = None
            if not self.fonte_calculo_rota:
                self.fonte_calculo_rota = "manual"
            return

        diferenca = abs(self.km_informado - self.km_calculado_api)
        self.diferenca_km_percentual = (
            (diferenca / self.km_calculado_api) * Decimal("100")
        ).quantize(Decimal("0.01"))
        if not self.fonte_calculo_rota:
            self.fonte_calculo_rota = "OSRM"
        if not self.calculado_em:
            self.calculado_em = timezone.now()

    def save(self, *args, **kwargs):
        if not self.valor_km:
            self.valor_km = valor_km_control_sul()
        self.atualizar_dados_geograficos()
        resultado = super().save(*args, **kwargs)
        if self.relatorio.status in {StatusRelatorio.APROVADO, StatusRelatorio.REJEITADO}:
            return resultado
        from relatorios.services.km_financeiro_service import (
            clientes_do_trecho,
            ratear_km_trecho,
        )

        referencia = sum(
            (
                parcela["valor_calculado"]
                for parcela in ratear_km_trecho(self.km, clientes_do_trecho(self))
            ),
            Decimal("0.00"),
        )
        if self.valor_calculado != referencia:
            type(self).objects.filter(pk=self.pk).update(valor_calculado=referencia)
            self.valor_calculado = referencia
        return resultado

    def clean(self):
        erros = {}
        if self.km_calculado_api is not None and self.km_calculado_api < 0:
            erros["km_calculado_api"] = "KM calculado não pode ser negativo."
        if self.km_informado is not None and self.km_informado < 0:
            erros["km_informado"] = "KM informado não pode ser negativo."
        if self.relatorio_id and self.data:
            rel = self.relatorio
            if self.data < rel.data_inicio or self.data > rel.data_fim:
                erros["data"] = (
                    f"Data fora do período do relatório "
                    f"({rel.data_inicio:%d/%m/%Y} a {rel.data_fim:%d/%m/%Y})."
                )
        if self.data and self.data > timezone.localdate():
            erros["data"] = "Data não pode ser futura."
        try:
            validar_anexo_upload(self.comprovante)
        except ValidationError as exc:
            erros["comprovante"] = exc.messages[0] if exc.messages else str(exc)
        if erros:
            raise ValidationError(erros)

    @property
    def km_fora_politica(self):
        valor_km_cliente = None
        if self.relatorio and self.relatorio.cliente:
            from relatorios.services.km_financeiro_service import valor_km_cliente_contratual

            valor_km_cliente = valor_km_cliente_contratual(self.relatorio.cliente)
        if valor_km_cliente is None:
            return False
        return self.valor_km != valor_km_cliente


class TrechoKMCliente(models.Model):
    trecho = models.ForeignKey(
        TrechoKm,
        on_delete=models.CASCADE,
        related_name="clientes_vinculados",
    )
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        related_name="trechos_km_cliente",
    )

    class Meta:
        verbose_name = "Cliente do Trecho KM"
        verbose_name_plural = "Clientes dos Trechos KM"
        unique_together = [("trecho", "cliente")]

    def __str__(self):
        return f"{self.trecho_id} - {self.cliente}"


# ─────────────────────────────────────────────────────────────────

class AnexoRelatorio(models.Model):
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.CASCADE,
        related_name="anexos",
    )
    despesa = models.ForeignKey(
        ItemDespesa,
        on_delete=models.CASCADE,
        related_name="anexos",
        null=True,
        blank=True,
    )
    trecho = models.ForeignKey(
        TrechoKm,
        on_delete=models.CASCADE,
        related_name="anexos",
        null=True,
        blank=True,
    )
    arquivo = models.FileField(
        "Arquivo",
        upload_to="anexos_relatorios/%Y/%m/",
        storage=anexos_storage,
    )
    nome_original = models.CharField("Nome original", max_length=255)
    tipo_mime = models.CharField("Tipo MIME", max_length=120, blank=True)
    tamanho_bytes = models.PositiveBigIntegerField("Tamanho em bytes", default=0)
    sha256 = models.CharField("SHA-256", max_length=64, blank=True, db_index=True)
    enviado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="anexos_relatorios_enviados",
    )
    criado_em = models.DateTimeField("Enviado em", auto_now_add=True)
    observacao = models.TextField("Observacao", blank=True)
    tipo_documento = models.CharField(
        "Tipo do documento",
        max_length=20,
        choices=TipoDocumentoComprovante.choices,
        blank=True,
    )
    numero_documento = models.CharField("Nº do documento", max_length=80, blank=True)

    class Meta:
        verbose_name = "Anexo do Relatorio"
        verbose_name_plural = "Anexos dos Relatorios"
        ordering = ["-criado_em", "-id"]
        indexes = [
            models.Index(fields=["relatorio", "criado_em"]),
            models.Index(fields=["despesa"]),
            models.Index(fields=["trecho"]),
            models.Index(fields=["despesa", "sha256"], name="relatorios__despesa_6566ad_idx"),
            models.Index(fields=["trecho", "sha256"], name="relatorios__trecho__bc1f24_idx"),
        ]
        constraints = [
            models.UniqueConstraint(
                fields=["despesa", "sha256"],
                condition=Q(despesa__isnull=False, trecho__isnull=True, sha256__gt=""),
                name="anexo_desp_sha_uniq",
            ),
            models.UniqueConstraint(
                fields=["trecho", "sha256"],
                condition=Q(trecho__isnull=False, despesa__isnull=True, sha256__gt=""),
                name="anexo_trecho_sha_uniq",
            ),
        ]

    def __str__(self):
        return self.nome_original or self.arquivo.name

    def clean(self):
        if self.despesa_id and self.trecho_id:
            raise ValidationError(
                "O anexo deve estar vinculado a despesa ou trecho KM, nao ambos."
            )
        if self.despesa_id and self.relatorio_id and self.despesa.relatorio_id != self.relatorio_id:
            raise ValidationError("A despesa do anexo nao pertence ao relatorio.")
        if self.trecho_id and self.relatorio_id and self.trecho.relatorio_id != self.relatorio_id:
            raise ValidationError("O trecho KM do anexo nao pertence ao relatorio.")
        validar_anexo_upload(self.arquivo)
        if self.tipo_documento == TipoDocumentoComprovante.NOTA_FISCAL and not self.numero_documento:
            raise ValidationError("Informe o número do documento para Nota Fiscal.")

    @classmethod
    def registrar_comprovante(
        cls,
        *,
        relatorio,
        usuario=None,
        despesa=None,
        trecho=None,
        arquivo=None,
        arquivo_original=None,
    ):
        if not relatorio or not arquivo:
            return None
        origem = arquivo_original or arquivo
        sha256 = calcular_sha256_arquivo(origem) or calcular_sha256_arquivo(arquivo)
        defaults = {
            "arquivo": arquivo.name,
            "nome_original": getattr(origem, "name", "") or arquivo.name.rsplit("/", 1)[-1],
            "tipo_mime": getattr(origem, "content_type", "") or _tipo_mime_por_nome(arquivo.name),
            "tamanho_bytes": getattr(origem, "size", None) or getattr(arquivo, "size", None) or 0,
            "enviado_por": usuario if getattr(usuario, "is_authenticated", False) else None,
            "tipo_documento": getattr(despesa or trecho, "tipo_documento_comprovante", "") or "",
            "numero_documento": getattr(despesa or trecho, "numero_documento_comprovante", "") or "",
            "sha256": sha256,
        }
        filtros = {"relatorio": relatorio}
        campos_criacao = {"relatorio": relatorio}
        if despesa:
            filtros["despesa"] = despesa
            filtros["trecho__isnull"] = True
            campos_criacao["despesa"] = despesa
        elif trecho:
            filtros["trecho"] = trecho
            filtros["despesa__isnull"] = True
            campos_criacao["trecho"] = trecho
        else:
            return None
        lookup = dict(filtros)
        if sha256:
            lookup["sha256"] = sha256
        else:
            lookup["arquivo"] = arquivo.name
        anexo = cls.objects.filter(**lookup).order_by("pk").first()
        if anexo:
            for campo, valor in defaults.items():
                setattr(anexo, campo, valor)
            anexo.save(update_fields=[*defaults.keys()])
        else:
            try:
                anexo = cls.objects.create(**campos_criacao, **defaults)
            except IntegrityError:
                anexo = cls.objects.filter(**lookup).order_by("pk").first()
                if not anexo:
                    raise
        return anexo


# SOLICITAÇÕES CORPORATIVAS (sem relatório de viagem artificial)
# ─────────────────────────────────────────────────────────────────


class SolicitacaoCorporativa(models.Model):
    origem = models.CharField(max_length=24, choices=OrigemSolicitacaoCorporativa.choices)
    modalidade = models.CharField(max_length=24, choices=ModalidadeSolicitacaoCorporativa.choices)
    identificador = models.CharField(max_length=24, unique=True)
    status = models.CharField(
        max_length=30,
        choices=StatusSolicitacaoCorporativa.choices,
        default=StatusSolicitacaoCorporativa.RASCUNHO,
        db_index=True,
    )
    criado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.PROTECT,
        related_name="solicitacoes_corporativas_criadas",
    )
    beneficiario = models.ForeignKey(
        Tecnico,
        on_delete=models.PROTECT,
        null=True,
        blank=True,
        related_name="solicitacoes_corporativas_beneficiario",
    )
    empresa_grupo = models.CharField(max_length=30, choices=EmpresaGrupo.choices, blank=True)
    cliente_nome = models.CharField(max_length=180, blank=True)
    cidade = models.CharField(max_length=160, blank=True)
    periodo_inicio = models.DateField(null=True, blank=True)
    periodo_fim = models.DateField(null=True, blank=True)
    finalidade = models.TextField(blank=True)
    adiantamento_informado = models.DecimalField(
        max_digits=10, decimal_places=2, null=True, blank=True
    )
    veiculo = models.CharField(max_length=120, blank=True)
    placa = models.CharField(max_length=12, blank=True)
    participantes = models.ManyToManyField(
        Tecnico,
        related_name="solicitacoes_corporativas_participante",
        blank=True,
    )
    dados_formulario = models.JSONField(default=dict, blank=True)
    enviado_em = models.DateTimeField(null=True, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Solicitação corporativa"
        verbose_name_plural = "Solicitações corporativas"
        ordering = ["-atualizado_em", "-pk"]
        indexes = [
            models.Index(fields=["criado_por", "status", "atualizado_em"]),
            models.Index(fields=["modalidade", "status", "criado_em"], name="sol_corp_mod_status_date_idx"),
        ]

    def save(self, *args, **kwargs):
        if self.pk:
            anterior = type(self).objects.filter(pk=self.pk).values_list("modalidade", flat=True).first()
            if anterior and anterior != self.modalidade:
                raise ValidationError({"modalidade": "A modalidade não pode ser alterada após a criação."})
        super().save(*args, **kwargs)

    def __str__(self):
        return self.identificador or f"{self.get_modalidade_display()} · novo"


class SequenciaSolicitacaoCorporativa(models.Model):
    modalidade = models.CharField(max_length=24, choices=ModalidadeSolicitacaoCorporativa.choices, unique=True)
    proximo_numero = models.PositiveBigIntegerField(default=1)


class HistoricoSolicitacaoCorporativa(models.Model):
    solicitacao = models.ForeignKey(SolicitacaoCorporativa, on_delete=models.CASCADE, related_name="historico")
    ator = models.ForeignKey(settings.AUTH_USER_MODEL, on_delete=models.SET_NULL, null=True, blank=True)
    evento = models.CharField(max_length=40)
    detalhes = models.JSONField(default=dict, blank=True)
    criado_em = models.DateTimeField(auto_now_add=True, db_index=True)

    class Meta:
        ordering = ["criado_em", "pk"]


class SnapshotFinanceiroCorporativo(models.Model):
    """Append-only financial result for one finalized corporate decision."""
    solicitacao = models.ForeignKey(
        SolicitacaoCorporativa,
        on_delete=models.PROTECT,
        related_name="snapshots_financeiros",
    )
    versao = models.PositiveIntegerField()
    status_final = models.CharField(max_length=30, choices=StatusSolicitacaoCorporativa.choices)
    payload = models.JSONField()
    checksum = models.CharField(max_length=64)
    finalizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL, on_delete=models.PROTECT, null=True, blank=True,
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    anexos = models.ManyToManyField(
        "AnexoSolicitacaoCorporativa",
        through="SnapshotAnexoFinanceiroCorporativo",
        related_name="snapshots_financeiros",
    )

    class Meta:
        ordering = ["solicitacao_id", "versao"]
        constraints = [
            models.UniqueConstraint(
                fields=["solicitacao", "versao"], name="uniq_corp_snapshot_version"
            )
        ]

    def save(self, *args, **kwargs):
        if self.pk:
            raise ValidationError("Snapshots financeiros corporativos são imutáveis.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Snapshots financeiros corporativos não podem ser excluídos.")


class SnapshotAnexoFinanceiroCorporativo(models.Model):
    snapshot = models.ForeignKey(SnapshotFinanceiroCorporativo, on_delete=models.CASCADE)
    anexo = models.ForeignKey("AnexoSolicitacaoCorporativa", on_delete=models.PROTECT)

    class Meta:
        constraints = [models.UniqueConstraint(
            fields=["snapshot", "anexo"], name="uniq_corp_snapshot_attachment"
        )]

    def save(self, *args, **kwargs):
        if self.pk:
            raise ValidationError("Os comprovantes de um snapshot não podem ser alterados.")
        return super().save(*args, **kwargs)

    def delete(self, *args, **kwargs):
        raise ValidationError("Os comprovantes de um snapshot não podem ser removidos.")


class ItemSolicitacaoCorporativa(models.Model):
    solicitacao = models.ForeignKey(
        SolicitacaoCorporativa, on_delete=models.CASCADE, related_name="itens"
    )
    chave_formulario = models.CharField(max_length=80)
    ordem = models.PositiveSmallIntegerField(default=0)
    categoria = models.CharField(max_length=24, choices=CategoriaDespesaCorporativa.choices)
    data = models.DateField(null=True, blank=True)
    local = models.CharField(max_length=255, blank=True)
    origem = models.CharField(max_length=255, blank=True)
    destino = models.CharField(max_length=255, blank=True)
    descricao = models.CharField(max_length=255, blank=True)
    valor_solicitado = models.DecimalField(max_digits=12, decimal_places=2)
    hodometro_inicial = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    hodometro_final = models.DecimalField(max_digits=12, decimal_places=2, null=True, blank=True)
    km_percorrido = models.DecimalField(max_digits=10, decimal_places=2, null=True, blank=True)
    tarifa_km_snapshot = models.DecimalField(max_digits=8, decimal_places=4, null=True, blank=True)
    politica_snapshot = models.JSONField(default=dict, blank=True)
    entrada_hospedagem = models.DateField(null=True, blank=True)
    saida_hospedagem = models.DateField(null=True, blank=True)
    condutor = models.CharField(max_length=180, blank=True)
    pagador = models.CharField(max_length=16, choices=PagadorSolicitacaoCorporativa.choices)
    tipo_documento = models.CharField(max_length=20, blank=True)
    numero_documento = models.CharField(max_length=80, blank=True)
    observacoes = models.TextField(blank=True)

    class Meta:
        verbose_name = "Item de solicitação corporativa"
        verbose_name_plural = "Itens de solicitação corporativa"
        ordering = ["ordem", "pk"]
        constraints = [models.UniqueConstraint(
            fields=["solicitacao", "chave_formulario"], name="uniq_solicitacao_item_chave"
        )]
        indexes = [models.Index(fields=["solicitacao", "categoria", "data"])]

    def clean(self):
        if (
            self.solicitacao_id
            and self.solicitacao.origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS
            and self.solicitacao.modalidade != ModalidadeSolicitacaoCorporativa.LEGADO
        ):
            if self.categoria != self.solicitacao.modalidade:
                raise ValidationError("A categoria do item deve corresponder à modalidade da solicitação.")
        if self.categoria == CategoriaDespesaCorporativa.QUILOMETRAGEM:
            if self.hodometro_inicial is None or self.hodometro_final is None:
                raise ValidationError("Informe os dois valores do hodômetro.")
            if self.hodometro_final <= self.hodometro_inicial:
                raise ValidationError("O hodômetro final deve ser maior que o inicial.")
        if (
            self.solicitacao_id
            and self.solicitacao.origem == OrigemSolicitacaoCorporativa.DESPESAS_AVULSAS
            and self.pagador != PagadorSolicitacaoCorporativa.COLABORADOR
        ):
            raise ValidationError("Despesas avulsas são informadas como pagas pelo colaborador.")


class AnexoSolicitacaoCorporativa(models.Model):
    solicitacao = models.ForeignKey(
        SolicitacaoCorporativa, on_delete=models.CASCADE, related_name="anexos"
    )
    item = models.ForeignKey(
        ItemSolicitacaoCorporativa,
        on_delete=models.CASCADE,
        null=True,
        blank=True,
        related_name="anexos",
    )
    chave_formulario = models.CharField(max_length=80, blank=True)
    arquivo = models.FileField(
        upload_to="solicitacoes_corporativas/%Y/%m/", storage=anexos_storage
    )
    nome_original = models.CharField(max_length=255)
    tipo_mime = models.CharField(max_length=120, blank=True)
    tamanho_bytes = models.PositiveBigIntegerField(default=0)
    sha256 = models.CharField(max_length=64, blank=True)
    enviado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="anexos_solicitacoes_corporativas_enviados",
    )
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Anexo de solicitação corporativa"
        verbose_name_plural = "Anexos de solicitações corporativas"
        ordering = ["criado_em", "pk"]
        constraints = [models.UniqueConstraint(
            fields=["solicitacao", "chave_formulario", "sha256"],
            condition=Q(sha256__gt=""),
            name="uniq_solicitacao_anexo_sha",
        )]

    def clean(self):
        validar_anexo_upload(self.arquivo)
        if self.item_id and self.item.solicitacao_id != self.solicitacao_id:
            raise ValidationError("O item não pertence a esta solicitação.")
        if self.solicitacao_id and self.solicitacao.modalidade == ModalidadeSolicitacaoCorporativa.QUILOMETRAGEM:
            raise ValidationError("Comprovantes não são permitidos em solicitações de quilometragem.")


# ADIANTAMENTO
# ─────────────────────────────────────────────────────────────────


class TrechoRateioKM(models.Model):
    trecho = models.ForeignKey(
        TrechoKm,
        on_delete=models.CASCADE,
        related_name="rateios",
    )
    cliente = models.ForeignKey(
        Cliente,
        on_delete=models.PROTECT,
        related_name="rateios_trechos_km",
    )
    km_original = models.DecimalField(max_digits=8, decimal_places=2)
    km_final = models.DecimalField(max_digits=8, decimal_places=2)
    valor_rateado = models.DecimalField(max_digits=10, decimal_places=2)
    km_cliente = models.DecimalField(max_digits=8, decimal_places=2, default=Decimal("0.00"))
    valor_km = models.DecimalField(max_digits=10, decimal_places=4, default=Decimal("0.0000"))
    valor_calculado = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    valor_final = models.DecimalField(max_digits=10, decimal_places=2, default=Decimal("0.00"))
    status = models.CharField(
        max_length=10,
        choices=StatusRateio.choices,
        default=StatusRateio.AUTO,
    )
    alterado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="rateios_km_alterados",
    )
    motivo_ajuste = models.TextField(blank=True)
    created_at = models.DateTimeField(auto_now_add=True)
    updated_at = models.DateTimeField(auto_now=True)

    class Meta:
        verbose_name = "Rateio do Trecho KM"
        verbose_name_plural = "Rateios dos Trechos KM"
        ordering = ["cliente__nome"]
        unique_together = [("trecho", "cliente")]

    def __str__(self):
        return f"{self.trecho_id} - {self.cliente} - R$ {self.valor_final}"

    @property
    def valor_km_control_sul(self):
        return valor_km_control_sul()

    @property
    def valor_reembolso_tecnico(self):
        from relatorios.services.km_financeiro_service import ratear_km_trecho

        clientes = self.trecho._clientes_para_cobranca_km()
        parcela = next(
            (
                linha
                for linha in ratear_km_trecho(self.trecho.km, clientes)
                if linha["cliente_id"] == self.cliente_id
            ),
            None,
        )
        return parcela["valor_reembolso_tecnico"] if parcela else Decimal("0.00")

    @property
    def excesso_reducao(self):
        return _valor_monetario((self.valor_final or Decimal("0.00")) - self.valor_reembolso_tecnico)


class TipoAdiantamento(models.TextChoices):
    ADIANTAMENTO = "adiantamento", "Adiantamento"
    REEMBOLSO = "reembolso", "Reembolso"


class Adiantamento(models.Model):
    tecnico = models.ForeignKey(
        Tecnico,
        on_delete=models.PROTECT,
        related_name="adiantamentos",
    )
    relatorio = models.ForeignKey(
        RelatorioTecnico,
        on_delete=models.SET_NULL,
        related_name="adiantamentos",
        null=True,
        blank=True,
    )
    tipo = models.CharField(
        "Tipo",
        max_length=20,
        choices=TipoAdiantamento.choices,
        default=TipoAdiantamento.ADIANTAMENTO,
    )
    valor = models.DecimalField(
        "Valor (R$)",
        max_digits=10,
        decimal_places=2,
        validators=[MinValueValidator(Decimal("0.01"))],
    )
    data = models.DateField("Data")
    descricao = models.CharField("Descrição", max_length=255)
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Adiantamento"
        verbose_name_plural = "Adiantamentos"
        ordering = ["-data"]

    def __str__(self):
        return f"{self.get_tipo_display()} — {self.tecnico} — R$ {self.valor}"


class PermissaoUsuarioOverride(models.Model):
    usuario = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="permissoes_overrides",
        verbose_name="Usuário",
    )
    codigo = models.CharField("Código da permissão", max_length=100)
    estado = models.CharField(
        "Estado",
        max_length=10,
        choices=EstadoPermissaoUsuario.choices,
    )
    criado_em = models.DateTimeField(auto_now_add=True)
    atualizado_em = models.DateTimeField(auto_now=True)
    atualizado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="permissoes_overrides_atualizadas",
        verbose_name="Atualizado por",
    )

    class Meta:
        verbose_name = "Override de permissão do usuário"
        verbose_name_plural = "Overrides de permissões dos usuários"
        ordering = ["usuario__username", "codigo"]
        constraints = [
            models.UniqueConstraint(
                fields=["usuario", "codigo"],
                name="uniq_permissao_usuario_codigo",
            )
        ]
        indexes = [
            models.Index(fields=["codigo"], name="relatorios__perm_codigo_idx"),
            models.Index(fields=["usuario", "estado"], name="relatorios__perm_usr_est_idx"),
        ]

    def clean(self):
        super().clean()
        from relatorios.services.permissoes_service import obter_permissao

        if not obter_permissao(self.codigo):
            raise ValidationError({"codigo": "Código de permissão não cadastrado no registry."})

    def __str__(self):
        return f"{self.usuario} - {self.codigo}: {self.get_estado_display()}"


class HistoricoPermissaoUsuario(models.Model):
    usuario_afetado = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.CASCADE,
        related_name="historico_permissoes",
        verbose_name="Usuário afetado",
    )
    codigo = models.CharField("Código da permissão", max_length=100)
    estado_anterior = models.CharField(
        "Estado anterior",
        max_length=10,
        choices=EstadoHistoricoPermissao.choices,
    )
    estado_novo = models.CharField(
        "Estado novo",
        max_length=10,
        choices=EstadoHistoricoPermissao.choices,
    )
    alterado_por = models.ForeignKey(
        settings.AUTH_USER_MODEL,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name="historico_permissoes_realizadas",
        verbose_name="Alterado por",
    )
    criado_em = models.DateTimeField(auto_now_add=True)

    class Meta:
        verbose_name = "Histórico de permissão do usuário"
        verbose_name_plural = "Histórico de permissões dos usuários"
        ordering = ["-criado_em"]
        indexes = [
            models.Index(fields=["usuario_afetado", "codigo"], name="relatorios__hist_perm_user_idx"),
            models.Index(fields=["codigo", "criado_em"], name="relatorios__hist_perm_cod_idx"),
        ]

    def __str__(self):
        return (
            f"{self.usuario_afetado} - {self.codigo}: "
            f"{self.get_estado_anterior_display()} -> {self.get_estado_novo_display()}"
        )

