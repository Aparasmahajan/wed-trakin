/**
 * Table definitions for the Google Sheets store. Each table is one tab in the
 * spreadsheet; the first row holds the column names below (matched by name, so
 * new columns can be added at the end without a migration).
 *
 * Money is integer paise. Timestamps are kept as Date in memory and ISO text in
 * the sheet; dates are 'YYYY-MM-DD' text; arrays and objects are JSON text.
 */
import type { ColumnLevel, GrantLevel, Role, Scope, Side } from '@shaadi/core';

export type CellType = 'str' | 'num' | 'bool' | 'ts' | 'json';

export interface UserRow {
  id: string;
  phone: string;
  name: string;
  createdAt: Date;
}

/** One row per phone; `id` is the phone number. */
export interface OtpRow {
  id: string;
  codeHash: string;
  expiresAt: Date;
  attempts: number;
}

/**
 * One logged-in device. The refresh token is `<id>.<secret>`; only a hash of the
 * secret is kept, plus the previous one so a stolen, already-used token can be spotted.
 */
export interface SessionRow {
  id: string;
  userId: string;
  refreshHash: string;
  prevRefreshHash: string | null;
  rotatedAt: Date;
  device: string;
  createdAt: Date;
  lastUsedAt: Date;
  /** Sliding: pushed forward on every refresh, but never past createdAt + the absolute limit */
  expiresAt: Date;
  revokedAt: Date | null;
}

export interface WeddingRow {
  id: string;
  brideName: string;
  groomName: string;
  date: string | null;
  city: string | null;
  template: string;
  totalBudget: number | null;
  approvalThreshold: number | null;
  ownerUserId: string;
  createdAt: Date;
}

export interface MemberRow {
  id: string;
  weddingId: string;
  /** null until the invited person logs in with this phone */
  userId: string | null;
  name: string;
  phone: string;
  role: Role;
  side: Side;
  canCreateSections: boolean;
  adminAllSections: boolean;
  adminSectionIds: string[];
  status: 'invited' | 'active' | 'removed';
  invitedBy: string | null;
  createdAt: Date;
  /** Hash of the single-use invite link token; cleared once used */
  inviteTokenHash: string | null;
  inviteExpiresAt: Date | null;
}

export interface FunctionRow {
  id: string;
  weddingId: string;
  name: string;
  startsAt: Date | null;
  venue: string | null;
  hostSide: Side;
  budget: number | null;
  notes: string | null;
  position: number;
  archived: boolean;
}

export interface SectionRow {
  id: string;
  weddingId: string;
  key: string | null;
  name: string;
  type: string;
  icon: string;
  color: string;
  isDefault: boolean;
  isPrivate: boolean;
  budget: number | null;
  position: number;
  archived: boolean;
  deletedAt: Date | null;
  createdBy: string | null;
}

export interface ColumnRow {
  id: string;
  sectionId: string;
  key: string;
  label: string;
  type: string;
  isSystem: boolean;
  required: boolean;
  options: string[] | null;
  position: number;
}

export interface EntryRow {
  id: string;
  weddingId: string;
  sectionId: string;
  functionId: string | null;
  side: Side;
  splitBridePct: number;
  title: string;
  estimated: number | null;
  finalAmount: number | null;
  dueDate: string | null;
  status: string;
  assigneeIds: string[];
  notes: string | null;
  data: Record<string, unknown>;
  createdBy: string;
  version: number;
  createdAt: Date;
  updatedAt: Date;
  deletedAt: Date | null;
}

export interface PaymentRow {
  id: string;
  weddingId: string;
  entryId: string;
  amount: number;
  paidOn: string;
  mode: string;
  fromSide: Side;
  paidBy: string;
  note: string | null;
  approvalStatus: string;
  approvedBy: string | null;
  createdAt: Date;
  deletedAt: Date | null;
}

export interface GrantRow {
  id: string;
  memberId: string;
  sectionId: string;
  level: GrantLevel;
  scope: Scope;
  functionIds: string[] | null;
  columns: Record<string, ColumnLevel>;
  grantedBy: string;
  createdAt: Date;
}

