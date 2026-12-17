import json

from django.contrib.auth import get_user_model
from django.contrib.auth.models import AnonymousUser
from django.core.exceptions import ValidationError
from django.test import RequestFactory, TestCase, SimpleTestCase, override_settings

from .forms import CidadeAtendimentoForm
from .models import (
    CidadeAtendimento,
    CidadeInternacional,
    DivisaoAdministrativaInternacional,
    PaisInternacional,
    RelatorioTecnico,
    TipoLocalidade,
)
from .services.maps_service import buscar_endereco
from .services.politica_valor_service import resolver_politica_despesa
from .services.snapshot_service import _cidade_atendimento_payload
from .views import cidades_internacionais_json


class LocalidadeInternacionalFormTests(TestCase):
    @classmethod
    def setUpTestData(cls):
        cls.argentina = PaisInternacional.objects.create(
            codigo_iso="AR", nome="Argentina", geoname_id=3865483
        )
        cls.misiones = DivisaoAdministrativaInternacional.objects.create(
            pais=cls.argentina,
            codigo="14",
            nome="Misiones",
            geoname_id=3430657,
        )
        cls.cidade = CidadeInternacional.objects.create(
            pais=cls.argentina,
            divisao=cls.misiones,
            geoname_id=3427360,
            nome="Puerto Iguazú",
            latitude="-25.5991",
            longitude="-54.5736",
        )

    def _form_data(self, *, pais="AR", divisao=None, cidade=None):
        return {
            "pais_iso": pais,
            "divisao_internacional": str(divisao if divisao is not None else self.misiones.pk),
            "municipio": "",
            "cidade_internacional": str(cidade if cidade is not None else self.cidade.pk),
            "cidade": str(self.cidade),
            "uf": "",
            "tipo_localidade": "internacional",
            "endereco": "",
            "ordem": "0",
            "observacao": "",
        }

    def test_form_valida_cidade_na_hierarquia_correta(self):
        form = CidadeAtendimentoForm(self._form_data())
        self.assertTrue(form.is_valid(), form.errors)
        cidade = form.save(commit=False)
        self.assertEqual(cidade.cidade_internacional, self.cidade)
        self.assertIsNone(cidade.municipio)
        self.assertEqual(cidade.uf, "")

    def test_rejeita_cidade_de_outro_pais(self):
        form = CidadeAtendimentoForm(self._form_data(pais="CL"))
        self.assertFalse(form.is_valid())

    def test_pais_e_divisao_sao_validados_no_modelo(self):
        chile = PaisInternacional.objects.create(
            codigo_iso="CL", nome="Chile", geoname_id=3895114
        )
        outra_divisao = DivisaoAdministrativaInternacional.objects.create(
            pais=chile, codigo="01", nome="Tarapacá", geoname_id=3870116
        )
        self.cidade.divisao = outra_divisao
        with self.assertRaisesMessage(ValidationError, "pertencer ao país selecionado"):
            self.cidade.save()

    def test_relatorio_principal_preserva_localidade_internacional_sem_uf(self):
        relatorio = RelatorioTecnico(cidade_internacional_atendimento=self.cidade)
        relatorio.sincronizar_municipio_atendimento()
        self.assertEqual(relatorio.cidade_atendimento, str(self.cidade))
        self.assertEqual(relatorio.uf_atendimento, "")
        self.assertEqual(relatorio.tipo_localidade_efetiva, TipoLocalidade.INTERNACIONAL)

    def test_payload_de_cidade_preserva_pais_divisao_e_coordenadas(self):
        cidade_atendimento = CidadeAtendimento(
            cidade_internacional=self.cidade,
            cidade=self.cidade.nome,
            tipo_localidade=TipoLocalidade.INTERNACIONAL,
        )
        payload = _cidade_atendimento_payload(cidade_atendimento)
        self.assertEqual(payload["nome"], str(self.cidade))
        self.assertEqual(payload["cidade_internacional"]["pais_iso"], "AR")
        self.assertEqual(payload["cidade_internacional"]["divisao"], "Misiones")
        self.assertEqual(payload["cidade_internacional"]["latitude"], "-25.5991")

    def test_api_pesquisa_normaliza_acentos_e_limita_hierarquia(self):
        user_model = get_user_model()
        user = user_model.objects.create_user(username="geo-test", password="test-password")
        factory = RequestFactory()
        request = factory.get(
            "/localidades/cidades/",
            {"pais": "AR", "divisao": self.misiones.pk, "q": "iguazu"},
        )
        request.user = user
        response = cidades_internacionais_json(request)
        self.assertEqual(response.status_code, 200)
        payload = json.loads(response.content)
        self.assertEqual([item["id"] for item in payload["data"]], [self.cidade.pk])
        request = factory.get(
            "/localidades/cidades/",
            {"pais": "CL", "divisao": self.misiones.pk, "q": "iguazu"},
        )
        request.user = user
        response = cidades_internacionais_json(request)
        self.assertEqual(response.status_code, 400)
        request = factory.get(
            "/localidades/cidades/",
            {"pais": "AR", "divisao": self.misiones.pk, "q": "iguazu"},
        )
        request.user = AnonymousUser()
        self.assertEqual(cidades_internacionais_json(request).status_code, 302)


class InternationalPolicyTests(SimpleTestCase):
    def test_domestic_policy_is_not_applied_to_foreign_or_mixed_itinerary(self):
        common = {"tipo_despesa": "hospedagem", "data": None, "cidade": "Porto Alegre"}
        self.assertIsNone(
            resolver_politica_despesa(**common, tipo_localidade="internacional")
        )
        self.assertIsNone(
            resolver_politica_despesa(**common, itinerario_internacional=True)
        )


@override_settings(MAPS_GEOCODE_PROVIDER="nominatim", MAPS_COUNTRYCODES="br")
class InternationalGeocodingTests(SimpleTestCase):
    def test_mixed_route_search_uses_south_american_scope_not_legacy_brazil_only(self):
        from unittest.mock import Mock, patch

        with patch("relatorios.services.maps_service.cache") as cache, patch(
            "relatorios.services.maps_service.requests.get"
        ) as get:
            cache.get.return_value = None
            get.return_value = Mock(
                status_code=200,
                json=lambda: [{"lat": "-25.5991", "lon": "-54.5736", "display_name": "Puerto Iguazú"}],
            )
            resultado = buscar_endereco(
                "Puerto Iguazú, Misiones, Argentina",
                modo="search",
                localidade="Cascavel — PR, Brasil; Puerto Iguazú — Misiones, Argentina",
            )
        self.assertTrue(resultado)
        self.assertEqual(
            get.call_args.kwargs["params"]["countrycodes"],
            "ar,bo,br,cl,co,ec,gy,pe,py,sr,uy,ve",
        )
