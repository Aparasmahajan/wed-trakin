import {
  DEFAULT_SECTIONS,
  FUNCTION_TEMPLATES,
  RITUAL_CHECKLISTS,
  systemColumnsFor,
  type ColumnDef,
  type WeddingTemplate,
} from '@shaadi/core';
import type { Tx } from './store';

export function columnRows(sectionId: string, type: string, custom: ColumnDef[]) {
  const all = [...systemColumnsFor(type as never), ...custom];
  return all.map((c, i) => ({
    sectionId,
    key: c.key,
    label: c.label,
    type: c.type,
    isSystem: !!c.isSystem,
    required: !!c.required,
    options: c.options ?? null,
    position: i,
  }));
}

/** Seeds functions, default sections + columns and ritual checklist tasks for a new wedding. */
export function seedWedding(tx: Tx, weddingId: string, template: WeddingTemplate, ownerMemberId: string) {
  const fns = FUNCTION_TEMPLATES[template].map((name, i) => tx.insert('functions', { weddingId, name, position: i }));

  const secs = DEFAULT_SECTIONS.map((s, i) =>
    tx.insert('sections', {
      weddingId,
      key: s.key,
      name: s.name,
      type: s.type,
      icon: s.icon,
      color: s.color,
      isDefault: true,
      isPrivate: !!s.isPrivate,
      position: i,
      createdBy: ownerMemberId,
    }),
  );

  for (const s of secs) {
    const tpl = DEFAULT_SECTIONS.find((d) => d.key === s.key)!;
    for (const col of columnRows(s.id, s.type, tpl.columns)) tx.insert('columns', col);
  }

  const tasks = secs.find((s) => s.key === 'tasks');
  if (tasks) {
    const rows = fns.flatMap((f) =>
      (RITUAL_CHECKLISTS[f.name] ?? []).map((title) => ({
        weddingId,
        sectionId: tasks.id,
        functionId: f.id,
        side: 'shared' as const,
        title,
        status: 'todo',
        createdBy: ownerMemberId,
      })),
    );
    for (const r of rows) tx.insert('entries', r);
  }
}
