import { Hono } from 'hono';
import { z } from 'zod';
import { inviteSchema, putGrantsSchema, ROLES, SIDES, type GrantDTO, type GrantInput } from '@shaadi/core';
import {
  canGrantTo,
  canInvite,
  canManageMember,
  isOwnerish,
  isSideLocked,
  sectionAccess,
  validateGrant,
  type GrantError,
  type GrantRecord,
} from '@shaadi/permissions';
import { normalisePhone } from '../auth';
import { store, type Tx } from '../store';
import { toGrantRecord, toMemberCtx, withWedding, type MemberRow, type WVars, type WeddingCtx } from '../context';
import { logActivity } from '../data';
import { ApiError, forbidden, notFound, parseBody } from '../lib';
import { memberDTO } from './weddings';
import { issueInviteToken } from './invites';

export const memberRoutes = new Hono<{ Variables: WVars }>();
memberRoutes.use('*', withWedding);

const GRANT_MESSAGES: Record<GrantError, string> = {
  cannot_manage_member: "You can't change this person's access",
  section_not_managed: "You don't manage this section",
  level_exceeds_granter: "You can't give more access than you have",
  scope_exceeds_granter: "You can't give access to more entries than you can see",
  column_exceeds_granter: "You can't show columns that are hidden from you",
  functions_exceed_granter: "You can't give access to functions you don't manage",
};

function memberIn(w: WeddingCtx, mid: string): MemberRow {
  const m = store.get('members', mid);
  if (!m || m.weddingId !== w.wedding.id || m.status === 'removed') throw notFound('Person not found');
  // Bride/groom-side people never see the other side's people
  if (isSideLocked(w.ctx) && m.side !== w.member.side && m.side !== 'shared' && !isOwnerish(m)) throw notFound('Person not found');
  return m;
}

/** Validates every grant against the granter's fences; throws with all problems listed. */
function checkGrants(w: WeddingCtx, target: Pick<MemberRow, 'id' | 'role' | 'side'>, grants: GrantInput[]) {
  const problems: Array<{ sectionId: string; errors: GrantError[] }> = [];
  for (const g of grants) {
    const s = w.sections.find((x) => x.id === g.sectionId);
    if (!s) throw new ApiError(422, 'bad_section', 'Section not found');
    const rec: GrantRecord = { sectionId: g.sectionId, level: g.level, scope: g.scope, functionIds: g.functionIds ?? null, columns: g.columns };
    const errors = validateGrant(w.ctx, w.access(s.id), target, rec);
    if (errors.length) problems.push({ sectionId: s.id, errors });
  }
  if (problems.length) {
    const first = problems[0]!;
    const name = w.section(first.sectionId).name;
    throw forbidden('grant_exceeds_granter', `${name}: ${GRANT_MESSAGES[first.errors[0]!]}`, problems);
  }
}

/** One grant per member per section: updates the existing one, or adds it. */
function applyGrants(tx: Tx, w: WeddingCtx, memberId: string, grants: GrantInput[]) {
  for (const g of grants) {
    const existing = store.findOne('grants', (x) => x.memberId === memberId && x.sectionId === g.sectionId);
    if (g.level === 'none') {
      if (existing) tx.remove('grants', existing.id);
      continue;
    }
    const values = { memberId, sectionId: g.sectionId, level: g.level, scope: g.scope, functionIds: g.functionIds?.length ? g.functionIds : null, columns: g.columns, grantedBy: w.member.id };
    if (existing) tx.update('grants', existing.id, values);
    else tx.insert('grants', values);
  }
}

memberRoutes.post('/', async (c) => {
  const w = c.get('w');
  const body = await parseBody(c, inviteSchema);
  if (!canInvite(w.ctx, body.role, body.side)) {
    throw forbidden('cannot_invite', w.member.role === 'side_admin' ? 'You can invite helpers from your own side only' : "You can't invite people");
  }
  const phone = normalisePhone(body.phone);

  const adminSections = body.role === 'side_admin' ? (body.adminSections ?? 'all') : [];
  if (Array.isArray(adminSections) && adminSections.some((id) => !w.sections.some((s) => s.id === id))) throw new ApiError(422, 'bad_section', 'Section not found');
  const target = { id: '__new__', role: body.role, side: body.side };
  checkGrants(w, target, body.grants);

  const values = {
    weddingId: w.wedding.id,
    // Set when they accept, even if they already have an account
    userId: null,
    name: body.name,
    phone,
    role: body.role,
    side: body.side,
    canCreateSections: w.isOwnerish ? !!body.canCreateSections : false,
    adminAllSections: adminSections === 'all',
    adminSectionIds: Array.isArray(adminSections) ? adminSections : [],
    // Everyone joins by saying yes, through the link or their invitations list
    status: 'invited' as const,
    invitedBy: w.member.id,
  };
  const m = await store.tx((tx) => {
    // Checked inside the tx so two parallel invites of one phone can't both get in
    const existing = store.findOne('members', (x) => x.weddingId === w.wedding.id && x.phone === phone);
    if (existing?.status === 'invited') throw new ApiError(409, 'already_invited', `${existing.name} is already invited — send the link again from their page`);
    if (existing && existing.status !== 'removed') throw new ApiError(409, 'already_member', `${existing.name} is already part of this wedding`);
    const row = existing ? tx.update('members', existing.id, values) : tx.insert('members', values);
    if (existing) for (const g of store.find('grants', (x) => x.memberId === row.id)) tx.remove('grants', g.id);
    applyGrants(tx, w, row.id, body.grants);
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'member', entityId: row.id, action: 'invite', summary: `${w.member.name} invited ${row.name}`, meta: { side: row.side } });
    const link = issueInviteToken(tx, row.id);
    return { row: store.get('members', row.id) ?? row, link };
  });
  // The token is only ever shown here and on resend; we keep just its hash
  return c.json({ ...memberDTO(m.row, w), inviteToken: m.link.token }, 201);
});

