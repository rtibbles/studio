"""
These models are defined by combining the base_models from Kolibri
and then manually adding the fields and models from legacy_models
in order to create a completely backwards compatible export database.

The app is registered under the "kolibri_content" label so that it can be
installed alongside Kolibri's own content app (which owns the "content"
label), but every model pins its db_table to the canonical "content_*" name
so that exported channel databases are identical to those Kolibri expects.
"""
from django.db import models
from kolibri_content import base_models
from kolibri_content.fields import UUIDField
from le_utils.constants import file_formats


class License(models.Model):
    license_name = models.CharField(max_length=50)
    license_description = models.CharField(max_length=400, null=True, blank=True)

    class Meta:
        db_table = "content_license"


class ContentTag(base_models.ContentTag):
    class Meta:
        db_table = "content_contenttag"


class ContentNode(base_models.ContentNode):
    # Added legacy fields
    license = models.ForeignKey(
        "License", null=True, blank=True, on_delete=models.SET_NULL
    )
    stemmed_metaphone = models.CharField(
        max_length=1800, blank=True
    )  # for fuzzy search in title and description
    # For compatibility with Kolibri versions prior to v0.9.2 we could include these
    # description = models.CharField(max_length=400, blank=True, null=True)
    # license_description = models.CharField(max_length=400, blank=True, null=True)
    # However, as SQLite only has a single TEXT column type for strings
    # the distinction here is unnecessary, and exports of a TextField type will
    # function just as well.

    class Meta:
        db_table = "content_contentnode"


class Language(base_models.Language):
    class Meta:
        db_table = "content_language"


class File(base_models.File):
    # Added legacy fields
    extension = models.CharField(
        max_length=40, choices=file_formats.choices, blank=True
    )
    file_size = models.IntegerField(blank=True, null=True)
    checksum = models.CharField(max_length=400, blank=True)
    available = models.BooleanField(default=False)

    class Meta:
        db_table = "content_file"


class LocalFile(base_models.LocalFile):
    class Meta:
        db_table = "content_localfile"


class AssessmentMetaData(base_models.AssessmentMetaData):
    class Meta:
        db_table = "content_assessmentmetadata"


class ChannelMetadata(base_models.ChannelMetadata):
    # This has previously been rendered blank by setting as a CharField
    # in SQLite, datetime fields are stored as CharFields anyway,
    # so for exported channel databases this makes no difference.
    last_updated = models.CharField(null=True, max_length=200)
    # Added legacy fields
    root_pk = UUIDField()

    class Meta:
        db_table = "content_channelmetadata"
