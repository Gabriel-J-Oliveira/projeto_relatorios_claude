from django.contrib import admin
from django.urls import path, include
from django.conf import settings
from django.conf.urls.static import static
from django.contrib.auth import views as auth_views
from django.views.generic import RedirectView
from relatorios.views_csrf import LoginViewSeguro
from analytics_lab.integrated import integrated_dashboard_data, integrated_lab, integrated_legacy
from analytics_lab.directory_api import client_reconciliation, directory
from analytics_lab import administration_api
from analytics_lab.review_api import review
from analytics_lab.travel_reports import travel_action, travel_autosave, travel_catalog, travel_consultation, travel_create, travel_detail, travel_edit_data, travel_list, travel_localities, travel_remove_file

urlpatterns = [
    path("analytics-lab/api/users/", administration_api.users, name="lab_users"),
    path("analytics-lab/api/users/<int:pk>/", administration_api.users, name="lab_user_access"),
    path("analytics-lab/api/help/", administration_api.help_center, name="lab_help"),
    path("analytics-lab/api/help/edit/<slug:slug>/", administration_api.help_editor, {"mode": "edit"}, name="lab_help_edit"),
    path("analytics-lab/api/help/create/<slug:slug>/", administration_api.help_editor, {"mode": "create"}, name="lab_help_create"),
    path("analytics-lab/api/help/<slug:slug>/", administration_api.help_center, name="lab_help_article"),
    path("analytics-lab/api/maintenance/<slug:tab>/", administration_api.maintenance, name="lab_maintenance"),
    path("analytics-lab/api/maintenance/<slug:tab>/<int:pk>/", administration_api.maintenance, name="lab_maintenance_record"),
    path("analytics-lab/api/review/<int:pk>/", review, name="lab_review"),
    path("analytics-lab/api/directory/customers/reconciliation/", client_reconciliation, name="lab_client_reconciliation"),
    path("analytics-lab/api/directory/<str:kind>/", directory, name="lab_directory"),
    path("analytics-lab/api/directory/<str:kind>/<int:pk>/", directory, name="lab_directory_record"),
    path("analytics-lab/api/legacy/", integrated_legacy, name="lab_legacy_list"),
    path("analytics-lab/api/legacy/<int:pk>/", integrated_legacy, name="lab_legacy_detail"),
    path("analytics-lab/api/travel/", travel_list, name="lab_travel_list"),
    path("analytics-lab/api/travel/catalog/", travel_catalog, name="lab_travel_catalog"),
    path("analytics-lab/api/travel/localities/", travel_localities, name="lab_travel_localities"),
    path("analytics-lab/api/travel/create/", travel_create, name="lab_travel_create"),
    path("analytics-lab/api/travel/autosave/", travel_autosave, name="lab_travel_new_autosave"),
    path("analytics-lab/api/travel/<int:pk>/autosave/", travel_autosave, name="lab_travel_edit_autosave"),
    path("analytics-lab/api/travel/<int:pk>/edit/", travel_edit_data, name="lab_travel_edit_data"),
    path("analytics-lab/api/travel/<int:pk>/detail/", travel_detail, name="lab_travel_detail"),
    path("analytics-lab/api/travel/<int:pk>/consultation/", travel_consultation, name="lab_travel_consultation"),
    path("analytics-lab/api/travel/<int:pk>/files/<int:file_pk>/remove/", travel_remove_file, name="lab_travel_remove_file"),
    path("analytics-lab/api/travel/<int:pk>/save/", travel_create, name="lab_travel_save"),
    path("analytics-lab/api/travel/<int:pk>/<str:action>/", travel_action, name="lab_travel_action"),
    path("analytics-lab/api/dashboard/", integrated_dashboard_data, name="analytics_lab_dashboard_data"),
    path("analytics-lab/", integrated_lab, name="analytics_lab_integrated"),
    path("admin/", admin.site.urls),
    path(
        "login/",
        LoginViewSeguro.as_view(),
        name="login",
    ),
    path("logout/", auth_views.LogoutView.as_view(), name="logout"),
    path("", RedirectView.as_view(url="/dashboard/", permanent=False)),
    path("", include("relatorios.urls", namespace="relatorios")), 
]

# Em produção, arquivos de mídia devem ser servidos pelo Nginx.
# O Django só expõe MEDIA_URL diretamente em desenvolvimento/homologação.
if settings.DEBUG:
    urlpatterns += static(settings.MEDIA_URL, document_root=settings.MEDIA_ROOT)
    urlpatterns += static(settings.ANEXOS_URL, document_root=settings.ANEXOS_ROOT)
