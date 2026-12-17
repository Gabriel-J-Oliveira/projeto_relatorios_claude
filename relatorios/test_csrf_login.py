import re

from django.contrib.auth import get_user_model
from django.test import Client, TestCase, override_settings
from django.urls import reverse
from django.utils.crypto import get_random_string


@override_settings(
    CSRF_FAILURE_VIEW="relatorios.views_csrf.csrf_failure",
    FORCE_SCRIPT_NAME="",
    LOGIN_URL="/login/",
)
class LoginCsrfRecoveryTests(TestCase):
    def setUp(self):
        self.client = Client(enforce_csrf_checks=True)
        get_user_model().objects.create_user(username="csrf-user", password="Test-password-123!")

    def csrf_token(self):
        response = self.client.get(reverse("login"))
        self.assertEqual(response.status_code, 200)
        match = re.search(rb'name="csrfmiddlewaretoken" value="([^"]+)"', response.content)
        self.assertIsNotNone(match)
        return match.group(1).decode()

    def test_login_page_sets_cookie_and_normal_login_succeeds(self):
        token = self.csrf_token()
        self.assertIn("csrftoken", self.client.cookies)
        response = self.client.post(reverse("login"), {
            "username": "csrf-user", "password": "Test-password-123!",
            "csrfmiddlewaretoken": token,
        })
        self.assertEqual(response.status_code, 302)

    @override_settings(CSRF_COOKIE_NAME="rv_v2_csrf")
    def test_login_page_guard_uses_the_configured_csrf_cookie_name(self):
        response = self.client.get(reverse("login"))
        self.assertEqual(response.status_code, 200)
        self.assertIn("const csrfCookieName = \"rv_v2_csrf\";", response.content.decode())
        self.assertIn("rv_v2_csrf", self.client.cookies)

    def test_invalid_credentials_remain_on_login_with_friendly_validation(self):
        token = self.csrf_token()
        response = self.client.post(reverse("login"), {
            "username": "csrf-user", "password": "wrong", "csrfmiddlewaretoken": token,
        })
        self.assertEqual(response.status_code, 200)
        self.assertContains(response, "Usuário ou senha inválidos.")

    def test_stale_token_redirects_to_fresh_login_and_keeps_safe_next(self):
        token = self.csrf_token()
        self.client.cookies["csrftoken"] = get_random_string(32)
        response = self.client.post(reverse("login"), {
            "username": "csrf-user", "password": "not-reused",
            "csrfmiddlewaretoken": token, "next": "/relatorios/",
        })
        self.assertEqual(response.status_code, 302)
        self.assertIn("csrf_refresh=1", response["Location"])
        self.assertIn("next=%2Frelatorios%2F", response["Location"])
        refreshed = self.client.get(response["Location"])
        self.assertEqual(refreshed.status_code, 200)
        self.assertContains(refreshed, "A página de acesso foi atualizada por segurança. Tente entrar novamente.")

    def test_missing_cookie_recovers_without_replaying_post(self):
        token = self.csrf_token()
        self.client.cookies.pop("csrftoken", None)
        response = self.client.post(reverse("login"), {
            "username": "csrf-user", "password": "not-reused", "csrfmiddlewaretoken": token,
        })
        self.assertEqual(response.status_code, 302)
        self.assertIn("csrf_refresh=1", response["Location"])
        self.assertFalse(self.client.session.get("_auth_user_id"))

    def test_two_login_tabs_recover_after_first_tab_rotates_csrf_cookie(self):
        first_tab = self.client
        first_token = self.csrf_token()
        second_tab = Client(enforce_csrf_checks=True)
        second_response = second_tab.get(reverse("login"))
        second_token = re.search(
            rb'name="csrfmiddlewaretoken" value="([^"]+)"', second_response.content
        ).group(1).decode()
        first_login = first_tab.post(reverse("login"), {
            "username": "csrf-user", "password": "Test-password-123!",
            "csrfmiddlewaretoken": first_token,
        })
        self.assertEqual(first_login.status_code, 302)
        second_tab.cookies["csrftoken"] = first_tab.cookies["csrftoken"].value
        stale_post = second_tab.post(reverse("login"), {
            "username": "csrf-user", "password": "not-reused",
            "csrfmiddlewaretoken": second_token,
        })
        self.assertEqual(stale_post.status_code, 302)
        self.assertIn("csrf_refresh=1", stale_post["Location"])

    def test_external_next_is_discarded(self):
        token = self.csrf_token()
        self.client.cookies["csrftoken"] = get_random_string(32)
        response = self.client.post(reverse("login"), {
            "csrfmiddlewaretoken": token, "next": "https://evil.example/steal",
        })
        self.assertEqual(response.status_code, 302)
        self.assertNotIn("evil.example", response["Location"])

    def test_unauthorized_origin_keeps_403(self):
        token = self.csrf_token()
        response = self.client.post(reverse("login"), {
            "csrfmiddlewaretoken": token, "username": "csrf-user", "password": "anything",
        }, HTTP_ORIGIN="https://evil.example")
        self.assertEqual(response.status_code, 403)
