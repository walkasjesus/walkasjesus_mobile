from rest_framework import serializers


def validate_notes_document(value):
    if value is None:
        return value
    if not isinstance(value, dict) or set(value) != {'blocks'} or not isinstance(value['blocks'], list) or len(value['blocks']) > 20001:
        raise serializers.ValidationError('Invalid notes document.')
    length = max(0, len(value['blocks']) - 1)
    runs = 0
    for block in value['blocks']:
        if (not isinstance(block, dict) or set(block) != {'heading', 'runs'} or type(block['heading']) is not bool
                or not isinstance(block['runs'], list) or len(block['runs']) > 40000):
            raise serializers.ValidationError('Invalid notes block.')
        for run in block['runs']:
            if (not isinstance(run, dict) or set(run) != {'text', 'bold', 'italic', 'underline'}
                    or not isinstance(run['text'], str)
                    or any(type(run[key]) is not bool for key in ('bold', 'italic', 'underline'))):
                raise serializers.ValidationError('Invalid notes formatting.')
            length += len(run['text'])
            runs += 1
            if length > 20000 or runs > 40000:
                raise serializers.ValidationError('Notes may contain at most 20000 characters.')
    return value


def notes_text(document):
    return '\n'.join(''.join(run['text'] for run in block['runs']) for block in document['blocks'])
