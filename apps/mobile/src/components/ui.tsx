import { MaterialCommunityIcons } from '@expo/vector-icons';
import type { ComponentProps, ReactNode } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type StyleProp,
  type TextInputProps,
  type TextProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { formatINR, formatINRCompact, type Side } from '@shaadi/core';
import { font, radius, sectionHex, sectionTint, sideColor, sideLabel, space, tint, useColors } from '../lib/theme';
import { PressableScale, useCountUp } from './motion';

// ── Icons ───────────────────────────────────────────────────────────────────
type MCIName = ComponentProps<typeof MaterialCommunityIcons>['name'];
/** Section icon keys from @shaadi/core → line icons */
const ICONS: Record<string, MCIName> = {
  bank: 'bank-outline',
  'cooking-pot': 'pot-steam-outline',
  flower: 'flower-outline',
  camera: 'camera-outline',
  dress: 'hanger',
  't-shirt': 'tshirt-crew-outline',
  diamond: 'diamond-stone',
  'paint-brush': 'brush-variant',
  'music-notes': 'music-note-outline',
  fire: 'fire',
  envelope: 'email-outline',
  gift: 'gift-outline',
  bus: 'bus',
  bed: 'bed-outline',
  money: 'cash-multiple',
  receipt: 'receipt',
  'check-square': 'checkbox-marked-outline',
  'users-three': 'account-group-outline',
  'address-book': 'card-account-phone-outline',
  folder: 'folder-outline',
};
export const SECTION_ICON_KEYS = Object.keys(ICONS);

export function Icon({ name, size = 22, color, style }: { name: string; size?: number; color?: string; style?: StyleProp<TextStyle> }) {
  const c = useColors();
  const glyph = (ICONS[name] ?? name) as MCIName;
  return <MaterialCommunityIcons name={glyph} size={size} color={color ?? c.ink} style={style} />;
}

// ── Text ────────────────────────────────────────────────────────────────────
type Variant = 'display' | 'title' | 'heading' | 'body' | 'label' | 'small' | 'money' | 'moneyLg';
const variants: Record<Variant, TextStyle> = {
  display: { fontFamily: font.display, fontSize: 32, lineHeight: 38 },
  title: { fontFamily: font.display, fontSize: 24, lineHeight: 30 },
  heading: { fontFamily: font.display, fontSize: 19, lineHeight: 24 },
  body: { fontFamily: font.body, fontSize: 16, lineHeight: 23 },
  label: { fontFamily: font.bodyBold, fontSize: 15, lineHeight: 20 },
  small: { fontFamily: font.body, fontSize: 13.5, lineHeight: 18 },
  money: { fontFamily: font.bodyBold, fontSize: 16, fontVariant: ['tabular-nums'] },
  moneyLg: { fontFamily: font.display, fontSize: 30, lineHeight: 36, fontVariant: ['tabular-nums'] },
};

export function T({ v = 'body', color, soft, style, ...rest }: TextProps & { v?: Variant; color?: string; soft?: boolean }) {
  const c = useColors();
  return <Text {...rest} style={[variants[v], { color: color ?? (soft ? c.inkSoft : c.ink) }, style]} />;
}

/** Amount that rolls to its new value. Hidden amounts render as "—". */
export function Money({ paise, compact, v = 'money', color, style }: { paise: number | null | undefined; compact?: boolean; v?: Variant; color?: string; style?: StyleProp<TextStyle> }) {
  const shown = useCountUp(paise ?? 0);
  if (paise == null) return <T v={v} soft style={style}>—</T>;
  return (
    <T v={v} color={color} style={style}>
      {compact ? formatINRCompact(shown) : formatINR(shown)}
    </T>
  );
}

