import type { ComponentProps } from 'react';
import { KeyboardAvoidingView, Platform } from 'react-native';

export default function KeyboardAwareView(props: ComponentProps<typeof KeyboardAvoidingView>) {
  return <KeyboardAvoidingView {...props} behavior={Platform.OS === 'ios' ? 'padding' : undefined} />;
}
