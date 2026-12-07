import { useLocalSearchParams } from 'expo-router';
import { createContext, useContext } from 'react';
import type { MemberDTO } from '@shaadi/core';
import type { MemberCtx } from '@shaadi/permissions';
import { useWedding } from './query';

/**
 * The wedding id, provided once by app/w/[wid]/_layout.tsx. Tab screens opened by
 * tapping a tab don't always receive the parent's dynamic segment as a param.
 */
export const WeddingIdContext = createContext<string | null>(null);

export function useWid(): string {
  const fromLayout = useContext(WeddingIdContext);
  const { wid } = useLocalSearchParams<{ wid: string }>();
  return (fromLayout ?? wid)!;
}

export const toCtx = (m: MemberDTO): MemberCtx => ({
  id: m.id,
  role: m.role,
  side: m.side,
  adminSections: m.adminSections,
  canCreateSections: m.canCreateSections,
});

/** The viewer's role in this wedding (UI hints only — the API enforces). */
export function useMe() {
  const wid = useWid();
  const w = useWedding(wid);
  const me = w.data?.me;
  return {
    wid,
    wedding: w.data,
    me,
    ctx: me ? toCtx(me) : null,
    isOwnerish: me?.role === 'owner' || me?.role === 'co_owner',
    isSideAdmin: me?.role === 'side_admin',
    loading: w.isLoading,
  };
}

export function daysUntil(date: string | null | undefined): number | null {
  if (!date) return null;
  const d = new Date(date + 'T00:00:00');
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return Math.round((d.getTime() - today.getTime()) / 864e5);
}

export const fmtDate = (d: string | null | undefined, opts: Intl.DateTimeFormatOptions = { day: 'numeric', month: 'short' }) =>
  d ? new Date(d.length === 10 ? d + 'T00:00:00' : d).toLocaleDateString('en-IN', opts) : '';

export const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
