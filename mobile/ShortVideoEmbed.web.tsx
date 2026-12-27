import { useEffect, useRef } from 'react';
import { isYoutubeEmbedUrl } from './youtubePreview';

export default function ShortVideoEmbed({ url, html, title, identifyYoutube, onError }: {
  url?: string; html?: string; title: string; identifyYoutube: boolean; onError: () => void;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.origin === 'https://www.tiktok.com' && event.source === frame.current?.contentWindow &&
          event.data && ['onPlayerError', 'onError'].includes(event.data.type)) onError();
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onError]);
  return <iframe ref={frame} src={html ? undefined : url} srcDoc={html} title={title} height={583} onError={onError}
    sandbox={html ? 'allow-scripts allow-popups allow-popups-to-escape-sandbox' :
      'allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox'}
    allow="fullscreen; picture-in-picture" referrerPolicy={identifyYoutube && url && isYoutubeEmbedUrl(url) ? 'strict-origin-when-cross-origin' : 'no-referrer'}
    style={{ border: 0, width: '100%', display: 'block' }} />;
}
