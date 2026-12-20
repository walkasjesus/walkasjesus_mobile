import { createContext, useContext } from 'react';
import { Text as NativeText, TextInput as NativeTextInput } from 'react-native';
import type { ComponentProps } from 'react';

export const ReadableFontContext = createContext(false);

export function Text({ style, brand, ...props }: ComponentProps<typeof NativeText> & { brand?: boolean }) {
  const dyslexic = useContext(ReadableFontContext);
  return <NativeText {...props} style={[style, dyslexic && !brand && { fontFamily: 'OpenDyslexic' }]} />;
}

export function TextInput({ style, ...props }: ComponentProps<typeof NativeTextInput>) {
  const dyslexic = useContext(ReadableFontContext);
  return <NativeTextInput {...props} style={[style, dyslexic && { fontFamily: 'OpenDyslexic' }]} />;
}
