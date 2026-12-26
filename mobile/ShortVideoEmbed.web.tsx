export default function ShortVideoEmbed({ url, title }: { url: string; title: string }) {
  return <iframe src={url} title={title} height={355}
    sandbox="allow-scripts allow-same-origin allow-popups allow-popups-to-escape-sandbox"
    allow="fullscreen; picture-in-picture" referrerPolicy="no-referrer"
    style={{ border: 0, width: '100%', display: 'block' }} />;
}
