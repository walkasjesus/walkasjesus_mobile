import { useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, View } from 'react-native';
import type { Language } from './catalog';
import { groupRequest, parseGroupDetail, parseTreatments } from './groups';
import type { GroupDetail, Treatment } from './groups';
import GroupConversations from './GroupConversations';
import { interactionStyles } from './interactionStyles';
import PrivateConversations from './PrivateConversations';
import { Text } from './ReadableText';
import { theme } from './theme';
import { CornerBadge } from './StatusIndicators';
import type { PrivateReplyRequest } from './PrivateReplyNavigation';

const copy = {
  en: {
    title: 'Messages', channels: 'Channels', private: 'Private',
    noGroup: 'Open a group to see its channels.', openGroups: 'Open groups',
    loading: 'Loading group channels…', error: 'Could not load group channels. Try again.', retry: 'Try again',
    unreadOne: '1 unread message', unread: '{count} unread messages',
  },
  nl: {
    title: 'Berichten', channels: 'Kanalen', private: 'Privé',
    noGroup: 'Open een groep om de kanalen te zien.', openGroups: 'Groepen openen',
    loading: 'Groepskanalen laden…', error: 'Groepskanalen konden niet worden geladen. Probeer opnieuw.', retry: 'Opnieuw proberen',
    unreadOne: '1 ongelezen bericht', unread: '{count} ongelezen berichten',
  },
} as const;

type Props = {
  token: string; groupId: number | null; language: Language; active: boolean;
  navigationLoading: boolean; navigationError: boolean; onRetryNavigation: () => void;
  onOpenGroups: () => void; onUnreadChanged: () => void; onRevealMessageThread: (y: number, alignment?: 'bottom') => void;
  unreadCounts: { channels: number; private: number } | null;
  replyRequest: PrivateReplyRequest | null; onReplyHandled: (request: PrivateReplyRequest) => void;
  onMeasureMessageScreen: (callback: (top: number, bottom: number) => void) => void;
};

export default function MessagesPanel({ token, groupId, language, active, navigationLoading, navigationError,
  onRetryNavigation, onOpenGroups, onUnreadChanged, onRevealMessageThread, onMeasureMessageScreen, unreadCounts,
  replyRequest, onReplyHandled }: Props) {
  const t = copy[language];
  const [tab, setTab] = useState<'channels' | 'private'>(replyRequest ? 'private' : 'channels');
  const [threadOpen, setThreadOpen] = useState(false);
  const [group, setGroup] = useState<GroupDetail | null>(null);
  const [treatments, setTreatments] = useState<Treatment[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (replyRequest) setTab('private');
  }, [replyRequest]);

  useEffect(() => {
    let current = true;
    setGroup(null);
    setTreatments([]);
    setError(false);
    if (!active || groupId === null) return () => { current = false; };
    setLoading(true);
    Promise.all([
      groupRequest(token, `groups/${groupId}/`).then(parseGroupDetail),
      groupRequest(token, `groups/${groupId}/treatments/`).then(parseTreatments),
    ]).then(([detail, nextTreatments]) => {
      if (detail.group.id !== groupId) throw new Error('Unexpected group');
      if (current) { setGroup(detail); setTreatments(nextTreatments); }
    }).catch((cause) => {
      console.warn('Message group could not be loaded:', cause);
      if (current) setError(true);
    }).finally(() => { if (current) setLoading(false); });
    return () => { current = false; };
  }, [token, groupId, active, attempt]);

  return <View style={styles.container}>
    {!threadOpen ? <>
    <Text accessibilityRole="header" style={styles.heading}>{t.title}</Text>
    <View accessibilityRole="tablist" style={styles.tabs}>
      {(['channels', 'private'] as const).map((value) => <Pressable key={value} accessibilityRole="tab"
        accessibilityLabel={`${t[value]}${unreadCounts?.[value] ? `, ${unreadCounts[value] === 1
          ? t.unreadOne : t.unread.replace('{count}', String(unreadCounts[value]))}` : ''}`}
        accessibilityState={{ selected: tab === value }} aria-selected={tab === value}
        onPress={() => setTab(value)} style={[interactionStyles.bar, styles.tab, tab === value && styles.selected]}>
        <Text style={interactionStyles.barLabel}>{t[value]}</Text>
        <CornerBadge count={unreadCounts?.[value] ?? 0} />
      </Pressable>)}
    </View>
    </> : null}
    {tab === 'channels' ? <>
      {groupId === null && !navigationLoading && !navigationError ? <>
        <Text style={styles.muted}>{t.noGroup}</Text>
        <Pressable accessibilityRole="button" onPress={onOpenGroups} style={interactionStyles.bar}>
          <Text style={interactionStyles.barLabel}>{t.openGroups}</Text>
        </Pressable>
      </> : null}
      {navigationLoading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
      {navigationError ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
        <Pressable accessibilityRole="button" onPress={onRetryNavigation} style={interactionStyles.bar}>
          <Text style={interactionStyles.barLabel}>{t.retry}</Text>
        </Pressable>
      </View> : null}
      {loading ? <ActivityIndicator accessibilityLabel={t.loading} color={theme.goldDark} /> : null}
      {error ? <View><Text accessibilityRole="alert" style={styles.error}>{t.error}</Text>
        <Pressable accessibilityRole="button" onPress={() => setAttempt((value) => value + 1)} style={interactionStyles.bar}>
          <Text style={interactionStyles.barLabel}>{t.retry}</Text>
        </Pressable>
      </View> : null}
      {group ? <GroupConversations key={group.group.id} token={token} groupId={group.group.id} language={language}
        onThreadChange={setThreadOpen}
        leader={group.leader} treatments={treatments} active={active} onUnreadChanged={onUnreadChanged}
        onRevealThread={onRevealMessageThread} onMeasureScreen={onMeasureMessageScreen} /> : null}
    </> : <PrivateConversations token={token} groupId={groupId} language={language} active={active}
      replyRequest={replyRequest} onReplyHandled={onReplyHandled}
      onThreadChange={setThreadOpen}
      onUnreadChanged={onUnreadChanged} onRevealThread={onRevealMessageThread} onMeasureScreen={onMeasureMessageScreen} />}
  </View>;
}

const styles = StyleSheet.create({
  container: { gap: 12 },
  heading: { color: theme.heading, fontSize: 22, fontWeight: '700' },
  tabs: { flexDirection: 'row', gap: 8 },
  tab: { position: 'relative', flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, paddingRight: 20 },
  selected: { borderColor: theme.goldDark },
  muted: { color: theme.muted },
  error: { color: theme.error },
});
