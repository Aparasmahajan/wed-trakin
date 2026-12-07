import { describe, expect, it } from 'vitest';
import {
  canAddPayments,
  canCreateEntry,
  canEditEntry,
  canInvite,
  canManageMember,
  canSeeEntry,
  columnAccess,
  describeAccess,
  presetColumns,
  sectionAccess,
  validateGrant,
  type EntryCtx,
  type GrantRecord,
  type MemberCtx,
  type SectionCtx,
} from './index';

const owner: MemberCtx = { id: 'o', role: 'owner', side: 'bride', adminSections: [] };
const brideAdmin: MemberCtx = { id: 'ba', role: 'side_admin', side: 'bride', adminSections: 'all' };
const groomAdmin: MemberCtx = { id: 'ga', role: 'side_admin', side: 'groom', adminSections: ['decor'] };
const rohit: MemberCtx = { id: 'r', role: 'member', side: 'bride', adminSections: [] };
const groomCousin: MemberCtx = { id: 'gc', role: 'member', side: 'groom', adminSections: [] };

const decor: SectionCtx = { id: 'decor', isPrivate: false, archived: false };
const jewellery: SectionCtx = { id: 'jewel', isPrivate: true, archived: false };
const archived: SectionCtx = { id: 'old', isPrivate: false, archived: true };

const grant = (g: Partial<GrantRecord>): GrantRecord => ({
  sectionId: 'decor',
  level: 'write',
  scope: 'all',
  functionIds: null,
  columns: {},
  ...g,
});
const entry = (e: Partial<EntryCtx>): EntryCtx => ({ side: 'shared', createdBy: 'x', assigneeIds: [], functionId: null, ...e });

describe('section access', () => {
  it('owner always manages everything, even private sections', () => {
    expect(sectionAccess(owner, jewellery).level).toBe('manage');
  });

  it('member with no grant sees nothing', () => {
    expect(sectionAccess(rohit, decor).level).toBe('none');
  });

  it('side admin with "all" governs public sections at side scope', () => {
    const a = sectionAccess(brideAdmin, decor);
    expect(a).toMatchObject({ level: 'manage', scope: 'side' });
  });

  it('side admin with "all" does NOT get private sections', () => {
    expect(sectionAccess(brideAdmin, jewellery).level).toBe('none');
  });

  it('side admin governs only listed sections', () => {
    expect(sectionAccess(groomAdmin, decor).level).toBe('manage');
    expect(sectionAccess(groomAdmin, { ...decor, id: 'catering' }).level).toBe('none');
  });

  it('archived sections become read-only for managers and hidden for others', () => {
    expect(sectionAccess(brideAdmin, archived).level).toBe('read');
    expect(sectionAccess(rohit, archived, grant({ sectionId: 'old' })).level).toBe('none');
  });
});

describe('row scope', () => {
  const sideWrite = sectionAccess(rohit, decor, grant({ scope: 'side' }));

  it('side scope sees own side + shared, not the other side', () => {
    expect(canSeeEntry(rohit, sideWrite, entry({ side: 'bride' }))).toBe(true);
    expect(canSeeEntry(rohit, sideWrite, entry({ side: 'shared' }))).toBe(true);
    expect(canSeeEntry(rohit, sideWrite, entry({ side: 'groom' }))).toBe(false);
  });

  it('own scope sees only created or assigned entries', () => {
    const own = sectionAccess(rohit, decor, grant({ scope: 'own' }));
    expect(canSeeEntry(rohit, own, entry({ createdBy: 'r' }))).toBe(true);
    expect(canSeeEntry(rohit, own, entry({ assigneeIds: ['r'] }))).toBe(true);
    expect(canSeeEntry(rohit, own, entry({}))).toBe(false);
  });

  it('function filter limits entries to listed functions', () => {
    const acc = sectionAccess(rohit, decor, grant({ functionIds: ['sangeet'] }));
    expect(canSeeEntry(rohit, acc, entry({ functionId: 'sangeet' }))).toBe(true);
    expect(canSeeEntry(rohit, acc, entry({ functionId: 'haldi' }))).toBe(false);
    expect(canSeeEntry(rohit, acc, entry({ functionId: null }))).toBe(false);
  });

  it('read grant cannot edit', () => {
    const acc = sectionAccess(rohit, decor, grant({ level: 'read' }));
    expect(canSeeEntry(rohit, acc, entry({}))).toBe(true);
    expect(canEditEntry(rohit, acc, entry({}))).toBe(false);
  });

  it('cannot create an entry outside own scope', () => {
    expect(canCreateEntry(rohit, sideWrite, { side: 'groom', assigneeIds: [], functionId: null })).toBe(false);
    expect(canCreateEntry(rohit, sideWrite, { side: 'bride', assigneeIds: [], functionId: null })).toBe(true);
  });
});

