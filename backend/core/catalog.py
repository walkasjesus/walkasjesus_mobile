from urllib.parse import urlsplit
from uuid import UUID

EDITIONS = {'openvertaling', 'openvertaling-parafrase', 'statenvertaling', 'asv'}


def _url(value):
    if not isinstance(value, str):
        return False
    parsed = urlsplit(value)
    return parsed.scheme in ('http', 'https') and bool(parsed.netloc)


def _translated_text(value):
    return (
        isinstance(value, dict)
        and isinstance(value.get('text'), str)
        and bool(value['text'].strip())
        and isinstance(value.get('fallback'), bool)
    )


def validate_catalog(document):
    if not isinstance(document, dict) or document.get('schema_version') != 1:
        raise ValueError('Catalog schema_version must be 1.')
    revision = document.get('revision')
    if not isinstance(revision, str) or not revision.strip() or len(revision) > 128:
        raise ValueError('Catalog revision must be a non-empty string of at most 128 characters.')
    steps = document.get('steps')
    if not isinstance(steps, list) or len(steps) != 77:
        raise ValueError('Catalog must contain exactly 77 steps.')
    ids = []
    for step in steps:
        if not isinstance(step, dict) or type(step.get('id')) is not int:
            raise ValueError('Each step must have an integer id.')
        ids.append(step['id'])
        translations = step.get('translations')
        if not isinstance(translations, dict) or not {'en', 'nl'} <= translations.keys():
            raise ValueError(f'Step {step["id"]} must have English and Dutch translations.')
        for language, content in translations.items():
            if not isinstance(language, str) or not isinstance(content, dict):
                raise ValueError(f'Step {step["id"]} has an invalid translation.')
            title = content.get('title')
            if not isinstance(title, str) or not title.strip():
                raise ValueError(f'Step {step["id"]} has an empty {language} title.')
            if not isinstance(content.get('fallback'), bool):
                raise ValueError(f'Step {step["id"]} needs a {language} fallback flag.')
        for field in ('references', 'questions', 'media'):
            if not isinstance(step.get(field), list):
                raise ValueError(f'Step {step["id"]} must have a {field} list.')
        for reference in step['references']:
            if (not isinstance(reference, dict) or not isinstance(reference.get('kind'), str)
                    or not reference['kind'].strip() or not isinstance(reference.get('display'), dict)
                    or not all(_translated_text(reference['display'].get(lang)) for lang in ('en', 'nl'))):
                raise ValueError(f'Step {step["id"]} has an invalid reference.')
            if 'passages' in reference:
                passages = reference['passages']
                if (not isinstance(passages, dict) or set(passages) != EDITIONS
                        or any(value is not None and (not isinstance(value, str) or not value.strip())
                               for value in passages.values())):
                    raise ValueError(f'Step {step["id"]} has invalid Bible passages.')
            if 'source' in reference:
                source = reference['source']
                fields = ('start_chapter', 'start_verse', 'end_chapter', 'end_verse')
                if (not isinstance(source, dict) or not isinstance(source.get('book'), str)
                        or not source['book'].isalpha() or not all(
                            type(source.get(field)) is int and source[field] > 0 for field in fields
                        ) or (source['end_chapter'], source['end_verse']) <
                        (source['start_chapter'], source['start_verse'])
                        or ('book_number' in source and (
                            type(source['book_number']) is not int or not 1 <= source['book_number'] <= 66
                        ))):
                    raise ValueError(f'Step {step["id"]} has invalid Bible reference coordinates.')
        for question in step['questions']:
            if not isinstance(question, dict) or not all(
                _translated_text(question.get(lang)) for lang in ('en', 'nl')
            ):
                raise ValueError(f'Step {step["id"]} has an invalid question.')
        media_ids = set()
        for medium in step['media']:
            if (not isinstance(medium, dict) or not _url(medium.get('url'))
                    or not all(isinstance(medium.get(key), str) and medium[key].strip()
                               for key in ('title', 'type', 'language'))):
                raise ValueError(f'Step {step["id"]} has invalid media.')
            if 'author' in medium and not isinstance(medium['author'], str):
                raise ValueError(f'Step {step["id"]} has an invalid media author.')
            if 'id' in medium:
                try:
                    identity = medium['id']
                    if not isinstance(identity, str) or str(UUID(identity)) != identity or identity in media_ids:
                        raise ValueError
                except (ValueError, AttributeError) as exc:
                    raise ValueError(f'Step {step["id"]} has invalid or duplicate media IDs.') from exc
                media_ids.add(identity)
        drawing = step.get('drawing')
        if drawing is not None and (
            not isinstance(drawing, dict) or not _url(drawing.get('url'))
            or not isinstance(drawing.get('author'), str) or not drawing['author'].strip()
        ):
            raise ValueError(f'Step {step["id"]} has an invalid drawing.')
        urls = step.get('urls')
        if not isinstance(urls, dict) or not {'en', 'nl'} <= urls.keys():
            raise ValueError(f'Step {step["id"]} must have English and Dutch URLs.')
        for url in urls.values():
            if not _url(url):
                raise ValueError(f'Step {step["id"]} has an invalid URL.')
    if set(ids) != set(range(1, 78)):
        raise ValueError('Catalog step ids must be unique and cover 1–77.')
    return document
