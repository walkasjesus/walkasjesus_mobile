import { useEffect, useMemo, useRef } from 'react';
import { editorHtml, parseNotes } from './richNotes';
import type { NotesEditorProps } from './richNotes';

export default function NotesEditor({ initial, language, readOnly = false, onChange, onError }: NotesEditorProps) {
  const frame = useRef<HTMLIFrameElement>(null);
  const html = useMemo(() => editorHtml(initial, language, readOnly), [initial, language, readOnly]);
  useEffect(() => {
    const receive = (event: MessageEvent) => {
      if (event.source !== frame.current?.contentWindow) return;
      try {
        const data: unknown = JSON.parse(event.data);
        if (!data || typeof data !== 'object' || !('type' in data) || data.type !== 'notes' || !('document' in data)) throw new Error('Invalid editor response');
        onChange(parseNotes(data.document));
      } catch (cause) { console.warn('Notes editor failed:', cause); onError(); }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [onChange, onError]);
  return <iframe ref={frame} title={language === 'nl' ? 'Mijn aantekeningen' : 'Private notes'} srcDoc={html}
    sandbox="allow-scripts" onError={onError} style={{ border: 0, width: '100%', height: '100%', flex: 1 }} />;
}