/** A receipt or other file on an entry (optionally tied to one payment). Bytes live in the FileStore. */
export interface AttachmentRow {
  id: string;
  weddingId: string;
  entryId: string;
  paymentId: string | null;
  fileName: string;
  mimeType: string;
  size: number;
  /** Member who uploaded it */
  uploadedBy: string;
  createdAt: Date;
  deletedAt: Date | null;
}

/** An Expo push token for one logged-in device. Dropped when that session ends. */
export interface PushTokenRow {
  id: string;
  userId: string;
  sessionId: string;
  token: string;
  platform: string;
  createdAt: Date;
}

/** Reminders already sent, so restarts don't send them twice. id = kind:entry:date:member */
export interface SentReminderRow {
  id: string;
  at: Date;
}

/** Saved answers to requests sent with an Idempotency-Key, so offline retries apply once. id = userId:key */
export interface IdempotencyRow {
  id: string;
  status: number;
  body: unknown;
  createdAt: Date;
}

/** Append-only audit trail. `meta` holds what's needed to filter visibility. */
export interface ActivityRow {
  id: string;
  weddingId: string;
  actorMemberId: string;
  entity: string;
  entityId: string;
  sectionId: string | null;
  action: string;
  summary: string;
  meta: Record<string, unknown>;
  diff: Record<string, unknown> | null;
  at: Date;
}

export interface Tables {
  users: UserRow;
  otp_codes: OtpRow;
  sessions: SessionRow;
  weddings: WeddingRow;
  members: MemberRow;
  functions: FunctionRow;
  sections: SectionRow;
  columns: ColumnRow;
  entries: EntryRow;
  payments: PaymentRow;
  grants: GrantRow;
  activity: ActivityRow;
  attachments: AttachmentRow;
  push_tokens: PushTokenRow;
  sent_reminders: SentReminderRow;
  idempotency_keys: IdempotencyRow;
}
export type TableName = keyof Tables;

type Spec<R> = { [K in keyof R]-?: CellType };

/** Column order here is the order of new tabs; existing tabs are matched by header name. */
export const TABLES: { [T in TableName]: Spec<Tables[T]> } = {
  users: { id: 'str', phone: 'str', name: 'str', createdAt: 'ts' },
  otp_codes: { id: 'str', codeHash: 'str', expiresAt: 'ts', attempts: 'num' },
  sessions: {
    id: 'str',
    userId: 'str',
    refreshHash: 'str',
    prevRefreshHash: 'str',
    rotatedAt: 'ts',
    device: 'str',
    createdAt: 'ts',
    lastUsedAt: 'ts',
    expiresAt: 'ts',
    revokedAt: 'ts',
  },
  weddings: {
    id: 'str',
    brideName: 'str',
    groomName: 'str',
    date: 'str',
    city: 'str',
    template: 'str',
    totalBudget: 'num',
    approvalThreshold: 'num',
    ownerUserId: 'str',
    createdAt: 'ts',
  },
  members: {
    id: 'str',
    weddingId: 'str',
    userId: 'str',
    name: 'str',
    phone: 'str',
    role: 'str',
    side: 'str',
    canCreateSections: 'bool',
    adminAllSections: 'bool',
    adminSectionIds: 'json',
    status: 'str',
    invitedBy: 'str',
    createdAt: 'ts',
    inviteTokenHash: 'str',
    inviteExpiresAt: 'ts',
  },
  functions: {
    id: 'str',
    weddingId: 'str',
    name: 'str',
    startsAt: 'ts',
    venue: 'str',
    hostSide: 'str',
    budget: 'num',
    notes: 'str',
    position: 'num',
    archived: 'bool',
  },
  sections: {
    id: 'str',
    weddingId: 'str',
    key: 'str',
    name: 'str',
    type: 'str',
    icon: 'str',
    color: 'str',
    isDefault: 'bool',
    isPrivate: 'bool',
    budget: 'num',
    position: 'num',
    archived: 'bool',
    deletedAt: 'ts',
    createdBy: 'str',
  },
  columns: {
    id: 'str',
    sectionId: 'str',
    key: 'str',
    label: 'str',
    type: 'str',
    isSystem: 'bool',
    required: 'bool',
    options: 'json',
    position: 'num',
  },
  entries: {
    id: 'str',
    weddingId: 'str',
    sectionId: 'str',
    functionId: 'str',
    side: 'str',
    splitBridePct: 'num',
    title: 'str',
    estimated: 'num',
    finalAmount: 'num',
    dueDate: 'str',
    status: 'str',
    assigneeIds: 'json',
    notes: 'str',
    data: 'json',
    createdBy: 'str',
    version: 'num',
    createdAt: 'ts',
    updatedAt: 'ts',
    deletedAt: 'ts',
  },
  payments: {
    id: 'str',
    weddingId: 'str',
    entryId: 'str',
    amount: 'num',
    paidOn: 'str',
    mode: 'str',
    fromSide: 'str',
    paidBy: 'str',
    note: 'str',
    approvalStatus: 'str',
    approvedBy: 'str',
    createdAt: 'ts',
    deletedAt: 'ts',
  },
  grants: {
    id: 'str',
    memberId: 'str',
    sectionId: 'str',
    level: 'str',
    scope: 'str',
    functionIds: 'json',
    columns: 'json',
    grantedBy: 'str',
    createdAt: 'ts',
  },
  activity: {
    id: 'str',
    weddingId: 'str',
    actorMemberId: 'str',
    entity: 'str',
    entityId: 'str',
    sectionId: 'str',
    action: 'str',
    summary: 'str',
    meta: 'json',
    diff: 'json',
    at: 'ts',
  },
  attachments: {
    id: 'str',
    weddingId: 'str',
    entryId: 'str',
    paymentId: 'str',
    fileName: 'str',
    mimeType: 'str',
    size: 'num',
    uploadedBy: 'str',
    createdAt: 'ts',
    deletedAt: 'ts',
  },
  push_tokens: { id: 'str', userId: 'str', sessionId: 'str', token: 'str', platform: 'str', createdAt: 'ts' },
  sent_reminders: { id: 'str', at: 'ts' },
  idempotency_keys: { id: 'str', status: 'num', body: 'json', createdAt: 'ts' },
};

