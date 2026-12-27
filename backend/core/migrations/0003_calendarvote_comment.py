from django.db import migrations, models


class Migration(migrations.Migration):
    dependencies = [
        ('core', '0002_inactivity_activity'),
    ]

    operations = [
        migrations.AddField(
            model_name='calendarvote',
            name='comment',
            field=models.CharField(blank=True, default='', max_length=250),
        ),
    ]
