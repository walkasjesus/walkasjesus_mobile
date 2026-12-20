from urllib.parse import urlsplit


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
        for question in step['questions']:
            if not isinstance(question, dict) or not all(
                _translated_text(question.get(lang)) for lang in ('en', 'nl')
            ):
                raise ValueError(f'Step {step["id"]} has an invalid question.')
        for medium in step['media']:
            if (not isinstance(medium, dict) or not _url(medium.get('url'))
                    or not all(isinstance(medium.get(key), str) and medium[key].strip()
                               for key in ('title', 'type', 'language'))):
                raise ValueError(f'Step {step["id"]} has invalid media.')
        urls = step.get('urls')
        if not isinstance(urls, dict) or not {'en', 'nl'} <= urls.keys():
            raise ValueError(f'Step {step["id"]} must have English and Dutch URLs.')
        for url in urls.values():
            if not _url(url):
                raise ValueError(f'Step {step["id"]} has an invalid URL.')
    if set(ids) != set(range(1, 78)):
        raise ValueError('Catalog step ids must be unique and cover 1–77.')
    return document