// ── Layout ──────────────────────────────────────────────────────────────────
export function Screen({ children, scroll = true, padded = true, style, footer }: { children: ReactNode; scroll?: boolean; padded?: boolean; style?: StyleProp<ViewStyle>; footer?: ReactNode }) {
  const c = useColors();
  const inner = [padded && { padding: space.lg }, { gap: space.lg, maxWidth: 760, width: '100%' as const, alignSelf: 'center' as const }, style];
  return (
    <SafeAreaView edges={['bottom']} style={{ flex: 1, backgroundColor: c.paper }}>
      {scroll ? (
        <ScrollView contentContainerStyle={[inner, { paddingBottom: 120 }]} keyboardShouldPersistTaps="handled">
          {children}
        </ScrollView>
      ) : (
        <View style={[{ flex: 1 }, inner]}>{children}</View>
      )}
      {footer}
    </SafeAreaView>
  );
}

export function Card({ children, style, onPress, accent }: { children: ReactNode; style?: StyleProp<ViewStyle>; onPress?: () => void; accent?: string }) {
  const c = useColors();
  const base: ViewStyle = {
    backgroundColor: c.card,
    borderRadius: radius.card,
    padding: space.lg,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: c.line,
    ...(accent ? { borderLeftWidth: 4, borderLeftColor: accent } : null),
    shadowColor: '#2B2421',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 3 },
    elevation: 1,
  };
  if (onPress) {
    return (
      <PressableScale onPress={onPress} style={[base, style]} accessibilityRole="button">
        {children}
      </PressableScale>
    );
  }
  return <View style={[base, style]}>{children}</View>;
}

export const Row = ({ children, gap = space.md, style }: { children: ReactNode; gap?: number; style?: StyleProp<ViewStyle> }) => (
  <View style={[{ flexDirection: 'row', alignItems: 'center', gap }, style]}>{children}</View>
);

export const Spacer = () => <View style={{ flex: 1 }} />;

// ── Buttons ─────────────────────────────────────────────────────────────────
export function Button({
  title,
  onPress,
  kind = 'primary',
  icon,
  loading,
  disabled,
  style,
  small,
}: {
  title: string;
  onPress?: () => void;
  kind?: 'primary' | 'secondary' | 'ghost' | 'danger';
  icon?: string;
  loading?: boolean;
  disabled?: boolean;
  style?: StyleProp<ViewStyle>;
  small?: boolean;
}) {
  const c = useColors();
  const bg = { primary: c.marigold, secondary: c.card, ghost: 'transparent', danger: tint(c.sindoor, 0.1) }[kind];
  const fg = { primary: c.onMarigold, secondary: c.ink, ghost: c.marigoldDeep, danger: c.sindoor }[kind];
  return (
    <PressableScale
      onPress={disabled || loading ? undefined : onPress}
      accessibilityRole="button"
      accessibilityState={{ disabled: disabled || loading }}
      style={[
        {
          backgroundColor: bg,
          borderRadius: radius.pill,
          paddingVertical: small ? 8 : 13,
          paddingHorizontal: small ? 14 : 22,
          minHeight: small ? 36 : 48,
          flexDirection: 'row',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 8,
          opacity: disabled ? 0.45 : 1,
          borderWidth: kind === 'secondary' ? 1 : 0,
          borderColor: c.line,
        },
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={fg} /> : icon ? <Icon name={icon} size={small ? 17 : 20} color={fg} /> : null}
      <T v="label" color={fg} style={small ? { fontSize: 14 } : undefined}>
        {title}
      </T>
    </PressableScale>
  );
}

export function IconButton({ icon, onPress, label, color }: { icon: string; onPress: () => void; label: string; color?: string }) {
  const c = useColors();
  return (
    <Pressable onPress={onPress} accessibilityLabel={label} accessibilityRole="button" hitSlop={10} style={({ pressed }) => ({ padding: 6, borderRadius: 99, backgroundColor: pressed ? c.line : 'transparent' })}>
      <Icon name={icon} size={22} color={color ?? c.ink} />
    </Pressable>
  );
}

/** Floating "+" button, bottom right */
export function Fab({ onPress, label = 'Add' }: { onPress: () => void; label?: string }) {
  const c = useColors();
  return (
    <PressableScale
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={{
        position: 'absolute',
        right: 20,
        bottom: 24,
        backgroundColor: c.marigold,
        height: 58,
        paddingHorizontal: 22,
        borderRadius: 29,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        shadowColor: '#2B2421',
        shadowOpacity: 0.18,
        shadowRadius: 12,
        shadowOffset: { width: 0, height: 4 },
        elevation: 4,
      }}
    >
      <Icon name="plus" size={24} color={c.onMarigold} />
      <T v="label" color={c.onMarigold}>
        {label}
      </T>
    </PressableScale>
  );
}

// ── Pills & chips ───────────────────────────────────────────────────────────
export function Pill({ text, color, icon, small }: { text: string; color: string; icon?: string; small?: boolean }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, backgroundColor: tint(color, 0.14), borderRadius: radius.pill, paddingHorizontal: small ? 8 : 10, paddingVertical: small ? 2 : 4, alignSelf: 'flex-start' }}>
      {icon ? <Icon name={icon} size={13} color={color} /> : null}
      <T v="small" color={color} style={{ fontFamily: font.bodyBold, fontSize: small ? 12 : 13 }}>
        {text}
      </T>
    </View>
  );
}

