import { useSyncExternalStore } from 'react';
import { offlineClient } from './offline';

export function useOffline() {
  const client = offlineClient();
  return useSyncExternalStore(client.subscribe, client.getState, client.getState);
}
