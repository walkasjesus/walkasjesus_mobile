import { useCallback, useEffect, useRef, useState } from 'react';
import { groupRequest, parseGroupStepNotices } from './groups';
import type { GroupStepNotices } from './groups';
import { offlineClient } from './offline';
import { useOffline } from './useOffline';

export function useStepNotices(token: string | null, active: boolean) {
  const { dataRevision } = useOffline();
  const [stored, setStored] = useState<{ token: string; value: GroupStepNotices } | null>(null);
  const [error, setError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const revision = useRef(0);
  const pending = useRef(new Set<string>());
  const currentToken = useRef(token);
  currentToken.current = token;
  const value = stored?.token === token ? stored.value : null;
  const latest = useRef(value);
  latest.current = value;
  useEffect(() => { setStored(null); setError(false); }, [token, dataRevision]);

  useEffect(() => {
    let current = true;
    if (!token || !active) return () => { current = false; };
    const accountToken = token;
    let requestId = 0;
    async function refresh() {
      const request = ++requestId;
      const start = revision.current;
      try {
        const next = parseGroupStepNotices(await groupRequest(accountToken, 'groups/step-notifications/'));
        if (current && currentToken.current === accountToken && start === revision.current && request === requestId) {
          setStored({ token: accountToken, value: next });
          setError(false);
        }
      } catch (cause) {
        console.warn('Group step notifications could not be loaded:', cause);
        if (current && currentToken.current === accountToken && start === revision.current && request === requestId) setError(true);
      }
    }
    void refresh();
    const timer = setInterval(() => void refresh(), 30000);
    return () => { current = false; clearInterval(timer); };
  }, [token, active, attempt, dataRevision]);

  const markRead = useCallback(async (groupId: number, stepId?: number, through?: number) => {
    if (!token || !active || offlineClient().getState().offline) return;
    const group = latest.current?.groups.find((item) => item.id === groupId);
    if (!group || (stepId !== undefined && !group.steps.some((item) => item.id === stepId))) return;
    const key = `${token}:${groupId}`;
    if (pending.current.has(key)) return;
    pending.current.add(key);
    revision.current += 1;
    try {
      await groupRequest(token, 'groups/step-notifications/', 'POST', {
        group_id: groupId, through: Math.min(group.through, through ?? group.through),
        ...(stepId === undefined ? {} : { step_id: stepId }),
      });
      if (currentToken.current === token) setAttempt((number) => number + 1);
    } catch (cause) {
      console.warn('Group step notifications could not be marked read:', cause);
      if (currentToken.current === token) setError(true);
    } finally {
      pending.current.delete(key);
    }
  }, [token, active]);

  return { value, error, markRead, retry: () => setAttempt((number) => number + 1) };
}