/** New link for someone who hasn't joined yet (the old link stops working). */
memberRoutes.post('/:mid/invite-link', async (c) => {
  const w = c.get('w');
  const m = memberIn(w, c.req.param('mid'));
  if (!canManageMember(w.ctx, m)) throw forbidden('cannot_manage_member', "You can't invite this person");
  if (m.status !== 'invited') throw new ApiError(409, 'already_joined', `${m.name} has already joined`);
  const link = await store.tx((tx) => {
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'member', entityId: m.id, action: 'reinvite', summary: `${w.member.name} sent ${m.name} a new invite link`, meta: { side: m.side } });
    return issueInviteToken(tx, m.id);
  });
  return c.json({ inviteToken: link.token, inviteExpiresAt: link.expiresAt.toISOString() });
});

const memberPatchSchema = z.object({
  name: z.string().trim().min(1).max(80).optional(),
  role: z.enum(ROLES).exclude(['owner']).optional(),
  side: z.enum(SIDES).optional(),
  adminSections: z.union([z.literal('all'), z.array(z.uuid())]).optional(),
  canCreateSections: z.boolean().optional(),
});

/** Role, side and admin scope are owner decisions. Side admins may only rename their helpers. */
memberRoutes.patch('/:mid', async (c) => {
  const w = c.get('w');
  const m = memberIn(w, c.req.param('mid'));
  if (!canManageMember(w.ctx, m)) throw forbidden('cannot_manage_member', "You can't change this person");
  const body = await parseBody(c, memberPatchSchema);
  const structural = body.role !== undefined || body.side !== undefined || body.adminSections !== undefined || body.canCreateSections !== undefined;
  if (structural && !w.isOwnerish) throw forbidden('owner_only', 'Only the owner can change roles and sides');
  if (body.role === 'co_owner' && w.member.role !== 'owner') throw forbidden('owner_only', 'Only the owner can add co-owners');
  const row = await store.tx((tx) => {
    const row = tx.update('members', m.id, {
      name: body.name,
      role: body.role,
      side: body.side,
      canCreateSections: body.canCreateSections,
      ...(body.adminSections !== undefined && {
        adminAllSections: body.adminSections === 'all',
        adminSectionIds: body.adminSections === 'all' ? [] : body.adminSections,
      }),
    });
    if (structural) {
      logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'member', entityId: m.id, action: 'update', summary: `${w.member.name} changed ${m.name}'s role`, meta: { side: row.side, prevSide: m.side }, diff: body });
    }
    return row;
  });
  return c.json(memberDTO(row, w));
});

memberRoutes.delete('/:mid', async (c) => {
  const w = c.get('w');
  const m = memberIn(w, c.req.param('mid'));
  if (!canManageMember(w.ctx, m)) throw forbidden('cannot_manage_member', "You can't remove this person");
  await store.tx((tx) => {
    tx.update('members', m.id, { status: 'removed' });
    for (const g of store.find('grants', (x) => x.memberId === m.id)) tx.remove('grants', g.id);
    logActivity(tx, { weddingId: w.wedding.id, actor: w.member.id, entity: 'member', entityId: m.id, action: 'remove', summary: `${w.member.name} removed ${m.name}`, meta: { side: m.side } });
  });
  return c.json({ ok: true });
});

/** A member's grants, plus each section's *effective* access (admins get access without explicit grants). */
memberRoutes.get('/:mid/grants', async (c) => {
  const w = c.get('w');
  const m = memberIn(w, c.req.param('mid'));
  // Yourself, people you manage, or (for section managers) people of your side you could share with
  const canShare = canGrantTo(w.ctx, m) && w.sections.some((s) => w.access(s.id).level === 'manage');
  if (m.id !== w.member.id && !(w.isOwnerish || canManageMember(w.ctx, m) || canShare)) {
    throw forbidden('cannot_manage_member', "You can't see this person's access");
  }
  const rows = store.find('grants', (g) => g.memberId === m.id);
  const mctx = toMemberCtx(m);
  const grants = new Map(rows.map((r) => [r.sectionId, toGrantRecord(r)]));
  // Only show sections the viewer can see themselves
  const visible = w.sections.filter((s) => w.access(s.id).level !== 'none');
  return c.json(
    visible.map((s) => {
      const explicit = grants.get(s.id);
      const eff = sectionAccess(mctx, w.sectionCtx(s), explicit);
      const dto: GrantDTO & { explicit: boolean } = {
        sectionId: s.id,
        level: eff.level,
        scope: eff.scope,
        functionIds: eff.functionIds,
        columns: eff.columns,
        explicit: !!explicit,
      };
      return dto;
    }),
  );
});

/** Upserts grants for the listed sections only (level "none" removes). Other sections are untouched. */
memberRoutes.put('/:mid/grants', async (c) => {
  const w = c.get('w');
  const m = memberIn(w, c.req.param('mid'));
  const { grants } = await parseBody(c, putGrantsSchema);
  checkGrants(w, m, grants);
  // Lowering or removing an existing grant also requires managing that section (checked above for each listed section).
  await store.tx((tx) => {
    applyGrants(tx, w, m.id, grants);
    logActivity(tx, {
      weddingId: w.wedding.id,
      actor: w.member.id,
      entity: 'grant',
      entityId: m.id,
      action: 'update',
      summary: `${w.member.name} changed ${m.name}'s access to ${grants.map((g) => w.section(g.sectionId).name).join(', ')}`,
      meta: { side: m.side },
      diff: { grants },
    });
  });
  return c.json({ ok: true });
});