describe('columns', () => {
  it('inherits from section level', () => {
    expect(columnAccess(sectionAccess(rohit, decor, grant({ level: 'read' })), 'title')).toBe('read');
    expect(columnAccess(sectionAccess(rohit, decor, grant({})), 'title')).toBe('write');
  });

  it('overrides only lower access, never raise it', () => {
    const acc = sectionAccess(rohit, decor, grant({ level: 'read', columns: { title: 'write' } }));
    expect(columnAccess(acc, 'title')).toBe('read');
  });

  it('no_money preset hides all money and payments', () => {
    const acc = sectionAccess(rohit, decor, grant({ columns: presetColumns('no_money', []) }));
    for (const k of ['estimated', 'final_amount', 'paid', 'balance']) expect(columnAccess(acc, k)).toBe('hidden');
    expect(canAddPayments(acc)).toBe(false);
    expect(columnAccess(acc, 'title')).toBe('write');
  });

  it('balance is never writable and hides if final or paid is hidden', () => {
    expect(columnAccess(sectionAccess(owner, decor), 'balance')).toBe('read');
    const acc = sectionAccess(rohit, decor, grant({ columns: { final_amount: 'hidden' } }));
    expect(columnAccess(acc, 'balance')).toBe('hidden');
  });

  it('log_payments_only: can add payments, cannot edit amounts', () => {
    const acc = sectionAccess(rohit, decor, grant({ columns: presetColumns('log_payments_only', ['title', 'estimated', 'final_amount', 'paid']) }));
    expect(canAddPayments(acc)).toBe(true);
    expect(columnAccess(acc, 'final_amount')).toBe('read');
  });
});

describe('fences', () => {
  const adminAcc = sectionAccess(groomAdmin, decor);

  it('side admin can only invite members of own side', () => {
    expect(canInvite(groomAdmin, 'member', 'groom')).toBe(true);
    expect(canInvite(groomAdmin, 'member', 'bride')).toBe(false);
    expect(canInvite(groomAdmin, 'side_admin', 'groom')).toBe(false);
    expect(canInvite(owner, 'side_admin', 'groom')).toBe(true);
    expect(canInvite(owner, 'owner', 'groom')).toBe(false);
  });

  it('side admin cannot manage other side, admins, owner, or self', () => {
    expect(canManageMember(groomAdmin, groomCousin)).toBe(true);
    expect(canManageMember(groomAdmin, rohit)).toBe(false);
    expect(canManageMember(groomAdmin, brideAdmin)).toBe(false);
    expect(canManageMember(groomAdmin, owner)).toBe(false);
    expect(canManageMember(groomAdmin, groomAdmin)).toBe(false);
  });

  it('side admin grant within fences is valid', () => {
    expect(validateGrant(groomAdmin, adminAcc, groomCousin, grant({ scope: 'side' }))).toEqual([]);
  });

  it('side admin cannot widen scope beyond their own', () => {
    expect(validateGrant(groomAdmin, adminAcc, groomCousin, grant({ scope: 'all' }))).toContain('scope_exceeds_granter');
  });

  it('side admin cannot grant on a section they do not manage', () => {
    const cateringAcc = sectionAccess(groomAdmin, { ...decor, id: 'catering' });
    expect(validateGrant(groomAdmin, cateringAcc, groomCousin, grant({ sectionId: 'catering', scope: 'side' }))).toContain('section_not_managed');
  });

  it('member with manage + hidden money cannot grant visible money', () => {
    const mgr: MemberCtx = { ...rohit, id: 'mgr' };
    const mgrAcc = sectionAccess(mgr, decor, grant({ level: 'manage', columns: presetColumns('no_money', []) }));
    const errs = validateGrant(mgr, mgrAcc, rohit, grant({}));
    expect(errs).toContain('column_exceeds_granter');
    expect(validateGrant(mgr, mgrAcc, rohit, grant({ scope: 'side', columns: presetColumns('no_money', []) }))).toEqual([]);
  });

  it('owner may grant anything to anyone but the owner', () => {
    expect(validateGrant(owner, sectionAccess(owner, jewellery), rohit, grant({ level: 'manage' }))).toEqual([]);
  });
});

describe('describeAccess', () => {
  it('reads like a sentence', () => {
    const acc = sectionAccess(rohit, decor, grant({ scope: 'side', functionIds: ['s'], columns: presetColumns('no_money', []) }));
    expect(describeAccess(acc, 'Decor', ['Sangeet'])).toBe("can edit Decor (their side, Sangeet), can't see amounts");
  });
});

