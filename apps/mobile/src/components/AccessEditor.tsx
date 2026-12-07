/**
 * Per-section access editor: None · Read · Write · Manage, scope, functions, columns.
 * Options the granter can't give are disabled (API re-checks every fence).
 */
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Animated, { FadeIn } from 'react-native-reanimated';
import {
  COLUMN_LEVELS,
  GRANT_LEVELS,
  MONEY_COLUMN_KEYS,
  SCOPES,
  type ColumnLevel,
  type FunctionDTO,
  type GrantInput,
  type GrantLevel,
  type Scope,
  type Side,
  type SectionDTO,
} from '@shaadi/core';
import { describeAccess, levelRank, presetColumns, scopeRank, type ColumnPreset } from '@shaadi/permissions';
import { get } from '../lib/api';
import { useQuery } from '@tanstack/react-query';
import type { SectionDetailDTO } from '@shaadi/core';
import { space, useColors } from '../lib/theme';
import { Card, Chips, Icon, Row, SectionBadge, Segmented, T } from './ui';

export type DraftGrant = GrantInput;

const LEVEL_LABEL: Record<GrantLevel, string> = { none: 'None', read: 'View', write: 'Edit', manage: 'Manage' };
const SCOPE_LABEL: Record<Scope, string> = { all: 'All entries', side: 'Their side', own: 'Only theirs' };
const COL_LABEL: Record<ColumnLevel, string> = { hidden: 'Hidden', read: 'View', write: 'Edit' };
const PRESET_LABEL: Record<ColumnPreset, string> = { full: 'Everything', no_money: 'No money', money_read_only: 'Money view-only', log_payments_only: 'Log payments only' };

function detectPreset(cols: Record<string, ColumnLevel>): ColumnPreset | null {
  const keys = Object.keys(cols);
  if (!keys.length) return 'full';
  if (keys.length === MONEY_COLUMN_KEYS.length && MONEY_COLUMN_KEYS.every((k) => cols[k] === 'hidden')) return 'no_money';
  if (keys.length === MONEY_COLUMN_KEYS.length && MONEY_COLUMN_KEYS.every((k) => cols[k] === 'read')) return 'money_read_only';
  return null;
}

