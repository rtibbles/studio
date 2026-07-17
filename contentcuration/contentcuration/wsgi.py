"""
WSGI config for contentcuration project.

It exposes the WSGI callable as a module-level variable named ``application``.

For more information on this file, see
https://docs.djangoproject.com/en/1.8/howto/deployment/wsgi/
"""
import os

from django.core.wsgi import get_wsgi_application

os.environ.setdefault("DJANGO_SETTINGS_MODULE", "contentcuration.settings")

django_application = get_wsgi_application()

# Must be imported after get_wsgi_application is called, as it imports Django
# models, which require the app registry to be fully initialized.
from django.conf import settings  # noqa: E402
from kolibri.utils.kolibri_whitenoise import DynamicWhiteNoise  # noqa: E402

# Serve all static files (Studio's and Kolibri's, resolved through Django's
# staticfiles finders) through whitenoise.
application = DynamicWhiteNoise(django_application, static_prefix=settings.STATIC_URL)
