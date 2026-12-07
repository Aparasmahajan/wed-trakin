/**
 * Permission engine — shared by API (enforcement) and apps (UI hints).
 * Rules: docs/02-permissions.md
 *
 *   role → section grant → row scope (+ function filter) → column override
 */
import {
  COLUMN_LEVELS,
  GRANT_LEVELS,
  MONEY_COLUMN_KEYS,
  SCOPES,
  type ColumnLevel,
  type GrantLevel,
  type Role,
  type Scope,
  type Side,
} from '@shaadi/core';

export interface MemberCtx {
  id: string;
  role: Role;
  side: Side;
  /** sections a side admin governs; ignored for other roles */
  adminSections: 'all' | string[];
  canCreateSections?: boolean;
}

export interface SectionCtx {
  id: string;
  isPrivate: boolean;
  archived: boolean;
  /** section type; task sections give every member their own tasks by default */
  type?: string;
  /** keys of the section's custom currency columns (they follow the money columns' access) */
  currencyKeys?: readonly string[];
}

export interface GrantRecord {
  sectionId: string;
  level: GrantLevel;
  scope: Scope;
  functionIds: string[] | null;
  columns: Record<string, ColumnLevel>;
}

export interface EntryCtx {
  side: Side;
  createdBy: string;
  assigneeIds: string[];
  functionId: string | null;
}

export interface SectionAccess {
  level: GrantLevel;
  scope: Scope;
  functionIds: string[] | null;
  columns: Record<string, ColumnLevel>;
  /** custom currency columns of the section (see columnAccess) */
  currencyKeys?: readonly string[];
}

export const NO_ACCESS: SectionAccess = Object.freeze({ level: 'none', scope: 'own', functionIds: null, columns: {} }) as SectionAccess;
const FULL: SectionAccess = Object.freeze({ level: 'manage', scope: 'all', functionIds: null, columns: {} }) as SectionAccess;

// ── ordering helpers ────────────────────────────────────────────────────────
export const levelRank = (l: GrantLevel) => GRANT_LEVELS.indexOf(l);
export const scopeRank = (s: Scope) => SCOPES.indexOf(s);
export const columnRank = (c: ColumnLevel) => COLUMN_LEVELS.indexOf(c);
export const atLeast = (have: GrantLevel, need: GrantLevel) => levelRank(have) >= levelRank(need);
const minColumn = (a: ColumnLevel, b: ColumnLevel): ColumnLevel => (columnRank(a) <= columnRank(b) ? a : b);

export const isOwnerish = (m: Pick<MemberCtx, 'role'>) => m.role === 'owner' || m.role === 'co_owner';

/**
 * Only the owner (and co-owners) see both sides. Everyone else on the bride or
 * groom side, side admins included, is locked to their own side + shared entries,
 * whatever scope a grant names. Shared-side people (e.g. the planner) are not locked.
 */
export const isSideLocked = (m: Pick<MemberCtx, 'role' | 'side'>) => !isOwnerish(m) && m.side !== 'shared';
const onMySide = (m: Pick<MemberCtx, 'side'>, side: Side) => side === m.side || side === 'shared';

/** Does this side admin govern the section? Private sections need explicit assignment. */
export function governs(m: MemberCtx, s: SectionCtx): boolean {
  if (m.role !== 'side_admin') return false;
  if (m.adminSections === 'all') return !s.isPrivate;
  return m.adminSections.includes(s.id);
}

// ── section level ───────────────────────────────────────────────────────────
export function sectionAccess(m: MemberCtx, s: SectionCtx, grant?: GrantRecord | null): SectionAccess {
  const currencyKeys = s.currencyKeys ?? [];
  if (isOwnerish(m)) return currencyKeys.length ? { ...FULL, currencyKeys } : FULL;

  let acc: SectionAccess = grant
    ? { level: grant.level, scope: grant.scope, functionIds: grant.functionIds?.length ? grant.functionIds : null, columns: grant.columns ?? {} }
    : NO_ACCESS;

  if (governs(m, s)) {
    // Side admins manage their governed sections for their side (and shared entries) — never the other side.
    acc = { level: 'manage', scope: 'side', functionIds: null, columns: {} };
  } else if (!grant && s.type === 'task' && !s.isPrivate) {
    // Everyone can always see and tick off their own tasks (docs/02 §6).
    acc = { level: 'write', scope: 'own', functionIds: null, columns: {} };
  }

  if (acc.level === 'none') return NO_ACCESS;
  if (isSideLocked(m) && acc.scope === 'all') acc = { ...acc, scope: 'side' };
  if (currencyKeys.length) acc = { ...acc, currencyKeys };
  if (s.archived) return { ...acc, level: atLeast(acc.level, 'manage') ? 'read' : 'none' };
  return acc;
}

