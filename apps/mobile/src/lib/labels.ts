import { COLUMN_TYPES, type ColumnType } from '@shaadi/core';

export const ROLE_LABEL = { owner: 'Owner', co_owner: 'Co-owner', side_admin: 'Side lead', member: 'Helper' } as const;

export const COLUMN_TYPE_LABELS: Partial<Record<ColumnType, string>> = {
  text: 'Text',
  long_text: 'Long text',
  number: 'Number',
  currency: '₹ Amount',
  date: 'Date',
  select: 'Choice',
  phone: 'Phone',
  checkbox: 'Yes / No',
  link: 'Link',
};
export const PICKABLE_TYPES = COLUMN_TYPES.filter((t) => t in COLUMN_TYPE_LABELS);
