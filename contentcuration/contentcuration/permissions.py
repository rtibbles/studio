from rest_framework.permissions import IsAuthenticated


class IsAuthenticatedExceptKolibriViews(IsAuthenticated):
    """
    Studio's default permission for API views, requiring authentication.

    Kolibri's API views are written against Kolibri's own DRF defaults, where
    the default permission is AllowAny and views declare their own permission
    classes wherever access needs restricting. Applying Studio's authenticated
    default to them would break Kolibri endpoints that are deliberately open
    (e.g. the session endpoint polled by the Kolibri frontend heartbeat), so
    views defined in the kolibri package are left to their own declarations.
    """

    def has_permission(self, request, view):
        if view.__class__.__module__.startswith("kolibri."):
            return True
        return super().has_permission(request, view)
