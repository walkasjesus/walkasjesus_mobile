import { WebView } from 'react-native-webview';
import type { SpotifyEmbedProps } from './linkPreviewData';

export default function SpotifyEmbed({ url, title, openLink, onError }: SpotifyEmbedProps) {
  function navigate(target: string) {
    if (target === url) return true;
    if (target.startsWith('https://open.spotify.com/')) openLink(target);
    return false;
  }
  return <WebView source={{ uri: url }} style={{ height: 352, flex: 0 }} incognito accessibilityLabel={title}
    originWhitelist={['*']}
    thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false}
    mediaPlaybackRequiresUserAction allowsInlineMediaPlayback
    onShouldStartLoadWithRequest={(request) => navigate(request.url)}
    onOpenWindow={(event) => { navigate(event.nativeEvent.targetUrl); }}
    onError={onError} onHttpError={onError} onContentProcessDidTerminate={onError} />;
}
