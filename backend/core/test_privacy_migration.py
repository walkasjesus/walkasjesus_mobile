from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class PrivacyIdentityMigrationTests(TransactionTestCase):
    def test_existing_rows_receive_distinct_durable_identities(self):
        executor = MigrationExecutor(connection)
        executor.migrate([('core', '0033_historygrant')])
        try:
            old = executor.loader.project_state([('core', '0033_historygrant')]).apps
            users = old.get_model('auth', 'User')
            groups = old.get_model('core', 'StudyGroup')
            first = users.objects.create(username='fictional-migration-one')
            second = users.objects.create(username='fictional-migration-two')
            group_one = groups.objects.create(name='Fictional group one', language='en')
            groups.objects.create(name='Fictional group two', language='en')
            channel = old.get_model('core', 'GroupConversation').objects.create(group=group_one, step_id=1)
            private = old.get_model('core', 'PrivateConversation').objects.create(participant_a=first, participant_b=second)
            for user in (first, second):
                old.get_model('core', 'ConversationMessage').objects.create(conversation=channel, user=user, text='Fictional')
                old.get_model('core', 'PrivateMessage').objects.create(conversation=private, user=user, text='Fictional')
                old.get_model('core', 'MediaMessage').objects.create(group=group_one, step_id=1, user=user, kind='question', text='Fictional')
                old.get_model('core', 'GroupStepMedia').objects.create(
                    group=group_one, step_id=1, user=user, title='Fictional',
                    url='https://example.invalid/fictional', media_type='blog', language='en',
                )
            executor = MigrationExecutor(connection)
            executor.migrate([('core', '0036_syncstate_journal_position')])
            current = executor.loader.project_state([('core', '0036_syncstate_journal_position')]).apps
            for name in ('AccountLifecycle', 'StudyGroup', 'ConversationMessage', 'PrivateMessage', 'MediaMessage', 'GroupStepMedia'):
                identities = list(current.get_model('core', name).objects.values_list('storage_id', flat=True))
                self.assertEqual(len(identities), 2, name)
                self.assertNotIn(None, identities, name)
                self.assertEqual(len(set(identities)), 2, name)
        finally:
            MigrationExecutor(connection).migrate([('core', '0036_syncstate_journal_position')])
