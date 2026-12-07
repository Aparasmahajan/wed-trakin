export const SIDES = ['bride', 'groom', 'shared'] as const;
export type Side = (typeof SIDES)[number];

export const ROLES = ['owner', 'co_owner', 'side_admin', 'member'] as const;
export type Role = (typeof ROLES)[number];

/** Section-level access. Ordered from lowest to highest. */
export const GRANT_LEVELS = ['none', 'read', 'write', 'manage'] as const;
export type GrantLevel = (typeof GRANT_LEVELS)[number];

/** Which entries inside a section a grant covers. */
export const SCOPES = ['own', 'side', 'all'] as const;
export type Scope = (typeof SCOPES)[number];

/** Column-level access. Ordered from lowest to highest. */
export const COLUMN_LEVELS = ['hidden', 'read', 'write'] as const;
export type ColumnLevel = (typeof COLUMN_LEVELS)[number];

export const SECTION_TYPES = ['expense', 'task', 'guest', 'vendor', 'checklist', 'custom'] as const;
export type SectionType = (typeof SECTION_TYPES)[number];

export const COLUMN_TYPES = [
  'text',
  'long_text',
  'number',
  'currency',
  'date',
  'datetime',
  'select',
  'multi_select',
  'person',
  'phone',
  'file',
  'checkbox',
  'link',
  'function',
  'side',
] as const;
export type ColumnType = (typeof COLUMN_TYPES)[number];

export const ENTRY_STATUSES = ['planned', 'booked', 'partly_paid', 'paid', 'cancelled'] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const TASK_STATUSES = ['todo', 'doing', 'done'] as const;
export type TaskStatus = (typeof TASK_STATUSES)[number];

export const PAYMENT_MODES = ['cash', 'upi', 'card', 'bank', 'cheque'] as const;
export type PaymentMode = (typeof PAYMENT_MODES)[number];

export const APPROVAL_STATUSES = ['auto', 'pending', 'approved', 'rejected'] as const;
export type ApprovalStatus = (typeof APPROVAL_STATUSES)[number];

/**
 * System columns are real DB columns on `entries` (or computed from payments),
 * so totals keep working. They can be hidden but never deleted.
 */
export const SYSTEM_COLUMN_KEYS = [
  'title',
  'function_id',
  'side',
  'estimated',
  'final_amount',
  'paid',
  'balance',
  'due_date',
  'status',
  'assignee_ids',
  'notes',
] as const;
export type SystemColumnKey = (typeof SYSTEM_COLUMN_KEYS)[number];

/** Columns whose values are money. "No money" presets hide all of these + payments. */
export const MONEY_COLUMN_KEYS: readonly string[] = ['estimated', 'final_amount', 'paid', 'balance'];

export interface ColumnDef {
  key: string;
  label: string;
  type: ColumnType;
  isSystem?: boolean;
  required?: boolean;
  options?: string[];
}

export interface SectionTemplate {
  key: string;
  name: string;
  type: SectionType;
  icon: string;
  color: string;
  /** private sections start owner-only */
  isPrivate?: boolean;
  /** default side for new entries / visibility hint */
  defaultSide?: Side;
  columns: ColumnDef[];
}
