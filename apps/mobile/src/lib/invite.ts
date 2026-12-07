import * as Linking from 'expo-linking';
import { Linking as RNLinking, Platform, Share } from 'react-native';
import { storage } from './storage';

/**
 * Link that opens the join page. On the web it's this site's address; in the app it
 * uses EXPO_PUBLIC_APP_URL (the hosted web app) so it opens for people without the app,
 * falling back to the app's own link scheme.
 */
export function inviteUrl(token: string) {
  const base = process.env.EXPO_PUBLIC_APP_URL ?? (Platform.OS === 'web' ? globalThis.location?.origin : undefined);
  return base ? `${base.replace(/\/$/, '')}/join/${token}` : Linking.createURL(`/join/${token}`);
}

export function inviteMessage(o: { name: string; weddingTitle?: string; phone?: string | null; token: string }) {
  const last4 = o.phone ? o.phone.slice(-4) : null;
  return [
    `Namaste ${o.name}! You've been invited to "${o.weddingTitle ?? 'our wedding'}" on Shaadi Ledger to help plan 🌼`,
    `Tap to join: ${inviteUrl(o.token)}`,
    `Log in with your number${last4 ? ` ending ${last4}` : ''}. The link works once and expires in 7 days.`,
  ].join('\n\n');
}

/** Opens WhatsApp with the message ready to send (WhatsApp Web on a computer). */
export async function shareOnWhatsApp(msg: string) {
  if (Platform.OS === 'web') {
    globalThis.open?.(`https://wa.me/?text=${encodeURIComponent(msg)}`, '_blank', 'noopener');
    return;
  }
  const wa = `whatsapp://send?text=${encodeURIComponent(msg)}`;
  if (await RNLinking.canOpenURL(wa).catch(() => false)) await RNLinking.openURL(wa);
  else await Share.share({ message: msg });
}

/** An invite link opened while logged out: remembered across the login screen, then accepted. */
const PENDING_KEY = 'shaadi.pendingInvite';
export const pendingInvite = {
  get: () => storage.get(PENDING_KEY),
  set: (token: string) => storage.set(PENDING_KEY, token),
  clear: () => storage.remove(PENDING_KEY),
};
