import { createContext } from 'react';

export type PrivateReplyRequest = { userId: number };
export const PrivateReplyNavigation = createContext<((userId: number) => void) | null>(null);