// ── column level ────────────────────────────────────────────────────────────
/**
 * 'paid' is computed from payments: its 'write' level means "may record payments".
 * 'balance' is purely computed, so it is never writable.
 * Custom currency columns are never more open than the amount columns (estimated,
 * final amount), so "No money" also hides them, including ones added later.
 */
export function columnAccess(acc: SectionAccess, columnKey: string): ColumnLevel {
  if (acc.level === 'none') return 'hidden';
  const inherited: ColumnLevel = acc.level === 'read' ? 'read' : 'write';
  const override = acc.columns[columnKey];
  let out = override ? minColumn(inherited, override) : inherited;
  if (acc.currencyKeys?.includes(columnKey) && !MONEY_COLUMN_KEYS.includes(columnKey)) {
    out = minColumn(out, minColumn(columnAccess(acc, 'estimated'), columnAccess(acc, 'final_amount')));
  }
  if (columnKey === 'balance') {
    // balance = final − paid, so it would leak either one if they are hidden
    if (out === 'hidden' || columnAccess(acc, 'final_amount') === 'hidden' || columnAccess(acc, 'paid') === 'hidden') return 'hidden';
    return 'read';
  }
  return out;
}

/** 'paid' column write = may record payments; hidden = may not see payments. */
export const canSeePayments = (acc: SectionAccess) => columnAccess(acc, 'paid') !== 'hidden';
export const canAddPayments = (acc: SectionAccess) => atLeast(acc.level, 'write') && columnAccess(acc, 'paid') === 'write';
export const canConfigureSection = (acc: SectionAccess) => acc.level === 'manage';

// ── row level ───────────────────────────────────────────────────────────────
export function isOwnEntry(m: MemberCtx, e: EntryCtx): boolean {
  return e.createdBy === m.id || e.assigneeIds.includes(m.id);
}

export function inScope(m: MemberCtx, acc: SectionAccess, e: EntryCtx): boolean {
  if (isSideLocked(m) && !onMySide(m, e.side)) return false;
  if (isOwnEntry(m, e)) return true;
  if (acc.scope === 'all') return true;
  if (acc.scope === 'side') return e.side === m.side || e.side === 'shared';
  return false;
}

export function canSeeEntry(m: MemberCtx, acc: SectionAccess, e: EntryCtx): boolean {
  if (!atLeast(acc.level, 'read')) return false;
  if (!inScope(m, acc, e)) return false;
  if (acc.functionIds && !isOwnEntry(m, e) && (!e.functionId || !acc.functionIds.includes(e.functionId))) return false;
  return true;
}

export function canEditEntry(m: MemberCtx, acc: SectionAccess, e: EntryCtx): boolean {
  return atLeast(acc.level, 'write') && canSeeEntry(m, acc, e);
}

/**
 * Can this member create an entry with these attributes?
 * Write access is required, and the new entry must land inside their scope.
 */
export function canCreateEntry(m: MemberCtx, acc: SectionAccess, e: Omit<EntryCtx, 'createdBy'>): boolean {
  if (!atLeast(acc.level, 'write')) return false;
  if ((acc.scope === 'side' || isSideLocked(m)) && !onMySide(m, e.side)) return false;
  if (acc.functionIds && (!e.functionId || !acc.functionIds.includes(e.functionId))) return false;
  return true;
}

/** Keys the member tried to write but may not. Empty = allowed. */
export function forbiddenColumnWrites(acc: SectionAccess, keys: string[]): string[] {
  return keys.filter((k) => columnAccess(acc, k) !== 'write');
}

// ── people & grants (fences) ────────────────────────────────────────────────
export function canInvite(granter: MemberCtx, role: Role, side: Side): boolean {
  if (role === 'owner') return false;
  if (granter.role === 'owner') return true;
  if (granter.role === 'co_owner') return role !== 'co_owner';
  if (granter.role === 'side_admin') return role === 'member' && side === granter.side;
  return false;
}

