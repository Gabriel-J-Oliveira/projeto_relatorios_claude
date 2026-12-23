import json
from importlib import import_module
import sys
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from types import SimpleNamespace
from unittest import skipIf
from unittest.mock import patch
from django.contrib.auth import get_user_model
from django.core.files.uploadedfile import SimpleUploadedFile
from django.core.exceptions import ValidationError
from django.db import close_old_connections, connection
from django.test.utils import CaptureQueriesContext
from django.test import Client, TestCase, TransactionTestCase, override_settings
from django.urls import reverse
from django.utils import timezone

from relatorios.models import (
    AnexoSolicitacaoCorporativa,
    EstadoPermissaoUsuario,
    PermissaoUsuarioOverride,
    PerfilUsuario,
    RelatorioTecnico,
    HistoricoSolicitacaoCorporativa,
    ModalidadeSolicitacaoCorporativa,
    SolicitacaoCorporativa,
    SnapshotFinanceiroCorporativo,
    StatusSolicitacaoCorporativa,
    Tecnico,
)
from relatorios.services.permissoes_service import (
    CodigoPermissao,
    usuario_tem_permissao,
)
from relatorios.services.usuarios_permissoes_service import (
    permissoes_usuario_para_ui,
)
from relatorios.services.corporate_reports_service import criar_solicitacao_corporativa


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=[],
)
class CorporateReportPermissionTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.admin = User.objects.create_user(username="admin", password="test")
        self.user = User.objects.create_user(username="member", password="test")

    def grant(self, user, code, state=EstadoPermissaoUsuario.PERMITIR):
        PermissaoUsuarioOverride.objects.update_or_create(
            usuario=user, codigo=code, defaults={"estado": state}
        )

    def test_new_capabilities_inherit_effective_trip_create_permission(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR)

        self.assertTrue(usuario_tem_permissao(
            self.user, CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS
        ))
        self.assertTrue(usuario_tem_permissao(
            self.user, CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS
        ))
        self.assertFalse(usuario_tem_permissao(self.user, CodigoPermissao.FINANCEIRO_ACESSAR))
        self.assertFalse(PermissaoUsuarioOverride.objects.filter(
            usuario=self.user,
            codigo__in=[
                CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
                CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS,
            ],
        ).exists())

    def test_new_capabilities_can_be_overridden_independently(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR, EstadoPermissaoUsuario.NEGAR)
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS)

        self.assertTrue(usuario_tem_permissao(
            self.user, CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS
        ))
        self.assertFalse(usuario_tem_permissao(
            self.user, CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS
        ))
        self.assertFalse(usuario_tem_permissao(self.user, CodigoPermissao.RELATORIOS_CRIAR))

    def test_read_only_profile_still_blocks_new_mutations(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR)
        self.grant(self.user, CodigoPermissao.ERP_SOMENTE_LEITURA_GLOBAL)

        self.assertFalse(usuario_tem_permissao(
            self.user, CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS
        ))

    def test_permission_screen_shows_inherited_source_without_redundant_override(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR)
        rows = permissoes_usuario_para_ui(self.user, self.admin)
        by_code = {row.permissao.codigo: row for row in rows}

        row = by_code[CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS]
        self.assertEqual(row.estado_central, "Permitido")
        self.assertEqual(row.origem, "Herdado de Criar relatório")
        self.assertEqual(row.override, "herdar")


