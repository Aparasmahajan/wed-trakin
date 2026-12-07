import { z } from 'zod';
import {
  COLUMN_LEVELS,
  COLUMN_TYPES,
  ENTRY_STATUSES,
  GRANT_LEVELS,
  PAYMENT_MODES,
  ROLES,
  SCOPES,
  SECTION_TYPES,
  SIDES,
  TASK_STATUSES,
} from './types';
import { FUNCTION_TEMPLATES } from './templates';

const uuid = z.uuid();
const paise = z.number().int().min(0).max(1e13);
const isoDate = z.iso.date();

export const phoneSchema = z
  .string()
  .transform((s) => s.replace(/[\s-]/g, ''))
  .pipe(z.string().regex(/^\+?[0-9]{10,13}$/, 'Enter a valid phone number'));

export const requestOtpSchema = z.object({ phone: phoneSchema });
export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().regex(/^[0-9]{6}$/),
  name: z.string().trim().min(1).max(80).optional(),
  /** Shown in the list of logged-in devices, e.g. "Android phone" */
  device: z.string().trim().max(80).optional(),
});

export const refreshSchema = z.object({ refreshToken: z.string().min(20).max(200) });

export const pushTokenSchema = z.object({
  token: z.string().regex(/^Expo(nent)?PushToken\[[^\]]{10,200}\]$/, 'Not an Expo push token'),
  platform: z.enum(['android', 'ios', 'web']),
});

export const createWeddingSchema = z.object({
  brideName: z.string().trim().min(1).max(60),
  groomName: z.string().trim().min(1).max(60),
  date: isoDate.optional(),
  city: z.string().trim().max(80).optional(),
  template: z.enum(Object.keys(FUNCTION_TEMPLATES) as [keyof typeof FUNCTION_TEMPLATES]),
  totalBudget: paise.optional(),
  mySide: z.enum(SIDES),
});

export const updateWeddingSchema = createWeddingSchema
  .omit({ template: true, mySide: true })
  .partial()
  .extend({ approvalThreshold: paise.nullable().optional() });

export const functionSchema = z.object({
  name: z.string().trim().min(1).max(60),
  startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  venue: z.string().trim().max(120).nullable().optional(),
  hostSide: z.enum(SIDES).default('shared'),
  budget: paise.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
});

export const functionPatchSchema = z.object({
  name: z.string().trim().min(1).max(60).optional(),
  startsAt: z.iso.datetime({ offset: true }).nullable().optional(),
  venue: z.string().trim().max(120).nullable().optional(),
  hostSide: z.enum(SIDES).optional(),
  budget: paise.nullable().optional(),
  notes: z.string().max(2000).nullable().optional(),
  position: z.number().int().optional(),
});

export const columnInputSchema = z.object({
  key: z
    .string()
    .regex(/^[a-z][a-z0-9_]{0,39}$/)
    .optional(),
  label: z.string().trim().min(1).max(40),
  type: z.enum(COLUMN_TYPES),
  required: z.boolean().optional(),
  options: z.array(z.string().trim().min(1).max(40)).max(30).optional(),
});

export const sectionInputSchema = z.object({
  name: z.string().trim().min(1).max(40),
  type: z.enum(SECTION_TYPES).default('expense'),
  icon: z.string().max(40).default('folder'),
  color: z.string().max(20).default('chandan'),
  isPrivate: z.boolean().default(false),
  budget: paise.nullable().optional(),
  columns: z.array(columnInputSchema).max(40).default([]),
});

export const sectionPatchSchema = z.object({
  name: z.string().trim().min(1).max(40).optional(),
  icon: z.string().max(40).optional(),
  color: z.string().max(20).optional(),
  position: z.number().int().optional(),
  budget: paise.nullable().optional(),
  archived: z.boolean().optional(),
});

export const entryInputSchema = z.object({
  title: z.string().trim().min(1).max(120),
  functionId: uuid.nullable().optional(),
  side: z.enum(SIDES).optional(),
  splitBridePct: z.number().int().min(0).max(100).optional(),
  estimated: paise.nullable().optional(),
  finalAmount: paise.nullable().optional(),
  dueDate: isoDate.nullable().optional(),
  status: z.enum([...ENTRY_STATUSES, ...TASK_STATUSES]).optional(),
  assigneeIds: z.array(uuid).max(20).optional(),
  notes: z.string().max(4000).nullable().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
});
export const entryPatchSchema = entryInputSchema.partial().extend({ version: z.number().int() });

export const paymentInputSchema = z.object({
  amount: paise.refine((v) => v > 0, 'Amount must be more than zero'),
  paidOn: isoDate,
  mode: z.enum(PAYMENT_MODES),
  fromSide: z.enum(SIDES).optional(),
  note: z.string().max(500).optional(),
});

export const grantInputSchema = z.object({
  sectionId: uuid,
  level: z.enum(GRANT_LEVELS),
  scope: z.enum(SCOPES).default('all'),
  functionIds: z.array(uuid).nullable().optional(),
  columns: z.record(z.string(), z.enum(COLUMN_LEVELS)).default({}),
});
export const putGrantsSchema = z.object({ grants: z.array(grantInputSchema).max(100) });

export const inviteSchema = z.object({
  name: z.string().trim().min(1).max(80),
  phone: phoneSchema,
  role: z.enum(ROLES).exclude(['owner']),
  side: z.enum(SIDES),
  /** side admins: which sections they govern. 'all' or a list */
  adminSections: z.union([z.literal('all'), z.array(uuid)]).optional(),
  canCreateSections: z.boolean().optional(),
  grants: z.array(grantInputSchema).max(100).default([]),
});

export type CreateWeddingInput = z.infer<typeof createWeddingSchema>;
export type FunctionInput = z.infer<typeof functionSchema>;
export type SectionInput = z.infer<typeof sectionInputSchema>;
export type EntryInput = z.infer<typeof entryInputSchema>;

/** Creating an entry may name its id (made on the phone), so offline follow-ups like a payment can refer to it. */
export const entryCreateSchema = entryInputSchema.extend({ id: uuid.optional() });
export type EntryCreateInput = z.infer<typeof entryCreateSchema>;
export type PaymentInput = z.infer<typeof paymentInputSchema>;
export type GrantInput = z.infer<typeof grantInputSchema>;
export type InviteInput = z.infer<typeof inviteSchema>;
