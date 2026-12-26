import { WebView } from 'react-native-webview';

export default function ShortVideoEmbed({ url, title }: { url: string; title: string }) {
  return <WebView source={{ uri: url }} style={{ height: 355, flex: 0 }} accessibilityLabel={title}
    incognito originWhitelist={['https://www.tiktok.com']}
    thirdPartyCookiesEnabled={false} sharedCookiesEnabled={false}
    mediaPlaybackRequiresUserAction allowsInlineMediaPlayback
    onShouldStartLoadWithRequest={(request) => request.url === url} />;
}