export function SectionAccessRow({
  wid,
  section,
  functions,
  grant,
  onChange,
  targetSide,
}: {
  wid: string;
  section: SectionDTO;
  functions: FunctionDTO[];
  grant: DraftGrant;
  onChange: (g: DraftGrant) => void;
  /** bride/groom-side people are always limited to their side + shared entries */
  targetSide?: Side;
}) {
  const c = useColors();
  const [open, setOpen] = useState(false);
  const own = section.access; // the granter's own access
  const sideLocked = !!targetSide && targetSide !== 'shared';
  const mine = sideLocked && own.scope === 'all' ? { ...own, scope: 'side' as Scope } : own;
  const detail = useQuery({ queryKey: ['w', wid, 'section', section.id], queryFn: () => get<SectionDetailDTO>(`/weddings/${wid}/sections/${section.id}`), enabled: open && grant.level !== 'none' });
  const preset = detectPreset(grant.columns);
  const fnNames = (grant.functionIds ?? []).map((id) => functions.find((f) => f.id === id)?.name).filter(Boolean) as string[];
  const summary = describeAccess({ level: grant.level, scope: grant.scope, functionIds: grant.functionIds ?? null, columns: grant.columns }, section.name, fnNames);

  return (
    <Card style={{ gap: 12 }}>
      <Pressable onPress={() => setOpen((o) => !o)} accessibilityRole="button" accessibilityState={{ expanded: open }}>
        <Row>
          <SectionBadge icon={section.icon} color={section.color} size={34} />
          <View style={{ flex: 1 }}>
            <T v="label">{section.name}</T>
            <T v="small" soft numberOfLines={2}>
              {grant.level === 'none' ? 'No access' : summary}
            </T>
          </View>
          <Icon name={open ? 'chevron-up' : 'chevron-down'} color={c.inkSoft} />
        </Row>
      </Pressable>
      {open ? (
        <Animated.View entering={FadeIn.duration(160)} style={{ gap: 12 }}>
          <Segmented
            options={GRANT_LEVELS}
            value={grant.level}
            labels={LEVEL_LABEL}
            disabled={(l) => levelRank(l) > levelRank(mine.level)}
            onChange={(level) => onChange({ ...grant, level, scope: level === 'none' ? grant.scope : scopeRank(grant.scope) > scopeRank(mine.scope) ? mine.scope : grant.scope })}
          />
          {grant.level !== 'none' ? (
            <>
              <View style={{ gap: 6 }}>
                <T v="small" soft>
                  Which entries
                </T>
                <Segmented options={[...SCOPES].reverse() as Scope[]} value={grant.scope} labels={SCOPE_LABEL} disabled={(s) => scopeRank(s) > scopeRank(mine.scope)} onChange={(scope) => onChange({ ...grant, scope })} />
              </View>
              {functions.length ? (
                <View style={{ gap: 6 }}>
                  <T v="small" soft>
                    Only for these functions (leave empty for all)
                  </T>
                  <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 6 }}>
                    {functions.map((f) => {
                      const on = grant.functionIds?.includes(f.id) ?? false;
                      return (
                        <Chips
                          key={f.id}
                          options={[f.id]}
                          value={on ? f.id : null}
                          labels={{ [f.id]: f.name }}
                          onChange={() => {
                            const cur = grant.functionIds ?? [];
                            const next = on ? cur.filter((x) => x !== f.id) : [...cur, f.id];
                            onChange({ ...grant, functionIds: next.length ? next : null });
                          }}
                        />
                      );
                    })}
                  </View>
                </View>
              ) : null}
              {section.type === 'expense' ? (
                <View style={{ gap: 6 }}>
                  <T v="small" soft>
                    Columns
                  </T>
                  <Chips
                    options={['full', 'no_money', 'money_read_only', 'log_payments_only'] as ColumnPreset[]}
                    value={preset}
                    labels={PRESET_LABEL}
                    onChange={(p) => onChange({ ...grant, columns: presetColumns(p, detail.data?.columns.map((x) => x.key) ?? ['title', 'function_id', 'side', 'estimated', 'final_amount', 'paid', 'balance', 'due_date', 'status', 'assignee_ids', 'notes']) })}
                  />
                </View>
              ) : null}
              {detail.data ? (
                <View style={{ gap: 8, marginTop: 4 }}>
                  {detail.data.columns
                    .filter((col) => col.key !== 'balance')
                    .map((col) => {
                      const cur: ColumnLevel = grant.columns[col.key] ?? (grant.level === 'read' ? 'read' : 'write');
                      return (
                        <Row key={col.key}>
                          <T v="small" style={{ flex: 1 }}>
                            {col.label}
                          </T>
                          <View style={{ width: 200 }}>
                            <Segmented
                              options={COLUMN_LEVELS}
                              value={cur}
                              labels={COL_LABEL}
                              disabled={(l) => (grant.level === 'read' && l === 'write') || (col.access === 'read' && l === 'write')}
                              onChange={(l) => {
                                const inherited = grant.level === 'read' ? 'read' : 'write';
                                const columns = { ...grant.columns };
                                if (l === inherited) delete columns[col.key];
                                else columns[col.key] = l;
                                onChange({ ...grant, columns });
                              }}
                            />
                          </View>
                        </Row>
                      );
                    })}
                </View>
              ) : null}
            </>
          ) : null}
        </Animated.View>
      ) : null}
    </Card>
  );
}

export const emptyGrant = (sectionId: string): DraftGrant => ({ sectionId, level: 'none', scope: 'side', functionIds: null, columns: {} });

export function AccessList({
  wid,
  sections,
  functions,
  grants,
  setGrants,
  targetSide,
}: {
  wid: string;
  sections: SectionDTO[];
  functions: FunctionDTO[];
  grants: Record<string, DraftGrant>;
  setGrants: (fn: (g: Record<string, DraftGrant>) => Record<string, DraftGrant>) => void;
  targetSide?: Side;
}) {
  // Only sections the granter manages can be shared
  const shareable = sections.filter((s) => s.access.level === 'manage');
  return (
    <View style={{ gap: space.sm }}>
      {shareable.map((s) => (
        <SectionAccessRow key={s.id} wid={wid} section={s} functions={functions} grant={grants[s.id] ?? emptyGrant(s.id)} targetSide={targetSide} onChange={(g) => setGrants((all) => ({ ...all, [s.id]: g }))} />
      ))}
    </View>
  );
}