/** Values filled in on insert when not given (`id` is always generated if missing). */
export const DEFAULTS: { [T in TableName]: () => Partial<Tables[T]> } = {
  users: () => ({ createdAt: new Date() }),
  otp_codes: () => ({ attempts: 0 }),
  sessions: () => {
    const now = new Date();
    return { prevRefreshHash: null, rotatedAt: now, device: '', createdAt: now, lastUsedAt: now, revokedAt: null };
  },
  weddings: () => ({ date: null, city: null, totalBudget: null, approvalThreshold: null, createdAt: new Date() }),
  members: () => ({
    userId: null,
    canCreateSections: false,
    adminAllSections: false,
    adminSectionIds: [],
    status: 'invited',
    invitedBy: null,
    createdAt: new Date(),
    inviteTokenHash: null,
    inviteExpiresAt: null,
  }),
  functions: () => ({ startsAt: null, venue: null, hostSide: 'shared', budget: null, notes: null, position: 0, archived: false }),
  sections: () => ({ key: null, isDefault: false, isPrivate: false, budget: null, position: 0, archived: false, deletedAt: null, createdBy: null }),
  columns: () => ({ isSystem: false, required: false, options: null, position: 0 }),
  entries: () => {
    const now = new Date();
    return {
      functionId: null,
      side: 'shared',
      splitBridePct: 50,
      estimated: null,
      finalAmount: null,
      dueDate: null,
      assigneeIds: [],
      notes: null,
      data: {},
      version: 1,
      createdAt: now,
      updatedAt: now,
      deletedAt: null,
    };
  },
  payments: () => ({ note: null, approvalStatus: 'auto', approvedBy: null, createdAt: new Date(), deletedAt: null }),
  grants: () => ({ scope: 'all', functionIds: null, columns: {}, createdAt: new Date() }),
  activity: () => ({ sectionId: null, meta: {}, diff: null, at: new Date() }),
  attachments: () => ({ paymentId: null, createdAt: new Date(), deletedAt: null }),
  push_tokens: () => ({ platform: 'android', createdAt: new Date() }),
  sent_reminders: () => ({ at: new Date() }),
  idempotency_keys: () => ({ createdAt: new Date() }),
};
