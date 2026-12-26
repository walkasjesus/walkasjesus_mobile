import { WebView } from 'react-native-webview';

export default function ShortVideoEmbed({ url, html, title, onError }: {
  url?: string; html?: string; title: string; onError: () => void;
}) {
  return <WebView source={html ? { html, baseUrl: 'https://www.instagram.com' } : { uri: url! }}
    style={{ height: 583, flex: 0 }} accessibilityLabel={title} onError={onError} onHttpError={onError}
    incognito originWhitelist={['https://www.tiktok.com', 'https://www.instagram.com', 'https://www.youtube-nocookie.com', 'about:blank']}
    thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false}
    allowFileAccess={false} allowFileAccessFromFileURLs={false} allowUniversalAccessFromFileURLs={false}
    mixedContentMode="never"
    mediaPlaybackRequiresUserAction allowsInlineMediaPlayback
    onShouldStartLoadWithRequest={(request) => {
      if (request.url === 'about:blank') return true;
      try {
        const destination = new URL(request.url);
        return destination.protocol === 'https:' && !destination.username && !destination.password &&
          !destination.port && (html ? destination.hostname === 'www.instagram.com' : request.url === url);
      } catch { return false; }
    }} />;
}