export function SidePill({ side, small }: { side: Side; small?: boolean }) {
  const c = useColors();
  return <Pill text={sideLabel[side]} color={c[sideColor[side]]} small={small} />;
}

const STATUS: Record<string, { label: string; tone: 'ink' | 'haldi' | 'mehendi' | 'sindoor' | 'peacock' }> = {
  planned: { label: 'Planned', tone: 'ink' },
  booked: { label: 'Booked', tone: 'peacock' },
  partly_paid: { label: 'Partly paid', tone: 'haldi' },
  paid: { label: 'Paid', tone: 'mehendi' },
  cancelled: { label: 'Cancelled', tone: 'sindoor' },
  todo: { label: 'To do', tone: 'ink' },
  doing: { label: 'Doing', tone: 'peacock' },
  done: { label: 'Done', tone: 'mehendi' },
};
export const statusLabel = (s: string) => STATUS[s]?.label ?? s;

export function StatusPill({ status }: { status: string }) {
  const c = useColors();
  const s = STATUS[status];
  if (!s) return null;
  const color = s.tone === 'ink' ? c.inkSoft : s.tone === 'haldi' ? c.marigoldDeep : c[s.tone];
  return <Pill text={s.label} color={color} small />;
}

export function Chips<T extends string>({ options, value, onChange, labels }: { options: readonly T[]; value: T | null; onChange: (v: T) => void; labels?: Partial<Record<T, string>> }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
      {options.map((o) => {
        const on = o === value;
        return (
          <Pressable
            key={o}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on }}
            style={{ paddingHorizontal: 14, paddingVertical: 8, borderRadius: radius.pill, borderWidth: 1, borderColor: on ? c.marigold : c.line, backgroundColor: on ? tint(c.marigold, 0.16) : c.card }}
          >
            <T v="small" style={{ fontFamily: on ? font.bodyBold : font.bodyMedium }} color={on ? c.ink : c.inkSoft}>
              {labels?.[o] ?? o}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

/** Segmented control, e.g. None · Read · Write · Manage */
export function Segmented<T extends string>({ options, value, onChange, labels, disabled }: { options: readonly T[]; value: T; onChange: (v: T) => void; labels?: Partial<Record<T, string>>; disabled?: (o: T) => boolean }) {
  const c = useColors();
  return (
    <View style={{ flexDirection: 'row', backgroundColor: c.line, borderRadius: 10, padding: 3 }}>
      {options.map((o) => {
        const on = o === value;
        const off = disabled?.(o);
        return (
          <Pressable
            key={o}
            disabled={off}
            onPress={() => onChange(o)}
            accessibilityRole="radio"
            accessibilityState={{ selected: on, disabled: off }}
            style={{ flex: 1, paddingVertical: 7, borderRadius: 8, alignItems: 'center', backgroundColor: on ? c.card : 'transparent', opacity: off ? 0.35 : 1 }}
          >
            <T v="small" style={{ fontFamily: on ? font.bodyBold : font.bodyMedium }} color={on ? c.ink : c.inkSoft}>
              {labels?.[o] ?? o}
            </T>
          </Pressable>
        );
      })}
    </View>
  );
}

// ── Inputs ──────────────────────────────────────────────────────────────────
export function Field({ label, hint, error, style, ...rest }: TextInputProps & { label: string; hint?: string; error?: string | null }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <TextInput
        placeholderTextColor={c.inkSoft}
        {...rest}
        style={[
          { backgroundColor: c.card, borderWidth: 1, borderColor: error ? c.sindoor : c.line, borderRadius: radius.input, paddingHorizontal: 14, paddingVertical: 12, fontFamily: font.body, fontSize: 16, color: c.ink, minHeight: 48 },
          rest.multiline && { minHeight: 88, textAlignVertical: 'top' },
          style,
        ]}
      />
      {error ? (
        <T v="small" color={c.sindoor}>
          {error}
        </T>
      ) : hint ? (
        <T v="small" soft>
          {hint}
        </T>
      ) : null}
    </View>
  );
}

/** Big rupee input. Value is rupees as a string; convert with rupeesToPaise. */
export function AmountField({ label, value, onChangeText, autoFocus, big }: { label: string; value: string; onChangeText: (v: string) => void; autoFocus?: boolean; big?: boolean }) {
  const c = useColors();
  return (
    <View style={{ gap: 6 }}>
      <T v="label">{label}</T>
      <View style={{ flexDirection: 'row', alignItems: 'center', backgroundColor: c.card, borderWidth: 1, borderColor: c.line, borderRadius: radius.input, paddingHorizontal: 14 }}>
        <T v={big ? 'moneyLg' : 'money'} soft>
          ₹
        </T>
        <TextInput
          value={value}
          onChangeText={(t) => onChangeText(t.replace(/[^0-9.]/g, ''))}
          keyboardType="decimal-pad"
          autoFocus={autoFocus}
          placeholder="0"
          placeholderTextColor={c.inkSoft}
          accessibilityLabel={label}
          style={{ flex: 1, paddingVertical: big ? 14 : 12, paddingLeft: 6, fontFamily: big ? font.display : font.bodyBold, fontSize: big ? 30 : 17, color: c.ink }}
        />
      </View>
    </View>
  );
}

// ── Empty & error states ────────────────────────────────────────────────────
export function Empty({ icon = 'flower-outline', title, body, action }: { icon?: string; title: string; body?: string; action?: ReactNode }) {
  const c = useColors();
  return (
    <View style={{ alignItems: 'center', paddingVertical: 40, gap: 10 }}>
      <View style={{ width: 72, height: 72, borderRadius: 36, backgroundColor: tint(c.marigold, 0.14), alignItems: 'center', justifyContent: 'center' }}>
        <Icon name={icon} size={34} color={c.marigoldDeep} />
      </View>
      <T v="heading" style={{ textAlign: 'center' }}>
        {title}
      </T>
      {body ? (
        <T soft style={{ textAlign: 'center', maxWidth: 320 }}>
          {body}
        </T>
      ) : null}
      {action}
    </View>
  );
}

export function ErrorNote({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const c = useColors();
  const msg = error instanceof Error ? error.message : 'Something went wrong';
  return (
    <Card style={{ borderLeftWidth: 4, borderLeftColor: c.sindoor, gap: 8 }}>
      <T>{msg}</T>
      {onRetry ? <Button title="Try again" kind="secondary" small onPress={onRetry} style={{ alignSelf: 'flex-start' }} /> : null}
    </Card>
  );
}

export function SectionBadge({ icon, color, size = 40 }: { icon: string; color: string; size?: number }) {
  const c = useColors();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 3, backgroundColor: sectionTint(c, color), alignItems: 'center', justifyContent: 'center' }}>
      <Icon name={icon} size={size * 0.55} color={sectionHex(c, color)} />
    </View>
  );
}

export function Divider() {
  const c = useColors();
  return <View style={{ height: StyleSheet.hairlineWidth, backgroundColor: c.line }} />;
}
