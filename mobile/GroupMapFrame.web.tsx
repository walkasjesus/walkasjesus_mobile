import { useEffect, useRef } from 'react';
import { parseMapMessage } from './groupMapData';
import type { MapFrameProps } from './groupMapData';

export default function GroupMapFrame({ url, language, onMessage, onError }: MapFrameProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow || event.origin !== new URL(url).origin) return;
      try { onMessage(parseMapMessage(event.data)); }
      catch (cause) { console.warn('Group map failed:', cause); onError(); }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [url, onMessage, onError]);
  return <iframe ref={frame} src={url} title={language === 'nl' ? 'Groepenkaart' : 'Group map'}
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    referrerPolicy="strict-origin-when-cross-origin" onError={onError}
    style={{ border: 0, width: '100%', height: '100%', flex: 1 }} />;
}
