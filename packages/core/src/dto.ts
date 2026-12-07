/** Shapes the API returns. Shared by the API and the apps. */
import type {
  ApprovalStatus,
  ColumnLevel,
  ColumnType,
  GrantLevel,
  PaymentMode,
  Role,
  Scope,
  SectionType,
  Side,
} from './types';
import type { WeddingTemplate } from './templates';

export interface UserDTO {
  id: string;
  phone: string;
  name: string;
}

export interface WeddingSummaryDTO {
  id: string;
  title: string;
  brideName: string;
  groomName: string;
  date: string | null;
  city: string | null;
  myRole: Role;
  mySide: Side;
}

export interface WeddingDTO extends WeddingSummaryDTO {
  template: WeddingTemplate;
  /** null when the viewer may not see the wedding-level budget */
  totalBudget: number | null;
  approvalThreshold: number | null;
  me: MemberDTO;
}

export interface MemberDTO {
  id: string;
  userId: string;
  name: string;
  phone: string | null;
  role: Role;
  side: Side;
  status: 'invited' | 'active' | 'removed';
  canCreateSections: boolean;
  adminSections: 'all' | string[];
  /** Invited people only, shown to those who manage them */
  inviteExpiresAt?: string | null;
}

/** Returned by login and refresh. The access token is short-lived; the refresh token rotates on every use. */
export interface AuthTokensDTO {
  token: string;
  refreshToken: string;
  /** Seconds until `token` expires */
  expiresIn: number;
}

export interface SessionDTO {
  id: string;
  device: string;
  createdAt: string;
  lastUsedAt: string;
  current: boolean;
}

/** What an invite link shows before (and after) logging in. */
export interface InvitePreviewDTO {
  weddingTitle: string;
  invitedByName: string | null;
  name: string;
  role: Role;
  side: Side;
  /** Last 4 digits of the invited number, so people know which number to log in with */
  phoneLast4: string;
  expired: boolean;
}

/** A pending invitation for the logged-in user's phone. */
export interface PendingInviteDTO {
  id: string;
  weddingId: string;
  weddingTitle: string;
  invitedByName: string | null;
  role: Role;
  side: Side;
  expiresAt: string | null;
}

export interface FunctionDTO {
  id: string;
  name: string;
  startsAt: string | null;
  venue: string | null;
  hostSide: Side;
  budget: number | null;
  notes: string | null;
  position: number;
}

export interface ColumnDTO {
  id: string;
  key: string;
  label: string;
  type: ColumnType;
  isSystem: boolean;
  required: boolean;
  options: string[] | null;
  position: number;
  /** the viewer's access to this column */
  access: ColumnLevel;
}

export interface SectionDTO {
  id: string;
  key: string | null;
  name: string;
  type: SectionType;
  icon: string;
  color: string;
  isDefault: boolean;
  isPrivate: boolean;
  position: number;
  archived: boolean;
  /** null when money columns hidden for viewer */
  budget: number | null;
  access: { level: GrantLevel; scope: Scope; canAddPayments: boolean };
  /** totals over entries + money columns the viewer can see; null if hidden */
  totals: { estimated: number | null; committed: number | null; paid: number | null; count: number };
}

export interface SectionDetailDTO extends SectionDTO {
  columns: ColumnDTO[];
}

export interface PaymentDTO {
  id: string;
  amount: number;
  paidOn: string;
  mode: PaymentMode;
  fromSide: Side;
  paidByName: string | null;
  approvalStatus: ApprovalStatus;
  note: string | null;
}

/** Hidden columns are absent (undefined), never null. */
export interface EntryDTO {
  id: string;
  sectionId: string;
  version: number;
  createdBy: string;
  createdByName: string | null;
  createdAt: string;
  title?: string;
  functionId?: string | null;
  side?: Side;
  splitBridePct?: number;
  estimated?: number | null;
  finalAmount?: number | null;
  paid?: number;
  balance?: number | null;
  dueDate?: string | null;
  status?: string;
  assigneeIds?: string[];
  notes?: string | null;
  data: Record<string, unknown>;
  payments?: PaymentDTO[];
  /** Receipts and other files; only when the viewer can see payments */
  attachments?: AttachmentDTO[];
  /** Can this viewer upload receipts here? */
  canAttach?: boolean;
  canEdit: boolean;
}

export interface AttachmentDTO {
  id: string;
  fileName: string;
  mimeType: string;
  size: number;
  paymentId: string | null;
  uploadedByName: string | null;
  createdAt: string;
  /** Signed link, valid ~15 minutes: absolute path under the API, e.g. /v1/files/… */
  url: string;
  canDelete: boolean;
}

export interface GrantDTO {
  sectionId: string;
  level: GrantLevel;
  scope: Scope;
  functionIds: string[] | null;
  columns: Record<string, ColumnLevel>;
}

export interface DashboardDTO {
  totalBudget: number | null;
  committed: number;
  paid: number;
  bySide: Record<Side, { committed: number; paid: number }>;
  byFunction: Array<{ functionId: string | null; name: string; committed: number; paid: number }>;
  upcomingDues: Array<{ entryId: string; sectionId: string; title: string; dueDate: string; balance: number }>;
  myOpenTasks: number;
}

export interface ActivityDTO {
  id: string;
  actorName: string;
  action: string;
  entity: string;
  summary: string;
  at: string;
}

/** One event in an entry's history. `changes` only lists fields the viewer may see. */
export interface EntryHistoryDTO {
  id: string;
  at: string;
  actorName: string;
  action: string;
  entity: string;
  summary: string;
  changes?: Array<{ field: string; label: string; from: string; to: string }>;
}

/** Archived sections and the 30-day trash, as one viewer may see and restore them. */
export interface TrashDTO {
  days: number;
  archivedSections: Array<{ id: string; name: string; icon: string; color: string; canRestore: boolean }>;
  deletedSections: Array<{ id: string; name: string; icon: string; color: string; deletedAt: string; purgeAt: string; deletedByName: string | null }>;
  deletedEntries: Array<{ id: string; sectionId: string; sectionName: string; title: string; deletedAt: string; purgeAt: string; deletedByName: string | null }>;
}

/** A page of a long list; pass `nextCursor` back as `?cursor=` for the next one. */
export interface Page<T> {
  items: T[];
  nextCursor: string | null;
}
