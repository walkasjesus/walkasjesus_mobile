import type { SpotifyEmbedProps } from './linkPreviewData';

export default function SpotifyEmbed({ url, title, onError }: SpotifyEmbedProps) {
  return <iframe src={url} title={title} height={352}
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    allow="encrypted-media; fullscreen; picture-in-picture" referrerPolicy="no-referrer"
    onError={onError} style={{ border: 0, width: '100%', display: 'block' }} />;
}
