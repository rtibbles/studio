from django.apps import AppConfig
from django.db import DEFAULT_DB_ALIAS
from django.db.models.signals import post_migrate


def provision_kolibri_device(sender, using=DEFAULT_DB_ALIAS, **kwargs):
    """
    Provision the embedded Kolibri device automatically, so that Kolibri pages
    mounted under /kolibri/ never redirect to the setup wizard.
    """
    if using != DEFAULT_DB_ALIAS:
        return
    from kolibri.core.device.utils import device_provisioned
    from kolibri.core.device.utils import provision_device

    if not device_provisioned():
        provision_device(device_name="Kolibri Studio")


class ContentConfig(AppConfig):
    name = "contentcuration"

    def ready(self):
        # Import signals
        import contentcuration.signals  # noqa
        from django.apps import apps

        # Provision the Kolibri device once its tables have been migrated
        post_migrate.connect(
            provision_kolibri_device,
            sender=apps.get_app_config("device"),
            dispatch_uid="provision_kolibri_device",
        )
