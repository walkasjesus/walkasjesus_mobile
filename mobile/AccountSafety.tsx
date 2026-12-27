import { useEffect, useState } from 'react';
import { Linking, Modal, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { apiBase, apiRequest } from './offline';
import { blockPage, deletionPreview, integer, record } from './privacyData';
import { useOffline } from './useOffline';
import { CheckIndicator } from './StatusIndicators';
import { Text, TextInput } from './ReadableText';
import { interactionStyles } from './interactionStyles';
import KeyboardAwareView from './KeyboardAwareView';
import { theme } from './theme';
import PersonalExport from './PersonalExport';

const copy = {
  en: { open: 'Account deletion and blocked accounts', close: 'Close', loading: 'Loading…', retry: 'Refresh',
    error: 'The operation failed. Check your password, confirmation and connection, then try again.',
    blocked: 'Blocked accounts', account: 'Account {id}', unblock: 'Unblock', more: 'More blocked accounts',
    blockHelp: 'Blocking stops new private messages and their notifications in both directions. Existing history and shared group contributions remain visible.',
    deletion: 'Delete my account', wipe: 'Erase my app contributions', retain: 'Keep contributions without my account name',
    warning: 'Deletion removes your profile, contact details, private notes and login access. Retained text and photos may still identify you. Erasure also overrides archive access. Offline copies disappear when devices synchronize; screenshots cannot be erased remotely.',
    leader: 'You are the last leader of:', closeGroups: 'Close these groups, keeping permitted history read-only. Otherwise appoint another leader first.',
    publication: 'Approved website publications require a separate removal review. Submitter-name cleanup may remain queued for the app administrator.',
    password: 'Current password', confirmed: 'I understand that account deletion cannot be undone.',
    erase: 'Permanently delete my app account', web: 'Open the account-deletion website',
  },
  nl: { open: 'Account verwijderen en geblokkeerde accounts', close: 'Sluiten', loading: 'Laden…', retry: 'Verversen',
    error: 'De handeling is mislukt. Controleer je wachtwoord, bevestiging en verbinding en probeer opnieuw.',
    blocked: 'Geblokkeerde accounts', account: 'Account {id}', unblock: 'Deblokkeren', more: 'Meer geblokkeerde accounts',
    blockHelp: 'Blokkeren stopt nieuwe privéberichten en bijbehorende meldingen in beide richtingen. Bestaande geschiedenis en gedeelde groepsbijdragen blijven zichtbaar.',
    deletion: 'Mijn account verwijderen', wipe: 'Mijn appbijdragen wissen', retain: 'Bijdragen zonder mijn accountnaam behouden',
    warning: 'Verwijderen wist je profiel, contactgegevens, privénotities en inlogtoegang. Behouden tekst en foto’s kunnen je nog herkenbaar maken. Wissen gaat ook vóór archieftoegang. Offline kopieën verdwijnen bij synchronisatie; schermafbeeldingen kunnen niet op afstand worden gewist.',
    leader: 'Je bent de laatste leider van:', closeGroups: 'Deze groepen sluiten, met toegestane geschiedenis alleen-lezen. Wijs anders eerst een andere leider aan.',
    publication: 'Goedgekeurde websitepublicaties vereisen een aparte verwijderbeoordeling. Het wissen van indienersnamen kan bij de appbeheerder in de wachtrij blijven staan.',
    password: 'Huidig wachtwoord', confirmed: 'Ik begrijp dat accountverwijdering niet ongedaan kan worden gemaakt.',
    erase: 'Mijn appaccount definitief verwijderen', web: 'De website voor accountverwijdering openen',
  },
} as const;

export default function AccountSafety({ token, language, onDeleted }: {
  token: string; language: Language; onDeleted: (pending: number) => Promise<void>;
}) {
  const t = copy[language];
  const offline = useOffline();
  const [open, setOpen] = useState(false);
  const [groups, setGroups] = useState<ReturnType<typeof deletionPreview> | null>(null);
  const [blocks, setBlocks] = useState<number[]>([]);
  const [next, setNext] = useState<number | null>(null);
  const [mode, setMode] = useState<'wipe' | 'retain'>('wipe');
  const [password, setPassword] = useState('');
  const [confirmed, setConfirmed] = useState(false);
  const [closeGroups, setCloseGroups] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!open) return;
    let active = true;
    setGroups(null); setError(false); setBusy(true);
    Promise.all([apiRequest(token, 'accounts/deletion/').then(deletionPreview),
      apiRequest(token, 'accounts/blocks/').then(blockPage)]).then(([preview, page]) => {
      if (active) { setGroups(preview); setBlocks(page.blocks); setNext(page.next); }
    }).catch(() => { if (active) setError(true); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [open, token, attempt, offline.dataRevision]);
  function button(label: string, action: () => void, disabled = false) {
    return <Pressable accessibilityRole="button" disabled={busy || disabled} onPress={action} style={interactionStyles.bar}>
      <Text style={interactionStyles.barLabel}>{label}</Text></Pressable>;
  }
  function check(label: string, checked: boolean, action: () => void) {
    return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked, disabled: busy }} disabled={busy}
      onPress={action} style={interactionStyles.bar}><CheckIndicator checked={checked} /><Text style={styles.flex}>{label}</Text></Pressable>;
  }
  async function run(action: () => Promise<void>) {
    setBusy(true); setError(false);
    try { await action(); } catch { setError(true); } finally { setBusy(false); }
  }
  return <>
    {button(t.open, () => { setPassword(''); setConfirmed(false); setCloseGroups(false); setOpen(true); })}
    <Modal visible={open} animationType="slide" onRequestClose={() => { if (!busy) { setPassword(''); setOpen(false); } }}>
      <KeyboardAwareView style={styles.keyboardArea}>
      <ScrollView contentContainerStyle={styles.content} automaticallyAdjustKeyboardInsets keyboardShouldPersistTaps="handled">
        <Text accessibilityRole="header" style={styles.heading}>{t.open}</Text>
        {button(t.close, () => { setPassword(''); setOpen(false); })}
        {busy ? <Text>{t.loading}</Text> : null}
        {error ? <Text accessibilityRole="alert" style={styles.error}>{t.error}</Text> : null}
        {button(t.retry, () => setAttempt((value) => value + 1), offline.offline)}
        <Text accessibilityRole="header" style={styles.heading}>{t.blocked}</Text><Text>{t.blockHelp}</Text>
        {blocks.map((id) => <View key={id}>
          <Text>{t.account.replace('{id}', String(id))}</Text>
          {button(t.unblock, () => void run(async () => {
            await apiRequest(token, `accounts/blocks/${id}/`, 'DELETE');
            setBlocks((current) => current.filter((value) => value !== id));
          }), offline.offline)}
        </View>)}
        {next ? button(t.more, () => void run(async () => {
          const page = blockPage(await apiRequest(token, `accounts/blocks/?before=${next}`));
          setBlocks((current) => [...new Set([...current, ...page.blocks])]); setNext(page.next);
        })) : null}
        <Text accessibilityRole="header" style={styles.heading}>{t.deletion}</Text>
        <Text>{t.warning}</Text><Text>{t.publication}</Text>
        <PersonalExport token={token} language={language} />
        {groups?.length ? <><Text>{t.leader}</Text>{groups.map((group) => <Text key={group.id}>{group.name}</Text>)}
          {check(t.closeGroups, closeGroups, () => setCloseGroups(!closeGroups))}</> : null}
        {(['wipe', 'retain'] as const).map((value) => <Pressable key={value} accessibilityRole="radio"
          accessibilityState={{ checked: mode === value, disabled: busy }} disabled={busy} onPress={() => setMode(value)}
          style={interactionStyles.bar}><CheckIndicator round checked={mode === value} /><Text style={styles.flex}>{t[value]}</Text></Pressable>)}
        <TextInput accessibilityLabel={t.password} placeholder={t.password} value={password} onChangeText={setPassword}
          secureTextEntry autoCapitalize="none" autoCorrect={false} style={styles.input} />
        {check(t.confirmed, confirmed, () => setConfirmed(!confirmed))}
        {button(t.erase, () => void run(async () => {
          const result = record(await apiRequest(token, 'accounts/deletion/', 'POST', {
            password, mode, confirmed, close_last_groups: closeGroups,
          }));
          if (result.deleted !== true) throw new Error('Invalid account deletion response');
          const pending = integer(result.pending_website_erasures);
          setPassword(''); setOpen(false); await onDeleted(pending);
        }), offline.offline || !groups || !password || !confirmed || (!!groups.length && !closeGroups))}
        {button(t.web, () => void run(() => Linking.openURL(`${apiBase()}/account/delete/?language=${encodeURIComponent(language)}`)))}
      </ScrollView>
      </KeyboardAwareView>
    </Modal>
  </>;
}
const styles = StyleSheet.create({
  keyboardArea: { flex: 1 },
  content: { padding: 20, paddingTop: 44, gap: 12, maxWidth: 720, width: '100%', alignSelf: 'center', backgroundColor: theme.surface },
  heading: { color: theme.heading, fontSize: 20, fontWeight: '700' }, flex: { flex: 1, minWidth: 0 },
  error: { color: theme.error }, input: { padding: 10, borderWidth: 1, borderColor: theme.line, borderRadius: 7 },
});
