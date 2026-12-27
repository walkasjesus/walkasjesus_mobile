import { useCallback, useEffect, useRef, useState } from 'react';
import { calendarPollAttention, parseCalendar } from './calendar';
import type { CalendarData } from './calendar';
import { groupRequest } from './groups';
import { NetworkUnavailableError } from './offline';
import { useOffline } from './useOffline';

export function useCalendar(token: string | null, active: boolean, visible: boolean) {
  const { dataRevision } = useOffline();
  const [stored, setStored] = useState<{ token: string; data: CalendarData } | null>(null);
  const [unread, setUnread] = useState<{ token: string; count: number; pollAttention: number | null } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const owner = useRef(token);
  owner.current = token;
  const revision = useRef(0);
  const refresh = useCallback(() => { revision.current += 1; setAttempt((value) => value + 1); }, []);
  useEffect(() => { setStored(null); setUnread(null); setError(false); }, [token, dataRevision]);
  useEffect(() => {
    let current = true;
    if (!visible || !token) setStored(null);
    if (!token || !active) return () => { current = false; };
    const accountToken = token;
    let requestId = 0;
    async function load() {
      const request = ++requestId;
      const start = revision.current;
      try {
        const response = await groupRequest(accountToken, visible ? 'calendar/' : 'calendar/?summary=1');
        const data = visible ? parseCalendar(response) : null;
        const pollAttention = calendarPollAttention(response);
        if (!response || typeof response !== 'object' || !('unread' in response) ||
            typeof response.unread !== 'number' || !Number.isSafeInteger(response.unread) || response.unread < 0) {
          throw new Error('Invalid calendar notification count');
        }
        if (current && owner.current === accountToken && start === revision.current && request === requestId) {
          if (data) setStored({ token: accountToken, data });
          setUnread({ token: accountToken, count: response.unread, pollAttention }); setError(false);
        }
      } catch (cause) {
        console.warn('Calendar could not be loaded:', cause);
        if (current && owner.current === accountToken && start === revision.current && request === requestId) {
          if (!(cause instanceof NetworkUnavailableError)) setStored(null);
          setUnread(null); setError(true);
        }
      }
    }
    void load();
    const timer = setInterval(() => void load(), 30000);
    return () => { current = false; clearInterval(timer); };
  }, [token, active, visible, attempt, dataRevision]);
  return { data: stored?.token === token ? stored.data : null, unread: unread?.token === token ? unread.count : 0,
    pollAttention: unread?.token === token ? unread.pollAttention : null, error: !!token && error, refresh };
}
