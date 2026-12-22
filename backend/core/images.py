import base64
import binascii
import io

from PIL import Image, ImageOps, UnidentifiedImageError
from rest_framework import serializers


MAX_IMAGE_BYTES = 10_000_000
MAX_IMAGE_BASE64_LENGTH = 4 * ((MAX_IMAGE_BYTES + 2) // 3)


def forward_image(data):
    if len(data) <= 1_500_000:
        return data
    with Image.open(io.BytesIO(data)) as original:
        image = original.convert('RGB')
        while True:
            output = io.BytesIO()
            image.save(output, format='JPEG', quality=80, optimize=True)
            result = output.getvalue()
            if len(result) <= 1_500_000:
                return result
            if image.size == (1, 1):
                raise ValueError('Image cannot be prepared for forwarding.')
            image.thumbnail((max(1, image.width * 3 // 4), max(1, image.height * 3 // 4)))


class GroupMediaImageSerializer(serializers.Serializer):
    image = serializers.CharField(max_length=MAX_IMAGE_BASE64_LENGTH, trim_whitespace=False)
    rights_confirmed = serializers.BooleanField()

    def validate(self, attrs):
        if not attrs['rights_confirmed']:
            raise serializers.ValidationError('Image sharing rights must be confirmed.')
        try:
            data = base64.b64decode(attrs['image'], validate=True)
            if len(data) > MAX_IMAGE_BYTES:
                raise ValueError('Image is too large.')
            with Image.open(io.BytesIO(data)) as original:
                if (original.format not in ('JPEG', 'PNG', 'WEBP') or
                        original.width * original.height > 16_000_000 or
                        getattr(original, 'is_animated', False)):
                    raise ValueError('Unsupported image.')
                image = ImageOps.exif_transpose(original).convert('RGB')
                image.thumbnail((1600, 1600))
                output = io.BytesIO()
                image.save(output, format='JPEG', quality=85, optimize=True)
        except (binascii.Error, ValueError, OSError, Image.DecompressionBombError, UnidentifiedImageError) as error:
            raise serializers.ValidationError('Invalid or unsupported image.') from error
        attrs['image'] = forward_image(output.getvalue())
        return attrs
