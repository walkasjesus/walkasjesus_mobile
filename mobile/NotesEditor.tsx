import { useMemo } from 'react';
import { WebView } from 'react-native-webview';
import { editorHtml, parseNotes } from './richNotes';
import type { NotesEditorProps } from './richNotes';

export default function NotesEditor({ initial, language, readOnly = false, onChange, onError }: NotesEditorProps) {
  const html = useMemo(() => editorHtml(initial, language, readOnly), [initial, language, readOnly]);
  return <WebView source={{ html }} style={{ flex: 1 }} originWhitelist={['*']}
    onShouldStartLoadWithRequest={(request) => request.url === 'about:blank'}
    onError={onError} onHttpError={onError} onContentProcessDidTerminate={onError}
    onMessage={(event) => {
      try {
        const data: unknown = JSON.parse(event.nativeEvent.data);
        if (!data || typeof data !== 'object' || !('type' in data) || data.type !== 'notes' || !('document' in data)) throw new Error('Invalid editor response');
        onChange(parseNotes(data.document));
      } catch (cause) { console.warn('Notes editor failed:', cause); onError(); }
    }} />;
}
