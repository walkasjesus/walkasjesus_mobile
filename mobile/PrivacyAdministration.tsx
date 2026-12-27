import { useEffect, useState } from 'react';
import { Image, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { apiRequest } from './offline';
import { grantPage, inactivePage, privacyJobs, reportDetail, reportLabels, reportPage } from './privacyData';
import { useOffline } from './useOffline';
import { Text, TextInput } from './ReadableText';
import FeedbackDialog from './FeedbackDialog';
import KeyboardAwareView from './KeyboardAwareView';
import { interactionStyles } from './interactionStyles';
import { theme } from './theme';

const copy = {
  en: { open: 'App administration', close: 'Close', refresh: 'Refresh',
    jobs: 'Website submitter-name cleanup', pending: '{count} pending jobs', job: 'Job {id}: {attempts} attempts', retry: 'Retry job',
    grants: 'Bounded history access', grantHelp: 'Only an active returned member can receive one explicit missing interval. This grants no administrator access to conversations and never restores erased contributions.',
    group: 'Group ID', user: 'Account ID', start: 'Start (ISO 8601 with UTC offset)', end: 'End (ISO 8601 with UTC offset)',
    grant: 'Review history grant', grantConfirm: 'Grant only this interval?', revoke: 'Revoke grant', revoked: 'Revoked',
    revokeConfirm: 'Revoke this historical interval? Saved copies are cleared when devices synchronize.',
    more: 'Load more', error: 'The operation failed. Check the identifiers, interval, permissions and connection, then retry.',
    loading: 'Working…', reports: 'Content reports', report: 'Report {id}', view: 'Review report',
    dismiss: 'Dismiss report', remove: 'Permanently erase contribution',
    dismissConfirm: 'Dismiss this report without deleting the contribution?',
    removeConfirm: 'Permanently erase this contribution and its accessible versions? This cannot be undone.',
    inactive: 'Inactive accounts for individual review', inactivityHelp: 'Only accounts warned at least two months ago and inactive for at least two years are listed. Review each account individually; last group leaders cannot be removed here.',
    lastActivity: 'Last recorded activity', warningAt: 'Warning sent', wipeAccount: 'Erase account and contributions',
    retainAccount: 'Erase account, retain contributions without account name', accountConfirm: 'Permanently erase this account using the selected option? Retained contributions may still identify the person. This cannot be undone.',
  },
  nl: { open: 'Appbeheer', close: 'Sluiten', refresh: 'Verversen',
    jobs: 'Indienersnamen op de website wissen', pending: '{count} taken in behandeling', job: 'Taak {id}: {attempts} pogingen', retry: 'Taak opnieuw proberen',
    grants: 'Begrensde historietoegang', grantHelp: 'Alleen een actief teruggekeerd lid kan één expliciete ontbrekende periode krijgen. Dit geeft de beheerder geen toegang tot gesprekken en herstelt nooit gewiste bijdragen.',
    group: 'Groep-ID', user: 'Account-ID', start: 'Begin (ISO 8601 met UTC-offset)', end: 'Einde (ISO 8601 met UTC-offset)',
    grant: 'Historietoekenning controleren', grantConfirm: 'Alleen deze periode toekennen?', revoke: 'Toekenning intrekken', revoked: 'Ingetrokken',
    revokeConfirm: 'Deze historische periode intrekken? Opgeslagen kopieën worden bij synchronisatie gewist.',
    more: 'Meer laden', error: 'De handeling is mislukt. Controleer identificaties, periode, bevoegdheden en verbinding en probeer opnieuw.',
    loading: 'Bezig…', reports: 'Meldingen van bijdragen', report: 'Melding {id}', view: 'Melding beoordelen',
    dismiss: 'Melding afhandelen', remove: 'Bijdrage definitief wissen',
    dismissConfirm: 'Deze melding afhandelen zonder de bijdrage te verwijderen?',
    removeConfirm: 'Deze bijdrage en toegankelijke versies definitief wissen? Dit kan niet ongedaan worden gemaakt.',
    inactive: 'Inactieve accounts voor individuele beoordeling', inactivityHelp: 'Alleen accounts die minstens twee maanden geleden zijn gewaarschuwd en minstens twee jaar inactief zijn staan hier. Beoordeel elk account afzonderlijk; laatste groepsleiders kunnen hier niet worden verwijderd.',
    lastActivity: 'Laatst geregistreerde activiteit', warningAt: 'Waarschuwing verzonden', wipeAccount: 'Account en bijdragen wissen',
    retainAccount: 'Account wissen, bijdragen zonder accountnaam behouden', accountConfirm: 'Dit account definitief wissen met de gekozen optie? Behouden bijdragen kunnen de persoon nog herkenbaar maken. Dit kan niet ongedaan worden gemaakt.',
  },
} as const;

export default function PrivacyAdministration({ token, language }: { token: string; language: Language }) {
  const t = copy[language];
  const offline = useOffline();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [grants, setGrants] = useState<ReturnType<typeof grantPage> | null>(null);
  const [jobs, setJobs] = useState<ReturnType<typeof privacyJobs> | null>(null);
  const [reports, setReports] = useState<ReturnType<typeof reportPage> | null>(null);
  const [selectedReport, setSelectedReport] = useState<ReturnType<typeof reportDetail> | null>(null);
  const [inactive, setInactive] = useState<ReturnType<typeof inactivePage> | null>(null);
  const [group, setGroup] = useState('');
  const [user, setUser] = useState('');
  const [start, setStart] = useState('');
  const [end, setEnd] = useState('');
  const [attempt, setAttempt] = useState(0);
  const [confirmation, setConfirmation] = useState<{ message: string; action: () => Promise<void> } | null>(null);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setGrants(null); setJobs(null); setReports(null); setInactive(null); setSelectedReport(null);
    setBusy(true); setError(false);
    Promise.all([apiRequest(token, 'admin/history-grants/').then(grantPage),
      apiRequest(token, 'admin/privacy-jobs/').then(privacyJobs),
      apiRequest(token, 'admin/reports/').then(reportPage),
      apiRequest(token, 'admin/inactive/').then(inactivePage)]).then(([nextGrants, nextJobs, nextReports, nextInactive]) => {
      if (active) { setGrants(nextGrants); setJobs(nextJobs); setReports(nextReports); setInactive(nextInactive); }
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [open, token, attempt, offline.dataRevision]);
  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled || offline.offline} onPress={action} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{label}</Text></Pressable>;
  }
  function input(label: string, value: string, change: (value: string) => void, numeric = false) {
    return <View><Text>{label}</Text><TextInput accessibilityLabel={label} value={value} onChangeText={change}
      keyboardType={numeric ? 'number-pad' : 'default'} autoCapitalize="none" autoCorrect={false} style={styles.input} /></View>;
  }
  async function run(action: () => Promise<void>, refresh = true) {
    setBusy(true); setError(false);
    try { await action(); if (refresh) setAttempt((value) => value + 1); }
    catch { setError(true); }
    finally { setBusy(false); }
  }
  function interval(groupId: number, userId: number, from: string, until: string) {
    return `${t.group}: ${groupId}\n${t.user}: ${userId}\n${new Date(from).toLocaleString(language)}\n${new Date(until).toLocaleString(language)}`;
  }
  return <>
    {button(t.open, () => setOpen(true))}
    <Modal visible={open} animationType="slide" onRequestClose={() => { if (!busy) setOpen(false); }}>
      <KeyboardAwareView style={styles.keyboardArea}>
      <ScrollView contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.heading}>{t.open}</Text>
        <Pressable accessibilityRole="button" disabled={busy} onPress={() => setOpen(false)} style={interactionStyles.bar}><Text>{t.close}</Text></Pressable>
        {busy ? <Text>{t.loading}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
        {button(t.refresh, () => setAttempt((value) => value + 1))}
        <Text accessibilityRole="header" style={styles.heading}>{t.inactive}</Text><Text>{t.inactivityHelp}</Text>
        {inactive?.accounts.map((item) => <View key={item.id} style={styles.card}>
          <Text>{item.name} · {item.email} · {t.user}: {item.id}</Text>
          <Text>{t.lastActivity}: {new Date(item.lastActivity).toLocaleString(language)}</Text>
          <Text>{t.warningAt}: {new Date(item.warningAt).toLocaleString(language)}</Text>
          {button(t.wipeAccount, () => setConfirmation({ message: `${t.accountConfirm}\n${t.wipeAccount}\n${item.name} · ${item.email}`,
            action: async () => { await apiRequest(token, `admin/inactive/${item.id}/`, 'POST', {
              mode: 'wipe', last_activity_at: item.lastActivity, confirmed: true,
            }); } }))}
          {button(t.retainAccount, () => setConfirmation({ message: `${t.accountConfirm}\n${t.retainAccount}\n${item.name} · ${item.email}`,
            action: async () => { await apiRequest(token, `admin/inactive/${item.id}/`, 'POST', {
              mode: 'retain', last_activity_at: item.lastActivity, confirmed: true,
            }); } }))}
        </View>)}
        {inactive?.next ? button(t.more, () => void run(async () => {
          const next = inactivePage(await apiRequest(token, `admin/inactive/?after=${inactive.next}`));
          setInactive({ accounts: [...inactive.accounts, ...next.accounts], next: next.next });
        }, false)) : null}
        <Text accessibilityRole="header" style={styles.heading}>{t.reports}</Text>
        {reports?.reports.map((item) => <View key={item.id} style={styles.card}>
          <Text>{t.report.replace('{id}', String(item.id))} · {reportLabels[language].kinds[item.kind]} · {reportLabels[language].reasons[item.reason]}</Text>
          <Text>{new Date(item.createdAt).toLocaleString(language)}</Text>
          {button(t.view, () => void run(async () => {
            setSelectedReport(reportDetail(await apiRequest(token, `admin/reports/${item.id}/`)));
          }, false))}
          {selectedReport?.id === item.id ? <>
            <Text>{selectedReport.text}</Text>
            {selectedReport.image ? <Image source={{ uri: selectedReport.image }} style={styles.image} resizeMode="contain" /> : null}
            {selectedReport.explanation ? <Text>{selectedReport.explanation}</Text> : null}
            {(['dismiss', 'erase'] as const).map((action) => button(action === 'dismiss' ? t.dismiss : t.remove,
              () => setConfirmation({ message: action === 'dismiss' ? t.dismissConfirm : t.removeConfirm,
                action: async () => { await apiRequest(token, `admin/reports/${item.id}/`, 'POST', { action, confirmed: true }); } })))}
          </> : null}
        </View>)}
        {reports?.next ? button(t.more, () => void run(async () => {
          const next = reportPage(await apiRequest(token, `admin/reports/?after=${reports.next}`));
          setReports({ reports: [...reports.reports, ...next.reports], next: next.next });
        }, false)) : null}
        <Text accessibilityRole="header" style={styles.heading}>{t.grants}</Text><Text>{t.grantHelp}</Text>
        {input(t.group, group, setGroup, true)}{input(t.user, user, setUser, true)}
        {input(t.start, start, setStart)}{input(t.end, end, setEnd)}
        {button(t.grant, () => {
          const groupId = Number(group), userId = Number(user);
          if (!Number.isSafeInteger(groupId) || groupId < 1 || !Number.isSafeInteger(userId) || userId < 1 ||
              !/(?:Z|[+-]\d{2}:\d{2})$/i.test(start) || !/(?:Z|[+-]\d{2}:\d{2})$/i.test(end) ||
              !Number.isFinite(Date.parse(start)) || !Number.isFinite(Date.parse(end)) || Date.parse(start) >= Date.parse(end)) {
            setError(true); return;
          }
          setConfirmation({ message: `${t.grantConfirm}\n${interval(groupId, userId, start, end)}`,
            action: async () => { await apiRequest(token, 'admin/history-grants/', 'POST', {
              group_id: groupId, user_id: userId, started_at: start, ended_at: end, confirmed: true,
            }); setStart(''); setEnd(''); } });
        })}
        {grants?.grants.map((item) => <View key={item.id} style={styles.card}>
          <Text>{interval(item.groupId, item.userId, item.start, item.end)}</Text>
          {item.revoked ? <Text>{t.revoked}</Text> : button(t.revoke, () => setConfirmation({
            message: `${t.revokeConfirm}\n${interval(item.groupId, item.userId, item.start, item.end)}`,
            action: async () => { await apiRequest(token, `admin/history-grants/${item.id}/`, 'DELETE'); },
          }))}
        </View>)}
        {grants?.next ? button(t.more, () => void run(async () => {
          const next = grantPage(await apiRequest(token, `admin/history-grants/?before=${grants.next}`));
          setGrants({ grants: [...grants.grants, ...next.grants], next: next.next });
        }, false)) : null}
        <Text accessibilityRole="header" style={styles.heading}>{t.jobs}</Text>
        {jobs ? <Text>{t.pending.replace('{count}', String(jobs.pending))}</Text> : null}
        {jobs?.jobs.map((job) => <View key={job.id} style={styles.card}>
          <Text>{t.job.replace('{id}', String(job.id)).replace('{attempts}', String(job.attempts))}</Text>
          {job.error ? <Text style={styles.error}>{job.error}</Text> : null}
          {button(t.retry, () => void run(async () => { await apiRequest(token, 'admin/privacy-jobs/', 'POST', { id: job.id }); }))}
        </View>)}
      </ScrollView>
      </KeyboardAwareView>
      <FeedbackDialog language={language} message={confirmation?.message ?? ''} onClose={() => { if (!busy) setConfirmation(null); }}
        onConfirm={() => { if (confirmation && !busy) { const action = confirmation.action; setConfirmation(null); void run(action); } }} />
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  keyboardArea: { flex: 1 },
  content: { padding: 20, paddingTop: 44, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center', backgroundColor: theme.surface },
  heading: { color: theme.heading, fontSize: 20, fontWeight: '700' }, error: { color: theme.error },
  card: { borderWidth: 1, borderColor: theme.line, borderRadius: 8, padding: 10, gap: 6 },
  input: { padding: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 7 },
  image: { width: '100%', height: 240 },
});