export function canManageMember(granter: MemberCtx, target: Pick<MemberCtx, 'role' | 'side' | 'id'>): boolean {
  if (granter.id === target.id) return false; // nobody edits their own access
  if (target.role === 'owner') return false;
  if (granter.role === 'owner') return true;
  if (granter.role === 'co_owner') return target.role !== 'co_owner';
  if (granter.role === 'side_admin') return target.role === 'member' && target.side === granter.side;
  return false;
}

/**
 * Who may receive a grant from whom. Plain members with `manage` on a section
 * may share it with members of their own side (validateGrant checks the section).
 */
export function canGrantTo(granter: MemberCtx, target: Pick<MemberCtx, 'role' | 'side' | 'id'>): boolean {
  if (granter.role === 'member') {
    return granter.id !== target.id && target.role === 'member' && (granter.side === 'shared' || target.side === granter.side);
  }
  return canManageMember(granter, target);
}

export function canCreateSection(m: MemberCtx): boolean {
  return isOwnerish(m) || !!m.canCreateSections;
}

export type GrantError =
  | 'cannot_manage_member'
  | 'section_not_managed'
  | 'level_exceeds_granter'
  | 'scope_exceeds_granter'
  | 'column_exceeds_granter'
  | 'functions_exceed_granter';

/**
 * Validates a grant someone wants to give. Enforces the three fences:
 * side (via canManageMember), section (granter must manage it), level (no escalation).
 */
export function validateGrant(
  granter: MemberCtx,
  granterAcc: SectionAccess,
  target: Pick<MemberCtx, 'role' | 'side' | 'id'>,
  grant: GrantRecord,
): GrantError[] {
  const errors: GrantError[] = [];
  if (!canGrantTo(granter, target)) errors.push('cannot_manage_member');
  if (isOwnerish(granter)) return errors;
  if (granterAcc.level !== 'manage') {
    errors.push('section_not_managed');
    return errors;
  }
  if (levelRank(grant.level) > levelRank(granterAcc.level)) errors.push('level_exceeds_granter');
  if (scopeRank(grant.scope) > scopeRank(granterAcc.scope)) errors.push('scope_exceeds_granter');
  if (granterAcc.functionIds) {
    const fns = grant.functionIds ?? [];
    if (!fns.length || fns.some((f) => !granterAcc.functionIds!.includes(f))) errors.push('functions_exceed_granter');
  }
  const granterHidden = Object.entries(granterAcc.columns).filter(([, l]) => l !== 'write');
  for (const [key, gl] of granterHidden) {
    const wanted = columnAccess({ ...grant, functionIds: grant.functionIds ?? null, currencyKeys: granterAcc.currencyKeys }, key);
    if (columnRank(wanted) > columnRank(gl)) {
      errors.push('column_exceeds_granter');
      break;
    }
  }
  return errors;
}

// ── presets ─────────────────────────────────────────────────────────────────
export type ColumnPreset = 'full' | 'no_money' | 'money_read_only' | 'log_payments_only';

export function presetColumns(preset: ColumnPreset, allColumnKeys: string[]): Record<string, ColumnLevel> {
  switch (preset) {
    case 'full':
      return {};
    case 'no_money':
      return Object.fromEntries(MONEY_COLUMN_KEYS.map((k) => [k, 'hidden' as const]));
    case 'money_read_only':
      return Object.fromEntries(MONEY_COLUMN_KEYS.map((k) => [k, 'read' as const]));
    case 'log_payments_only':
      return Object.fromEntries(allColumnKeys.filter((k) => k !== 'paid').map((k) => [k, 'read' as const]));
  }
}

/** One-line human summary used on the "review access" card. */
export function describeAccess(acc: SectionAccess, sectionName: string, functionNames: string[] = []): string {
  if (acc.level === 'none') return `No access to ${sectionName}`;
  const verb = { read: 'can view', write: 'can edit', manage: 'manages' }[acc.level];
  const scope = { all: 'all entries', side: 'their side', own: 'only their own' }[acc.scope];
  const bits = [scope, ...(functionNames.length ? [functionNames.join(' + ')] : [])];
  const money = MONEY_COLUMN_KEYS.every((k) => columnAccess(acc, k) === 'hidden') ? ", can't see amounts" : '';
  return `${verb} ${sectionName} (${bits.join(', ')})${money}`;
}
