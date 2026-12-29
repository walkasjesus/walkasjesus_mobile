import { Linking } from 'react-native';
import { WebView } from 'react-native-webview';
import { parseMapMessage } from './groupMapData';
import type { MapFrameProps } from './groupMapData';

export default function GroupMapFrame({ url, onMessage, onError }: MapFrameProps) {
  function navigate(target: string) {
    if (target === url) return true;
    if (/^https:\/\/(www\.openstreetmap\.org|leafletjs\.com)\//.test(target) ||
        target === 'https://github.com/Leaflet/Leaflet.markercluster/blob/v1.5.3/MIT-LICENCE.txt') {
      void Linking.openURL(target).catch((cause) => { console.warn('Map source link failed:', cause); onError(); });
    }
    return false;
  }
  return <WebView source={{ uri: url }} style={{ flex: 1 }}
    applicationNameForUserAgent="WalkAsJesusDevelopment/1.0"
    onShouldStartLoadWithRequest={(request) => navigate(request.url)}
    onOpenWindow={(event) => { navigate(event.nativeEvent.targetUrl); }}
    onError={onError} onHttpError={onError} onContentProcessDidTerminate={onError}
    onMessage={(event) => {
      try { onMessage(parseMapMessage(event.nativeEvent.data)); }
      catch (cause) { console.warn('Group map failed:', cause); onError(); }
    }} />;
}