@override_settings(
    PERMISSOES_CENTRAL_ENABLED=True,
    ERP_FULL_ACCESS_USERS=[],
)
class CorporateReportApiTests(TestCase):
    def setUp(self):
        User = get_user_model()
        self.user = User.objects.create_user(
            username="member", password="test", first_name="Test", last_name="Member",
            email="member@example.test",
        )
        self.other = User.objects.create_user(
            username="other", password="test", first_name="Other", last_name="Member",
            email="other@example.test",
        )
        PerfilUsuario.objects.create(usuario=self.user, cadastro_confirmado_em=timezone.now())
        PerfilUsuario.objects.create(usuario=self.other, cadastro_confirmado_em=timezone.now())
        self.technician = Tecnico.objects.create(
            nome="Relatório Pessoa",
            email="report.person@example.test",
            ad_username="report.person",
            ativo=True,
        )
        self.client = Client()
        self.client.force_login(self.user)
        for code in (
            CodigoPermissao.ERP_ACESSAR,
            CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
        ):
            PermissaoUsuarioOverride.objects.create(
                usuario=self.user, codigo=code, estado=EstadoPermissaoUsuario.PERMITIR
            )

    def grant(self, user, code, state=EstadoPermissaoUsuario.PERMITIR):
        PermissaoUsuarioOverride.objects.update_or_create(
            usuario=user, codigo=code, defaults={"estado": state}
        )

    def request_data(self):
        today = timezone.localdate().isoformat()
        return {
            "owner": self.technician.nome,
            "company": "controlsul",
            "lines": [{
                    "id": "meal-1",
                    "category": "Alimentação",
                    "date": today,
                    "place": "Refeitório de teste",
                    "why": "Atendimento externo",
                    "amount": "42.35",
                    "payer": "Empresa",
                    "files": [],
                }],
        }

    def test_corporate_review_permissions_versions_and_settlement(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR)
        data = self.request_data()
        doc = criar_solicitacao_corporativa(origem="despesas_avulsas", modalidade="alimentacao",
                                             criado_por=self.user, dados_formulario=data)
        send = reverse("relatorios:corporate_request_submit", args=[doc.pk])
        self.assertEqual(self.client.post(send).status_code, 200)
        path = reverse("relatorios:corporate_review", args=[doc.pk])
        record = self.client.get(path).json()
        def post(action, expected=200, **args):
            response = self.client.post(path, {"action": action, "version": record["updatedAt"],
                                                "note": "Teste", **args}, content_type="application/json")
            self.assertEqual(response.status_code, expected, response.content[:200])
            if expected == 200:
                record.update(response.json())
        post("approve", 403)
        for code in ("financeiro.acessar", "financeiro.alterar_valores", "financeiro.alterar_itens",
                     "relatorios.aprovar", "relatorios.rejeitar", "relatorios.reabrir", "relatorios.devolver_ajuste"):
            self.grant(self.user, code)
        line = record["lines"][0]["id"]
        post("approve", 400)
        post("partial", 400, item=line, amount="42.36")
        post("remove", item=line)
        post("restore", item=line)
        post("partial", item=line, amount="32.10")
        post("approve", 409, version="anterior")
        post("approve")
        self.assertEqual(record["summary"]["balance"], "32.10")
        self.assertEqual(record["summary"]["removed"], "10.25")
        first_snapshot = SnapshotFinanceiroCorporativo.objects.get(solicitacao=doc, versao=1)
        self.assertEqual(first_snapshot.status_final, StatusSolicitacaoCorporativa.APROVADO)
        final = self.client.get(reverse("relatorios:corporate_final", args=[doc.pk]))
        self.assertEqual(final.status_code, 200)
        self.assertTrue(final.json()["final"])
        self.assertEqual(final.json()["actions"], [])
        self.assertEqual(final.json()["summary"]["balance"], "32.10")
        post("accept", 403, item=line)
        post("reopen")
        post("adjust")
        self.assertEqual(self.client.post(send).status_code, 200)
        record.update(self.client.get(path).json())
        self.assertIsNone(record["lines"][0]["decision"])
        post("reject")
        self.assertEqual(record["summary"]["approved"], "0.00")
        self.assertIsNone(record["summary"]["balance"])
        rejected_snapshot = SnapshotFinanceiroCorporativo.objects.get(solicitacao=doc, versao=2)
        self.assertEqual(rejected_snapshot.status_final, StatusSolicitacaoCorporativa.REJEITADO)
        self.assertEqual(rejected_snapshot.payload["totals"]["removed"], "42.35")
        self.assertEqual(first_snapshot.checksum, SnapshotFinanceiroCorporativo.objects.get(
            solicitacao=doc, versao=1
        ).checksum)
        self.client.force_login(self.other)
        self.assertIn(self.client.get(path).status_code, (403, 404))

    def test_final_consultation_and_internal_pdf_distinguish_employee_reimbursement_and_balance(self):
        data = self.request_data()
        data["lines"][0]["payer"] = "Colaborador"
        doc = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao",
            criado_por=self.user, dados_formulario=data,
        )
        attachment = AnexoSolicitacaoCorporativa.objects.create(
            solicitacao=doc, chave_formulario="meal-1", nome_original="recibo.pdf",
            tipo_mime="application/pdf", tamanho_bytes=19, sha256="a" * 64,
            arquivo=SimpleUploadedFile("recibo.pdf", b"%PDF-snapshot-fixture"),
            enviado_por=self.user,
        )
        self.addCleanup(lambda: attachment.arquivo.delete(save=False))
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.grant(self.user, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.grant(self.user, CodigoPermissao.FINANCEIRO_ALTERAR_VALORES)
        self.grant(self.user, CodigoPermissao.RELATORIOS_APROVAR)
        self.assertEqual(self.client.post(reverse(
            "relatorios:corporate_request_submit", args=[doc.pk]
        )).status_code, 200)

        review_url = reverse("relatorios:corporate_review", args=[doc.pk])
        record = self.client.get(review_url).json()
        for action in ("accept", "approve"):
            response = self.client.post(review_url, {
                "action": action, "version": record["updatedAt"], "item": record["lines"][0]["id"],
            }, content_type="application/json")
            self.assertEqual(response.status_code, 200, response.content[:200])
            record.update(response.json())

        final = self.client.get(reverse("relatorios:corporate_final", args=[doc.pk])).json()
        self.assertEqual(final["summary"]["employee"], "42.35")
        self.assertEqual(final["summary"]["balance"], "42.35")
        self.assertEqual(final["summary"]["balanceLabel"], "A reembolsar ao colaborador")

        captured = {}
        class FakeHTML:
            def __init__(self, *, string, base_url):
                captured["html"] = string

            def write_pdf(self):
                return b"%PDF-corporate-final-fixture"

        with patch.dict(sys.modules, {"weasyprint": SimpleNamespace(HTML=FakeHTML)}):
            response = self.client.get(reverse("relatorios:corporate_final_pdf", args=[doc.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        self.assertIn("private, no-store", response["Cache-Control"])
        self.assertIn("A reembolsar ao colaborador", captured["html"])
        self.assertIn("Reembolso aprovado ao colaborador", captured["html"])
        self.assertEqual(b"".join(response.streaming_content), b"%PDF-corporate-final-fixture")

    def test_final_snapshot_is_source_for_consultation_pdf_and_dashboard_after_reopen(self):
        data = self.request_data()
        doc = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao",
            criado_por=self.user, dados_formulario=data,
        )
        attachment = AnexoSolicitacaoCorporativa.objects.create(
            solicitacao=doc, chave_formulario="meal-1", nome_original="recibo.pdf",
            tipo_mime="application/pdf", tamanho_bytes=19, sha256="a" * 64,
            arquivo=SimpleUploadedFile("recibo.pdf", b"%PDF-snapshot-fixture"),
            enviado_por=self.user,
        )
        self.addCleanup(lambda: attachment.arquivo.delete(save=False))
        for code in (
            CodigoPermissao.RELATORIOS_VISUALIZAR,
            CodigoPermissao.FINANCEIRO_ACESSAR,
            CodigoPermissao.FINANCEIRO_ALTERAR_VALORES,
            CodigoPermissao.RELATORIOS_APROVAR,
            CodigoPermissao.RELATORIOS_REABRIR,
        ):
            self.grant(self.user, code)
        self.assertEqual(self.client.post(reverse(
            "relatorios:corporate_request_submit", args=[doc.pk]
        )).status_code, 200)
        review_url = reverse("relatorios:corporate_review", args=[doc.pk])
        record = self.client.get(review_url).json()
        for action in ("accept", "approve"):
            response = self.client.post(review_url, {
                "action": action, "version": record["updatedAt"], "item": record["lines"][0]["id"],
            }, content_type="application/json")
            self.assertEqual(response.status_code, 200, response.content[:200])
            record.update(response.json())

        first = SnapshotFinanceiroCorporativo.objects.get(solicitacao=doc, versao=1)
        self.assertEqual(first.payload["totals"]["approved"], "42.35")
        original_checksum = first.checksum
        self.assertEqual(list(first.anexos.values_list("pk", flat=True)), [attachment.pk])
        snapshot_attachment = first.anexos.through.objects.get(snapshot=first, anexo=attachment)
        with self.assertRaises(ValidationError):
            snapshot_attachment.delete()
        line = doc.itens.get()
        SolicitacaoCorporativa.objects.filter(pk=doc.pk).update(finalidade="Alteração posterior")
        type(line).objects.filter(pk=line.pk).update(valor_solicitado="99.00")

        final = self.client.get(reverse("relatorios:corporate_final", args=[doc.pk])).json()
        self.assertEqual(final["snapshotVersion"], 1)
        self.assertEqual(final["snapshotChecksum"], original_checksum)
        self.assertEqual(final["requestedTotal"], "42.35")
        self.assertEqual(final["summary"]["approved"], "42.35")
        self.assertEqual(final["lines"][0]["amount"], "42.35")

        from analytics_lab.dashboard_rows import corporate_rows
        row = next(corporate_rows(self.user, financial=True))
        self.assertEqual(row["cents"], 4235)
        self.assertEqual(row["approvedCents"], 4235)

        captured = {}
        class FakeHTML:
            def __init__(self, *, string, base_url):
                captured["html"] = string

            def write_pdf(self):
                return b"%PDF-snapshot"

        with patch.dict(sys.modules, {"weasyprint": SimpleNamespace(HTML=FakeHTML)}):
            pdf = self.client.get(reverse("relatorios:corporate_final_pdf", args=[doc.pk]))
        self.assertEqual(pdf.status_code, 200)
        self.assertIn("R$ 42.35", captured["html"])
        self.assertNotIn("R$ 99.00", captured["html"])

        record = self.client.get(review_url).json()
        reopened = self.client.post(review_url, {
            "action": "reopen", "version": record["updatedAt"], "note": "Reabertura de teste",
        }, content_type="application/json")
        self.assertEqual(reopened.status_code, 200)
        self.assertEqual(SnapshotFinanceiroCorporativo.objects.filter(solicitacao=doc).count(), 1)
        self.assertEqual(SnapshotFinanceiroCorporativo.objects.get(pk=first.pk).checksum, original_checksum)
        delete = self.client.delete(reverse(
            "relatorios:corporate_attachment_delete", args=[doc.pk, attachment.pk]
        ))
        self.assertEqual(delete.status_code, 409)
        self.assertTrue(attachment.arquivo.storage.exists(attachment.arquivo.name))

        record = reopened.json()
        for action in ("accept", "approve"):
            response = self.client.post(review_url, {
                "action": action, "version": record["updatedAt"], "item": record["lines"][0]["id"],
            }, content_type="application/json")
            self.assertEqual(response.status_code, 200, response.content[:200])
            record.update(response.json())
        snapshots = list(SnapshotFinanceiroCorporativo.objects.filter(solicitacao=doc).order_by("versao"))
        self.assertEqual([snapshot.versao for snapshot in snapshots], [1, 2])
        self.assertEqual(snapshots[0].checksum, original_checksum)
        self.assertEqual(snapshots[1].payload["totals"]["approved"], "99.00")
        self.assertEqual(list(snapshots[1].anexos.values_list("pk", flat=True)), [attachment.pk])
        with self.assertRaises(ValidationError):
            snapshots[0].delete()

    def test_snapshot_checksum_corruption_blocks_final_financial_response(self):
        data = self.request_data()
        doc = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao",
            criado_por=self.user, dados_formulario=data,
        )
        for code in (CodigoPermissao.RELATORIOS_VISUALIZAR, CodigoPermissao.FINANCEIRO_ACESSAR,
                     CodigoPermissao.FINANCEIRO_ALTERAR_VALORES, CodigoPermissao.RELATORIOS_APROVAR):
            self.grant(self.user, code)
        self.client.post(reverse("relatorios:corporate_request_submit", args=[doc.pk]))
        path = reverse("relatorios:corporate_review", args=[doc.pk])
        record = self.client.get(path).json()
        for action in ("accept", "approve"):
            response = self.client.post(path, {
                "action": action, "version": record["updatedAt"], "item": record["lines"][0]["id"],
            }, content_type="application/json")
            record.update(response.json())
        snapshot = SnapshotFinanceiroCorporativo.objects.get(solicitacao=doc)
        payload = dict(snapshot.payload)
        payload["totals"] = dict(payload["totals"], approved="0.01")
        SnapshotFinanceiroCorporativo.objects.filter(pk=snapshot.pk).update(payload=payload)
        response = self.client.get(reverse("relatorios:corporate_final", args=[doc.pk]))
        self.assertEqual(response.status_code, 500)

    def test_snapshot_migration_backfills_final_records_and_is_idempotent(self):
        doc = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao",
            criado_por=self.user, dados_formulario=self.request_data(),
        )
        item = doc.itens.get()
        attachment = AnexoSolicitacaoCorporativa.objects.create(
            solicitacao=doc, chave_formulario=item.chave_formulario,
            nome_original="migration-receipt.pdf", tipo_mime="application/pdf",
            tamanho_bytes=19, sha256="b" * 64,
            arquivo=SimpleUploadedFile("migration-receipt.pdf", b"%PDF-migration"),
            enviado_por=self.user,
        )
        self.addCleanup(lambda: attachment.arquivo.delete(save=False))
        SolicitacaoCorporativa.objects.filter(pk=doc.pk).update(status="aprovado")
        HistoricoSolicitacaoCorporativa.objects.create(
            solicitacao=doc, ator=self.user, evento="conferencia",
            detalhes={"status": "aprovado", "action": "approve",
                      "decisions": {str(item.pk): {"action": "approve", "amount": "42.35"}}},
        )

        migration = import_module("relatorios.migrations.0071_snapshot_financeiro_corporativo")
        from django.apps import apps
        migration.backfill_final_snapshots(apps, SimpleNamespace(connection=connection))
        snapshot = SnapshotFinanceiroCorporativo.objects.get(solicitacao=doc)
        doc.refresh_from_db()
        self.assertEqual(snapshot.payload["totals"]["approved"], "42.35")
        self.assertEqual(snapshot.finalizado_por, self.user)
        self.assertEqual(list(snapshot.anexos.values_list("pk", flat=True)), [attachment.pk])
        from relatorios.services.corporate_review import latest_final_snapshot
        self.assertEqual(latest_final_snapshot(doc).pk, snapshot.pk)
        migration.backfill_final_snapshots(apps, SimpleNamespace(connection=connection))
        self.assertEqual(SnapshotFinanceiroCorporativo.objects.filter(solicitacao=doc).count(), 1)

    @skipIf(sys.platform == "win32", "requires the Linux WeasyPrint runtime")
    def test_final_internal_pdf_renders_with_real_weasyprint(self):
        data = self.request_data()
        data["lines"][0]["payer"] = "Colaborador"
        doc = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao",
            criado_por=self.user, dados_formulario=data,
        )
        for code in (
            CodigoPermissao.RELATORIOS_VISUALIZAR,
            CodigoPermissao.FINANCEIRO_ACESSAR,
            CodigoPermissao.FINANCEIRO_ALTERAR_VALORES,
            CodigoPermissao.RELATORIOS_APROVAR,
        ):
            self.grant(self.user, code)
        self.assertEqual(self.client.post(reverse(
            "relatorios:corporate_request_submit", args=[doc.pk]
        )).status_code, 200)
        review_url = reverse("relatorios:corporate_review", args=[doc.pk])
        record = self.client.get(review_url).json()
        for action in ("accept", "approve"):
            response = self.client.post(review_url, {
                "action": action, "version": record["updatedAt"], "item": record["lines"][0]["id"],
            }, content_type="application/json")
            self.assertEqual(response.status_code, 200, response.content[:200])
            record.update(response.json())

        response = self.client.get(reverse("relatorios:corporate_final_pdf", args=[doc.pk]))
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response["Content-Type"], "application/pdf")
        content = b"".join(response.streaming_content)
        self.assertTrue(content.startswith(b"%PDF-"))
        self.assertGreater(len(content), 1000)

    def test_draft_is_persisted_and_submission_creates_independent_request(self):
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": self.request_data()}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        request_id = response.json()["id"]
        saved = SolicitacaoCorporativa.objects.get(pk=request_id)
        self.assertEqual(saved.status, StatusSolicitacaoCorporativa.RASCUNHO)
        self.assertEqual(saved.dados_formulario["lines"][0]["amount"], "42.35")
        self.assertEqual(saved.identificador, "DA-0001")
        self.assertEqual(saved.itens.count(), 1)
        self.assertEqual(str(saved.itens.get().valor_solicitado), "42.35")
        self.assertTrue(saved.historico.filter(evento="criada").exists())

        response = self.client.post(reverse(
            "relatorios:corporate_request_submit", args=[request_id]
        ))
        self.assertEqual(response.status_code, 200, response.content)
        saved.refresh_from_db()
        self.assertEqual(saved.status, StatusSolicitacaoCorporativa.CONFERENCIA)
        self.assertEqual(saved.itens.count(), 1)
        self.assertEqual(str(saved.itens.get().valor_solicitado), "42.35")
        self.assertEqual(saved.itens.get().pagador, "colaborador")
        self.assertEqual(RelatorioTecnico.objects.count(), 0)

    def test_create_only_permission_can_load_own_draft_without_global_report_view(self):
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": self.request_data()}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        request_id = response.json()["id"]

        listing = self.client.get(reverse("relatorios:corporate_requests"), {"origem": "despesas_avulsas", "modalidade": "alimentacao"})
        self.assertEqual(listing.status_code, 200)
        self.assertEqual([item["id"] for item in listing.json()["items"]], [request_id])
        detail = self.client.get(reverse("relatorios:corporate_request_detail", args=[request_id]))
        self.assertEqual(detail.status_code, 200)

        self.grant(self.other, CodigoPermissao.ERP_ACESSAR)
        self.client.force_login(self.other)
        invisible = self.client.get(reverse("relatorios:corporate_requests"), {"origem": "despesas_avulsas"})
        self.assertEqual(invisible.status_code, 200)
        self.assertEqual(invisible.json()["items"], [])
        self.assertEqual(
            self.client.get(reverse("relatorios:corporate_request_detail", args=[request_id])).status_code,
            404,
        )

    def test_corporate_list_paginates_and_keeps_global_status_counts_without_n_plus_one(self):
        self.grant(self.user, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR_ALHEIOS)
        for index in range(30):
            doc = criar_solicitacao_corporativa(
                origem="despesas_avulsas", modalidade="alimentacao", criado_por=self.user,
                dados_formulario={"owner": self.technician.nome, "lines": []},
            )
            doc.status = (StatusSolicitacaoCorporativa.CONFERENCIA if index % 3 == 0
                          else StatusSolicitacaoCorporativa.RASCUNHO)
            doc.save(update_fields=["status"])

        url = reverse("relatorios:corporate_requests")
        with CaptureQueriesContext(connection) as first_queries:
            first = self.client.get(url, {"page": 1, "page_size": 1})
        with CaptureQueriesContext(connection) as second_queries:
            second = self.client.get(url, {"page": 1, "page_size": 25})

        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(len(first.json()["items"]), 1)
        self.assertEqual(len(second.json()["items"]), 25)
        self.assertEqual(first.json()["total"], 30)
        self.assertEqual(first.json()["statusCounts"][StatusSolicitacaoCorporativa.CONFERENCIA], 10)
        self.assertTrue(first.json()["hasNext"])
        self.assertFalse(first.json()["hasPrevious"])
        self.assertLessEqual(len(second_queries), len(first_queries) + 1)

    def test_owner_scoped_listing_prefetches_page_without_per_record_queries(self):
        for _ in range(30):
            criar_solicitacao_corporativa(
                origem="despesas_avulsas", modalidade="alimentacao", criado_por=self.user,
                dados_formulario={"owner": self.technician.nome, "lines": []},
            )
        url = reverse("relatorios:corporate_requests")
        with CaptureQueriesContext(connection) as first_queries:
            first = self.client.get(url, {"page": 1, "page_size": 1})
        with CaptureQueriesContext(connection) as second_queries:
            second = self.client.get(url, {"page": 1, "page_size": 25})
        self.assertEqual(first.status_code, 200)
        self.assertEqual(second.status_code, 200)
        self.assertEqual(first.json()["total"], 30)
        self.assertEqual(len(first.json()["items"]), 1)
        self.assertEqual(len(second.json()["items"]), 25)
        self.assertLessEqual(len(second_queries), len(first_queries) + 1)

    def test_corporate_review_batches_item_and_attachment_lookups(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.grant(self.user, CodigoPermissao.FINANCEIRO_ACESSAR)
        created = []
        for count in (1, 30):
            data = self.request_data()
            template = data["lines"][0]
            data["lines"] = [{**template, "id": f"meal-{index}", "amount": "42.35"}
                              for index in range(count)]
            doc = criar_solicitacao_corporativa(
                origem="despesas_avulsas", modalidade="alimentacao", criado_por=self.user,
                dados_formulario=data,
            )
            doc.status = StatusSolicitacaoCorporativa.CONFERENCIA
            doc.save(update_fields=["status"])
            created.append(doc)

        url = reverse("relatorios:corporate_review", args=[created[0].pk])
        with CaptureQueriesContext(connection) as one_queries:
            one = self.client.get(url)
        url = reverse("relatorios:corporate_review", args=[created[1].pk])
        with CaptureQueriesContext(connection) as many_queries:
            many = self.client.get(url)

        self.assertEqual(one.status_code, 200)
        self.assertEqual(many.status_code, 200)
        self.assertEqual(len(one.json()["lines"]), 1)
        self.assertEqual(len(many.json()["lines"]), 30)
        self.assertLessEqual(len(many_queries), len(one_queries) + 1)

    def test_modality_ids_are_independent_and_never_reused_after_deletion(self):
        created = []
        for modality in ("alimentacao", "hotel", "estacionamento", "uber", "quilometragem"):
            request = criar_solicitacao_corporativa(
                origem="despesas_avulsas", modalidade=modality, criado_por=self.user, dados_formulario={},
            )
            created.append(request)
        partners = criar_solicitacao_corporativa(
            origem="clientes_parceiros", modalidade="clientes_parceiros", criado_por=self.user,
            dados_formulario={},
        )
        self.assertEqual([item.identificador for item in created],
                         ["DA-0001", "DH-0001", "DE-0001", "DU-0001", "DKM-0001"])
        self.assertEqual(partners.identificador, "DCP-0001")
        created[0].delete()
        next_food = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao", criado_por=self.user, dados_formulario={},
        )
        self.assertEqual(next_food.identificador, "DA-0002")

    def test_modality_is_immutable_and_mixed_categories_are_rejected(self):
        request = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao", criado_por=self.user, dados_formulario={},
        )
        request.modalidade = "hotel"
        with self.assertRaises(ValidationError):
            request.save()
        payload = self.request_data()
        payload["lines"].append({"id": "hotel-2", "category": "Hospedagem"})
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": payload}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 400)
        self.assertEqual(SolicitacaoCorporativa.objects.count(), 1)

    def test_kilometer_request_rejects_attachment_at_backend(self):
        today = timezone.localdate().isoformat()
        payload = {"lines": [{"id": "km-attachment", "category": "Quilometragem", "date": today,
                    "origin": "A", "destination": "B", "why": "Rota", "initial": "1", "final": "2"}]}
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "quilometragem", "data": payload}),
            content_type="application/json",
        )
        request_id = response.json()["id"]
        uploaded = self.client.post(
            reverse("relatorios:corporate_attachment_upload", args=[request_id]),
            data={"key": "km-attachment", "file": SimpleUploadedFile("km.pdf", b"%PDF-1.4", content_type="application/pdf")},
        )
        self.assertEqual(uploaded.status_code, 400)
        self.assertFalse(SolicitacaoCorporativa.objects.get(pk=request_id).anexos.exists())

    def test_server_search_filters_by_modality_identifier_and_status(self):
        first = criar_solicitacao_corporativa(origem="despesas_avulsas", modalidade="alimentacao",
                                              criado_por=self.user, dados_formulario={})
        criar_solicitacao_corporativa(origem="despesas_avulsas", modalidade="hotel",
                                      criado_por=self.user, dados_formulario={})
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR)
        response = self.client.get(reverse("relatorios:corporate_requests"), {"q": first.identificador,
                                     "modalidade": "alimentacao", "status": "rascunho"})
        self.assertEqual(response.status_code, 200)
        self.assertEqual([row["identifier"] for row in response.json()["items"]], [first.identificador])
        self.assertEqual(response.json()["items"][0]["itemCount"], 0)
        self.assertIn("schemaVersion", response.json())

    def test_draft_can_be_edited_but_submitted_request_is_locked(self):
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": self.request_data()}),
            content_type="application/json",
        )
        request_id = response.json()["id"]
        changed = self.request_data()
        changed["company"] = "fiscalmax"
        response = self.client.put(
            reverse("relatorios:corporate_request_detail", args=[request_id]),
            data=json.dumps({"data": changed}), content_type="application/json",
        )
        self.assertEqual(response.status_code, 200, response.content)
        self.assertEqual(
            SolicitacaoCorporativa.objects.get(pk=request_id).dados_formulario["company"],
            "fiscalmax",
        )
        response = self.client.post(reverse("relatorios:corporate_request_submit", args=[request_id]))
        self.assertEqual(response.status_code, 200, response.content)
        response = self.client.put(
            reverse("relatorios:corporate_request_detail", args=[request_id]),
            data=json.dumps({"data": changed}), content_type="application/json",
        )
        self.assertEqual(response.status_code, 409)

    def test_type_permission_denial_blocks_direct_create_endpoint(self):
        PermissaoUsuarioOverride.objects.filter(
            usuario=self.user,
            codigo=CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
        ).update(estado=EstadoPermissaoUsuario.NEGAR)
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": {}}),
            content_type="application/json",
            raise_request_exception=False,
        )
        self.assertEqual(response.status_code, 403)
        self.assertEqual(SolicitacaoCorporativa.objects.count(), 0)

    def test_revoked_creation_capability_blocks_catalog_edit_upload_and_submit(self):
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": self.request_data()}),
            content_type="application/json",
        )
        request_id = response.json()["id"]
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR_DESPESAS_AVULSAS,
                   EstadoPermissaoUsuario.NEGAR)

        catalog = self.client.get(reverse("relatorios:corporate_catalog"), {"origem": "despesas_avulsas"},
                                  raise_request_exception=False)
        edit = self.client.put(
            reverse("relatorios:corporate_request_detail", args=[request_id]),
            data=json.dumps({"data": self.request_data()}), content_type="application/json",
            raise_request_exception=False,
        )
        upload = self.client.post(
            reverse("relatorios:corporate_attachment_upload", args=[request_id]),
            data={"key": "meal-1", "file": SimpleUploadedFile("r.pdf", b"%PDF-1.4", content_type="application/pdf")},
            raise_request_exception=False,
        )
        submit = self.client.post(
            reverse("relatorios:corporate_request_submit", args=[request_id]),
            raise_request_exception=False,
        )
        self.assertEqual([catalog.status_code, edit.status_code, upload.status_code, submit.status_code],
                         [403, 403, 403, 403])
        saved = SolicitacaoCorporativa.objects.get(pk=request_id)
        self.assertEqual(saved.status, StatusSolicitacaoCorporativa.RASCUNHO)
        self.assertEqual(saved.itens.count(), 1)

    def test_another_user_cannot_read_or_edit_owned_request(self):
        request = criar_solicitacao_corporativa(origem="despesas_avulsas", modalidade="alimentacao",
                                                criado_por=self.other, dados_formulario={"private": True})
        response = self.client.get(reverse("relatorios:corporate_request_detail", args=[request.pk]),
                                   raise_request_exception=False)
        self.assertEqual(response.status_code, 404)

    def test_explicit_read_denial_hides_even_the_requester_draft(self):
        request = criar_solicitacao_corporativa(origem="despesas_avulsas", modalidade="alimentacao",
                                                criado_por=self.user, dados_formulario={"private": True})
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR, EstadoPermissaoUsuario.NEGAR)
        response = self.client.get(reverse("relatorios:corporate_request_detail", args=[request.pk]),
                                   raise_request_exception=False)
        self.assertEqual(response.status_code, 404)

    def test_km_uses_existing_reimbursement_policy_and_odometer_delta(self):
        today = timezone.localdate().isoformat()
        payload = {
            "owner": self.technician.nome,
            "company": "controlsul",
            "car": "Sedan",
            "plate": "ABC1234",
            "lines": [{
                    "id": "km-1", "date": today, "origin": "Base", "destination": "Unidade",
                    "category": "Quilometragem",
                    "why": "Atendimento", "initial": "1000", "final": "1025.50", "files": [],
                }],
        }
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "quilometragem", "data": payload}),
            content_type="application/json",
        )
        request_id = response.json()["id"]
        response = self.client.post(reverse(
            "relatorios:corporate_request_submit", args=[request_id]
        ))
        self.assertEqual(response.status_code, 200, response.content)
        item = SolicitacaoCorporativa.objects.get(pk=request_id).itens.get()
        self.assertEqual(str(item.km_percorrido), "25.50")
        self.assertEqual(str(item.tarifa_km_snapshot), "1.3500")
        self.assertEqual(str(item.valor_solicitado), "34.43")

    def test_clients_and_partners_submission_persists_its_own_contract(self):
        self.grant(self.user, CodigoPermissao.RELATORIOS_CRIAR_CLIENTES_PARCEIROS)
        today = timezone.localdate().isoformat()
        payload = {
            "owner": self.technician.nome,
            "company": "controlsul",
            "client": "Parceiro de teste",
            "city": "Curitiba - PR",
            "start": today,
            "end": today,
            "purpose": "Atividade institucional",
            "team": [],
            "lines": [{
                "id": "partner-meal-1", "category": "Alimentação", "date": today,
                "place": "Restaurante de teste", "why": "Reunião com parceiro",
                "amount": "86.20", "payer": "Empresa", "docType": "Recibo",
                "docNumber": "R-001", "files": [],
            }],
        }
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "clientes_parceiros", "modalidade": "clientes_parceiros", "data": payload}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        request_id = response.json()["id"]
        response = self.client.post(reverse("relatorios:corporate_request_submit", args=[request_id]))
        self.assertEqual(response.status_code, 200, response.content)

        saved = SolicitacaoCorporativa.objects.get(pk=request_id)
        self.assertEqual(saved.origem, "clientes_parceiros")
        self.assertEqual(saved.cliente_nome, "Parceiro de teste")
        self.assertEqual(saved.itens.get().pagador, "empresa")
        self.assertEqual(str(saved.itens.get().valor_solicitado), "86.20")
        self.assertEqual(RelatorioTecnico.objects.count(), 0)

    def test_hotel_checkout_must_be_later_than_checkin(self):
        today = timezone.localdate().isoformat()
        payload = self.request_data()
        payload["lines"] = [{"category": "Hospedagem",
            "id": "hotel-1", "date": today, "place": "Hotel de teste", "why": "Atendimento",
            "amount": "280.00", "checkin": today, "checkout": today, "files": [],
        }]
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "hotel", "data": payload}),
            content_type="application/json",
        )
        request_id = response.json()["id"]
        response = self.client.post(reverse("relatorios:corporate_request_submit", args=[request_id]))
        self.assertEqual(response.status_code, 400)
        self.assertIn("saída", response.json()["error"])
        saved = SolicitacaoCorporativa.objects.get(pk=request_id)
        self.assertEqual(saved.status, StatusSolicitacaoCorporativa.RASCUNHO)
        self.assertEqual(saved.itens.count(), 1)

    def test_attachment_is_bound_to_draft_line_and_preview_is_authenticated(self):
        payload = self.request_data()
        payload["lines"][0]["id"] = "stable-meal-key"
        response = self.client.post(
            reverse("relatorios:corporate_requests"),
            data=json.dumps({"origem": "despesas_avulsas", "modalidade": "alimentacao", "data": payload}),
            content_type="application/json",
        )
        self.assertEqual(response.status_code, 201)
        request_id = response.json()["id"]
        uploaded = SimpleUploadedFile(
            "comprovante.pdf", b"%PDF-1.4\nfixture\n%%EOF", content_type="application/pdf"
        )
        response = self.client.post(
            reverse("relatorios:corporate_attachment_upload", args=[request_id]),
            data={"key": "stable-meal-key", "file": uploaded},
        )
        self.assertEqual(response.status_code, 201, response.content)
        attachment = SolicitacaoCorporativa.objects.get(pk=request_id).anexos.get()
        self.addCleanup(lambda: attachment.arquivo.delete(save=False))
        self.assertEqual(attachment.chave_formulario, "stable-meal-key")
        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR)
        self.grant(self.user, CodigoPermissao.FINANCEIRO_ACESSAR)
        self.grant(self.user, CodigoPermissao.RELATORIOS_DEVOLVER_AJUSTE)
        send = reverse("relatorios:corporate_request_submit", args=[request_id])
        result = self.client.post(send).json()
        path = reverse("relatorios:corporate_review", args=[request_id])
        self.assertEqual(self.client.post(path, {"action": "adjust", "version": result["updatedAt"],
                                                "note": "Complementar"}, content_type="application/json").status_code, 200)
        self.assertEqual(self.client.post(send).status_code, 200)
        attachment.refresh_from_db()
        self.assertEqual(attachment.item.chave_formulario, "stable-meal-key")

        preview = self.client.get(reverse(
            "relatorios:corporate_attachment_preview", args=[request_id, attachment.pk]
        ))
        self.assertEqual(preview.status_code, 200)
        self.assertEqual(b"".join(preview.streaming_content), b"%PDF-1.4\nfixture\n%%EOF")

        self.grant(self.user, CodigoPermissao.RELATORIOS_VISUALIZAR, EstadoPermissaoUsuario.NEGAR)
        denied = self.client.get(
            reverse("relatorios:corporate_attachment_preview", args=[request_id, attachment.pk]),
            raise_request_exception=False,
        )
        self.assertEqual(denied.status_code, 404)