describe('custom money columns', () => {
  const catering: SectionCtx = { id: 'catering', isPrivate: false, archived: false, currencyKeys: ['per_plate'] };

  it('"No money" also hides custom currency columns, even ones added after the grant', () => {
    const acc = sectionAccess(rohit, catering, grant({ sectionId: 'catering', columns: presetColumns('no_money', []) }));
    expect(columnAccess(acc, 'per_plate')).toBe('hidden');
    const later = sectionAccess(rohit, { ...catering, currencyKeys: ['per_plate', 'deposit'] }, grant({ sectionId: 'catering', columns: presetColumns('no_money', []) }));
    expect(columnAccess(later, 'deposit')).toBe('hidden');
  });

  it('"Money view-only" and "Log payments only" make custom currency columns read-only', () => {
    const ro = sectionAccess(rohit, catering, grant({ sectionId: 'catering', columns: presetColumns('money_read_only', []) }));
    expect(columnAccess(ro, 'per_plate')).toBe('read');
    const lp = sectionAccess(rohit, catering, grant({ sectionId: 'catering', columns: presetColumns('log_payments_only', ['title', 'estimated', 'final_amount', 'paid']) }));
    expect(columnAccess(lp, 'per_plate')).toBe('read');
  });

  it('without money limits, custom currency columns follow the section level', () => {
    expect(columnAccess(sectionAccess(rohit, catering, grant({ sectionId: 'catering' })), 'per_plate')).toBe('write');
    expect(columnAccess(sectionAccess(owner, catering), 'per_plate')).toBe('write');
  });

  it('a manager who cannot see money cannot show custom money columns', () => {
    const mgr: MemberCtx = { id: 'mgr', role: 'member', side: 'bride', adminSections: [] };
    const mgrAcc = sectionAccess(mgr, catering, grant({ sectionId: 'catering', level: 'manage', columns: presetColumns('no_money', []) }));
    expect(columnAccess(mgrAcc, 'per_plate')).toBe('hidden');
    expect(validateGrant(mgr, mgrAcc, rohit, grant({ sectionId: 'catering', columns: { per_plate: 'write' } }))).toContain('column_exceeds_granter');
  });
});

describe('own tasks by default', () => {
  const tasks: SectionCtx = { id: 'tasks', isPrivate: false, archived: false, type: 'task' };

  it('a member with no grant sees and can tick off tasks assigned to them, nothing else', () => {
    const acc = sectionAccess(rohit, tasks);
    expect(acc).toMatchObject({ level: 'write', scope: 'own' });
    const mine = entry({ createdBy: 'o', assigneeIds: ['r'] });
    expect(canSeeEntry(rohit, acc, mine)).toBe(true);
    expect(canEditEntry(rohit, acc, mine)).toBe(true);
    expect(canSeeEntry(rohit, acc, entry({ createdBy: 'o', assigneeIds: ['someone'] }))).toBe(false);
  });

  it('an explicit grant replaces the default; private or non-task sections get nothing', () => {
    expect(sectionAccess(rohit, tasks, grant({ sectionId: 'tasks', level: 'read', scope: 'side' }))).toMatchObject({ level: 'read', scope: 'side' });
    expect(sectionAccess(rohit, { ...tasks, isPrivate: true }).level).toBe('none');
    expect(sectionAccess(rohit, decor).level).toBe('none');
  });
});

describe('side lock: only the owner sees both sides', () => {
  const brideEntry = entry({ side: 'bride', createdBy: 'o' });
  const groomEntry = entry({ side: 'groom', createdBy: 'o' });

  it('side admins see their side + shared, even with an explicit "all" grant', () => {
    const acc = sectionAccess(groomAdmin, decor, grant({ scope: 'all' }));
    expect(acc.scope).toBe('side');
    expect(canSeeEntry(groomAdmin, acc, groomEntry)).toBe(true);
    expect(canSeeEntry(groomAdmin, acc, entry({ side: 'shared' }))).toBe(true);
    expect(canSeeEntry(groomAdmin, acc, brideEntry)).toBe(false);
    const extra = sectionAccess(groomAdmin, { ...decor, id: 'catering' }, grant({ sectionId: 'catering', level: 'read', scope: 'all' }));
    expect(canSeeEntry(groomAdmin, extra, brideEntry)).toBe(false);
  });

  it('bride/groom members are capped to their side too, even for entries assigned to them', () => {
    const acc = sectionAccess(groomCousin, decor, grant({ scope: 'all' }));
    expect(acc.scope).toBe('side');
    expect(canSeeEntry(groomCousin, acc, brideEntry)).toBe(false);
    expect(canSeeEntry(groomCousin, acc, entry({ side: 'bride', assigneeIds: ['gc'] }))).toBe(false);
    const own = sectionAccess(groomCousin, decor, grant({ scope: 'own' }));
    expect(canCreateEntry(groomCousin, own, { side: 'bride', assigneeIds: [], functionId: null })).toBe(false);
    expect(canCreateEntry(groomCousin, own, { side: 'groom', assigneeIds: [], functionId: null })).toBe(true);
  });

  it('owners and shared-side people are not side-locked', () => {
    expect(canSeeEntry(owner, sectionAccess(owner, decor), groomEntry)).toBe(true);
    const planner: MemberCtx = { id: 'pl', role: 'member', side: 'shared', adminSections: [] };
    const acc = sectionAccess(planner, decor, grant({ scope: 'all' }));
    expect(canSeeEntry(planner, acc, brideEntry) && canSeeEntry(planner, acc, groomEntry)).toBe(true);
  });
});
