from django.apps import AppConfig


class KolibriContentConfig(AppConfig):
    # The label deliberately differs from Kolibri's own content app ("content")
    # so both can be installed together; the models pin their db_table names to
    # the canonical "content_*" tables for exported channel databases.
    name = "kolibri_content"
    label = "kolibri_content"