@skipIf(connection.vendor != "postgresql", "A concorrência do contador exige PostgreSQL.")
class CorporateReferenceConcurrencyTests(TransactionTestCase):
    def test_parallel_creation_uses_unique_monotonic_identifiers(self):
        user = get_user_model().objects.create_user(username="parallel", password="test")
        workers = 8
        barrier = Barrier(workers)

        def create_one(_):
            close_old_connections()
            barrier.wait(timeout=10)
            item = criar_solicitacao_corporativa(
                origem="despesas_avulsas", modalidade="alimentacao", criado_por=user, dados_formulario={},
            )
            close_old_connections()
            return item.identificador

        with ThreadPoolExecutor(max_workers=workers) as pool:
            identifiers = list(pool.map(create_one, range(workers)))
        self.assertEqual(len(set(identifiers)), workers)
        self.assertEqual(set(identifiers), {f"DA-{number:04d}" for number in range(1, workers + 1)})


@skipIf(connection.vendor != "postgresql", "Finalização concorrente exige os locks de linha do PostgreSQL.")
class CorporateSnapshotConcurrencyTests(TransactionTestCase):
    def test_parallel_final_decisions_create_one_version_only(self):
        from relatorios.services.corporate_review import decide

        user = get_user_model().objects.create_user(username="snapshot-parallel", password="test")
        for code in (CodigoPermissao.FINANCEIRO_ACESSAR, CodigoPermissao.RELATORIOS_APROVAR,
                     CodigoPermissao.RELATORIOS_REJEITAR):
            PermissaoUsuarioOverride.objects.create(
                usuario=user, codigo=code, estado=EstadoPermissaoUsuario.PERMITIR
            )
        doc = criar_solicitacao_corporativa(
            origem="despesas_avulsas", modalidade="alimentacao", criado_por=user,
            dados_formulario={"owner": "", "company": "controlsul", "lines": [{
                "id": "parallel-item", "category": "Alimentação", "amount": "18.50",
                "payer": "Colaborador", "date": timezone.localdate().isoformat(),
            }]},
        )
        line = doc.itens.get()
        doc.status = StatusSolicitacaoCorporativa.CONFERENCIA
        doc.save(update_fields=["status", "atualizado_em"])
        doc.historico.create(evento="conferencia", detalhes={
            "decisions": {str(line.pk): {"action": "accept", "amount": "18.50", "note": "ok", "policy": None}}
        })
        barrier = Barrier(2)

        def finalize(action):
            close_old_connections()
            barrier.wait(timeout=10)
            try:
                return decide(doc, user, {"action": action, "note": "decisão concorrente"}).status
            except Exception as exc:
                return type(exc).__name__
            finally:
                close_old_connections()

        with ThreadPoolExecutor(max_workers=2) as pool:
            outcomes = list(pool.map(finalize, ("approve", "reject")))
        self.assertEqual(len(outcomes), 2)
        self.assertEqual(SnapshotFinanceiroCorporativo.objects.filter(solicitacao=doc).count(), 1)
        self.assertEqual(SnapshotFinanceiroCorporativo.objects.get(solicitacao=doc).versao, 1)
