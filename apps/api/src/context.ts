import type { MiddlewareHandler } from 'hono';
import {
  NO_ACCESS,
  isOwnerish,
  sectionAccess,
  type GrantRecord,
  type MemberCtx,
  type SectionAccess,
  type SectionCtx,
} from '@shaadi/permissions';
import { store, type GrantRow, type MemberRow, type SectionRow, type WeddingRow } from './store';
import { forbidden, notFound } from './lib';
import type { AuthVars } from './auth';

export type { MemberRow, SectionRow, WeddingRow };

export const toMemberCtx = (m: MemberRow): MemberCtx => ({
  id: m.id,
  role: m.role,
  side: m.side,
  adminSections: m.adminAllSections ? 'all' : m.adminSectionIds,
  canCreateSections: m.canCreateSections,
});

export const toGrantRecord = (g: GrantRow): GrantRecord => ({
  sectionId: g.sectionId,
  level: g.level,
  scope: g.scope,
  functionIds: g.functionIds,
  columns: g.columns,
});

/** Everything a request needs to make permission decisions inside one wedding. */
export class WeddingCtx {
  readonly ctx: MemberCtx;
  private accessCache = new Map<string, SectionAccess>();

  constructor(
    readonly wedding: WeddingRow,
    readonly member: MemberRow,
    readonly sections: SectionRow[],
    readonly grants: Map<string, GrantRecord>,
    /** section id → keys of its custom currency columns */
    readonly currencyKeys: Map<string, string[]> = new Map(),
  ) {
    this.ctx = toMemberCtx(member);
  }

  /** What the permission engine needs to know about a section. */
  sectionCtx(s: SectionRow): SectionCtx {
    return { id: s.id, isPrivate: s.isPrivate, archived: s.archived, type: s.type, currencyKeys: this.currencyKeys.get(s.id) ?? [] };
  }

  get isOwnerish() {
    return isOwnerish(this.ctx);
  }

  section(id: string): SectionRow {
    const s = this.sections.find((x) => x.id === id);
    if (!s) throw notFound('Section not found');
    return s;
  }

  access(sectionId: string): SectionAccess {
    const cached = this.accessCache.get(sectionId);
    if (cached) return cached;
    const s = this.sections.find((x) => x.id === sectionId);
    const acc = s ? sectionAccess(this.ctx, this.sectionCtx(s), this.grants.get(sectionId)) : NO_ACCESS;
    this.accessCache.set(sectionId, acc);
    return acc;
  }

  requireOwnerish() {
    if (!this.isOwnerish) throw forbidden('owner_only', 'Only the wedding owner can do this');
  }
}

export async function loadWeddingCtx(userId: string, weddingId: string): Promise<WeddingCtx> {
  const member = store.findOne('members', (m) => m.weddingId === weddingId && m.userId === userId && m.status === 'active');
  const wedding = store.get('weddings', weddingId);
  // Same response whether the wedding doesn't exist or you're not in it.
  if (!member || !wedding) throw notFound('Wedding not found');

  const sections = store.find('sections', (s) => s.weddingId === weddingId && !s.deletedAt).sort((a, b) => a.position - b.position);
  const sectionIds = new Set(sections.map((s) => s.id));
  const grantRows = store.find('grants', (g) => g.memberId === member.id);
  const currencyKeys = new Map<string, string[]>();
  for (const c of store.find('columns', (c) => c.type === 'currency' && !c.isSystem && sectionIds.has(c.sectionId))) {
    currencyKeys.set(c.sectionId, [...(currencyKeys.get(c.sectionId) ?? []), c.key]);
  }
  return new WeddingCtx(wedding, member, sections, new Map(grantRows.map((g) => [g.sectionId, toGrantRecord(g)])), currencyKeys);
}

export type WVars = AuthVars & { w: WeddingCtx };

/** For routes under /weddings/:wid */
export const withWedding: MiddlewareHandler<{ Variables: WVars }> = async (c, next) => {
  c.set('w', await loadWeddingCtx(c.get('userId'), c.req.param('wid')!));
  await next();
};

export function membersByIds(ids: string[]) {
  const out = new Map<string, MemberRow>();
  for (const id of ids) {
    const m = store.get('members', id);
    if (m) out.set(id, m);
  }
  return out;
}
