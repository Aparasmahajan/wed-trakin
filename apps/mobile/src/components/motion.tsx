/**
 * Friendly animations — docs/05-design-system.md §6.
 * Every effect checks reduced motion and degrades to nothing / a fade.
 */
import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, Text, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import Svg, { Ellipse, Path } from 'react-native-svg';
import { font, motion, useColors } from '../lib/theme';

// ── PressableScale: cards & buttons shrink to 0.97 on press ─────────────────
const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export function PressableScale({ style, children, ...rest }: PressableProps & { style?: StyleProp<ViewStyle>; children: ReactNode }) {
  const scale = useSharedValue(1);
  const reduced = useReducedMotion();
  const a = useAnimatedStyle(() => ({ transform: [{ scale: scale.value }] }));
  return (
    <AnimatedPressable
      {...rest}
      style={[style, a]}
      onPressIn={(e) => {
        if (!reduced) scale.value = withTiming(0.97, { duration: motion.fast });
        rest.onPressIn?.(e);
      }}
      onPressOut={(e) => {
        scale.value = withSpring(1, motion.spring);
        rest.onPressOut?.(e);
      }}
    >
      {children}
    </AnimatedPressable>
  );
}

// ── Marigold petals: falls from a point when something is fully paid ────────
const PETAL_COUNT = 12;

function Petal({ x, y, i, color }: { x: number; y: number; i: number; color: string }) {
  const t = useSharedValue(0);
  // Deterministic spread per petal: no Math.random in render
  const drift = ((i * 37) % 120) - 60;
  const fall = 160 + ((i * 53) % 120);
  const spin = ((i * 71) % 360) - 180;
  const delay = (i % 4) * 40;
  useEffect(() => {
    t.value = withDelay(delay, withTiming(1, { duration: motion.petals, easing: Easing.out(Easing.quad) }));
  }, [t, delay]);
  const a = useAnimatedStyle(() => ({
    opacity: 1 - t.value * t.value,
    transform: [
      { translateX: drift * t.value },
      { translateY: -30 * Math.sin(Math.PI * t.value) + fall * t.value },
      { rotate: `${spin * t.value}deg` },
    ],
  }));
  return (
    <Animated.View style={[{ position: 'absolute', left: x, top: y }, a]} pointerEvents="none">
      <Svg width={14} height={10}>
        <Ellipse cx={7} cy={5} rx={6.5} ry={4} fill={color} />
      </Svg>
    </Animated.View>
  );
}

interface CelebrateCtx {
  celebrate: (at?: { x: number; y: number }) => void;
}
const Celebrate = createContext<CelebrateCtx>({ celebrate: () => {} });
export const useCelebrate = () => useContext(Celebrate).celebrate;

export function CelebrateProvider({ children }: { children: ReactNode }) {
  const [bursts, setBursts] = useState<Array<{ id: number; x: number; y: number }>>([]);
  const reduced = useReducedMotion();
  const c = useColors();
  const id = useRef(0);
  const celebrate = useCallback(
    (at?: { x: number; y: number }) => {
      if (reduced) return;
      const burst = { id: ++id.current, x: at?.x ?? 180, y: at?.y ?? 220 };
      setBursts((b) => [...b.slice(-1), burst]); // max one celebration at a time
      setTimeout(() => setBursts((b) => b.filter((x) => x.id !== burst.id)), motion.petals + 300);
    },
    [reduced],
  );
  const colors = [c.marigold, c.haldi, c.sindoor, '#F08C2E'];
  return (
    <Celebrate.Provider value={{ celebrate }}>
      {children}
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {bursts.map((b) =>
          Array.from({ length: PETAL_COUNT }, (_, i) => <Petal key={`${b.id}-${i}`} x={b.x} y={b.y} i={i} color={colors[i % colors.length]!} />),
        )}
      </View>
    </Celebrate.Provider>
  );
}

// ── Diya loader: a flickering flame instead of a spinner ────────────────────
export function Diya({ size = 36 }: { size?: number }) {
  const c = useColors();
  const flick = useSharedValue(1);
  const reduced = useReducedMotion();
  useEffect(() => {
    if (reduced) return;
    flick.value = withRepeat(
      withSequence(withTiming(0.82, { duration: 180 }), withTiming(1.06, { duration: 140 }), withTiming(0.92, { duration: 160 }), withTiming(1, { duration: 200 })),
      -1,
    );
  }, [flick, reduced]);
  const flame = useAnimatedStyle(() => ({ transform: [{ scaleY: flick.value }, { scaleX: 2 - flick.value }] }));
  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'flex-end' }} accessibilityLabel="Loading">
      <Animated.View style={[{ position: 'absolute', top: 0, transformOrigin: 'bottom' }, flame]}>
        <Svg width={size * 0.36} height={size * 0.5} viewBox="0 0 12 18">
          <Path d="M6 0 C9 5 12 8 12 12 A6 6 0 0 1 0 12 C0 8 3 5 6 0Z" fill={c.marigold} />
          <Path d="M6 7 C7.5 9.5 9 11 9 13 A3 3 0 0 1 3 13 C3 11 4.5 9.5 6 7Z" fill={c.haldi} />
        </Svg>
      </Animated.View>
      <Svg width={size} height={size * 0.42} viewBox="0 0 40 17">
        <Path d="M0 2 Q20 4 40 2 Q36 17 20 17 Q4 17 0 2Z" fill={c.sindoor} />
        <Path d="M4 5 Q20 8 36 5" stroke={c.haldi} strokeWidth={1.5} fill="none" />
      </Svg>
    </View>
  );
}

export function LoadingScreen({ label }: { label?: string }) {
  const c = useColors();
  return (
    <View style={{ flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: c.paper, gap: 12 }}>
      <Diya size={44} />
      {label ? <Text style={{ fontFamily: font.body, color: c.inkSoft, fontSize: 15 }}>{label}</Text> : null}
    </View>
  );
}

// ── Toran: bunting under the couple header, swings in on mount ──────────────
export function Toran({ width = 320 }: { width?: number }) {
  const c = useColors();
  const reduced = useReducedMotion();
  const drop = useSharedValue(reduced ? 1 : 0);
  useEffect(() => {
    if (!reduced) drop.value = withDelay(150, withSpring(1, { stiffness: 140, damping: 9 }));
  }, [drop, reduced]);
  const a = useAnimatedStyle(() => ({
    opacity: Math.min(1, drop.value * 1.5),
    transform: [{ translateY: (1 - drop.value) * -14 }, { rotate: `${(1 - drop.value) * 4}deg` }],
  }));
  const flags = Math.max(6, Math.floor(width / 26));
  const step = width / flags;
  const palette = [c.marigold, c.mehendi, c.rani, c.haldi, c.peacock];
  return (
    <Animated.View style={a} pointerEvents="none">
      <Svg width={width} height={26}>
        <Path d={`M0 3 Q${width / 2} 12 ${width} 3`} stroke={c.chandanDeep} strokeWidth={1.2} fill="none" />
        {Array.from({ length: flags }, (_, i) => {
          const x = i * step + step / 2;
          const sag = 3 + 9 * (1 - Math.pow((x - width / 2) / (width / 2), 2));
          return <Path key={i} d={`M${x - 7} ${sag} L${x + 7} ${sag} L${x} ${sag + 13} Z`} fill={palette[i % palette.length]} />;
        })}
      </Svg>
    </Animated.View>
  );
}

// ── Odometer: numbers roll to their new value ───────────────────────────────
export function useCountUp(target: number, duration = motion.odometer) {
  const reduced = useReducedMotion();
  const [value, setValue] = useState(target);
  const from = useRef(target);
  useEffect(() => {
    if (reduced || from.current === target) {
      from.current = target;
      setValue(target);
      return;
    }
    const start = from.current;
    const t0 = Date.now();
    let raf = 0;
    const tick = () => {
      const p = Math.min(1, (Date.now() - t0) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      // Values are paise: roll whole rupees so no stray decimals flash past.
      setValue(p < 1 ? Math.round((start + (target - start) * eased) / 100) * 100 : target);
      if (p < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration, reduced]);
  return value;
}

// ── Budget bar: fills smoothly; goes sindoor + one soft shake when over ─────
export function BudgetBar({ value, max, color, height = 8 }: { value: number; max: number | null; color?: string; height?: number }) {
  const c = useColors();
  const pct = max && max > 0 ? Math.min(1, value / max) : 0;
  const over = !!max && value > max;
  const w = useSharedValue(0);
  const shake = useSharedValue(0);
  const reduced = useReducedMotion();
  useEffect(() => {
    w.value = reduced ? pct : withTiming(pct, { duration: motion.slow, easing: Easing.bezier(...motion.easing) });
  }, [pct, w, reduced]);
  useEffect(() => {
    if (over && !reduced) shake.value = withSequence(withTiming(-4, { duration: 50 }), withTiming(4, { duration: 60 }), withTiming(-2, { duration: 60 }), withTiming(0, { duration: 80 }));
  }, [over, shake, reduced]);
  const fill = useAnimatedStyle(() => ({ width: `${w.value * 100}%` }));
  const wrap = useAnimatedStyle(() => ({ transform: [{ translateX: shake.value }] }));
  return (
    <Animated.View style={[{ height, borderRadius: height, backgroundColor: c.line, overflow: 'hidden' }, wrap]}>
      <Animated.View style={[{ height, borderRadius: height, backgroundColor: over ? c.sindoor : (color ?? c.marigold) }, fill]} />
    </Animated.View>
  );
}

// ── Checkbox with a haldi splash ────────────────────────────────────────────
export function SplashCheck({ checked, onToggle, size = 24, disabled }: { checked: boolean; onToggle: () => void; size?: number; disabled?: boolean }) {
  const c = useColors();
  const ring = useSharedValue(0);
  const reduced = useReducedMotion();
  const ringStyle = useAnimatedStyle(() => ({
    opacity: ring.value === 0 ? 0 : 1 - ring.value,
    transform: [{ scale: 1 + ring.value * 0.9 }],
  }));
  return (
    <Pressable
      disabled={disabled}
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      hitSlop={10}
      onPress={() => {
        if (!checked && !reduced) {
          ring.value = 0.001;
          ring.value = withTiming(1, { duration: 320 });
        }
        onToggle();
      }}
      style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    >
      <Animated.View style={[{ position: 'absolute', width: size, height: size, borderRadius: size, backgroundColor: c.haldi }, ringStyle]} />
      <View
        style={{
          width: size,
          height: size,
          borderRadius: 7,
          borderWidth: 2,
          borderColor: checked ? c.mehendi : c.inkSoft,
          backgroundColor: checked ? c.mehendi : 'transparent',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        {checked ? (
          <Svg width={size * 0.6} height={size * 0.6} viewBox="0 0 12 12">
            <Path d="M2 6.5 L5 9 L10 3" stroke={c.card} strokeWidth={2} fill="none" strokeLinecap="round" strokeLinejoin="round" />
          </Svg>
        ) : null}
      </View>
    </Pressable>
  );
}

// ── Toasts: bottom, ink background, optional action ─────────────────────────
interface ToastMsg {
  id: number;
  text: string;
  tone?: 'ok' | 'error';
}
const ToastCtx = createContext<(text: string, tone?: ToastMsg['tone']) => void>(() => {});
export const useToast = () => useContext(ToastCtx);

export function ToastProvider({ children }: { children: ReactNode }) {
  const [msg, setMsg] = useState<ToastMsg | null>(null);
  const c = useColors();
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const show = useCallback((text: string, tone?: ToastMsg['tone']) => {
    if (timer.current) clearTimeout(timer.current);
    setMsg({ id: Date.now(), text, tone });
    timer.current = setTimeout(() => setMsg(null), 3200);
  }, []);
  return (
    <ToastCtx.Provider value={show}>
      {children}
      {msg ? (
        <Animated.View
          key={msg.id}
          entering={FadeInDown.duration(motion.base)}
          exiting={FadeOutDown.duration(motion.fast)}
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 96,
            backgroundColor: c.ink,
            borderRadius: 12,
            paddingVertical: 12,
            paddingHorizontal: 16,
            borderLeftWidth: 4,
            borderLeftColor: msg.tone === 'error' ? c.sindoor : c.mehendi,
            maxWidth: 520,
            alignSelf: 'center',
          }}
          accessibilityLiveRegion="polite"
        >
          <Text style={{ color: c.paper, fontFamily: font.bodyMedium, fontSize: 15 }}>{msg.text}</Text>
        </Animated.View>
      ) : null}
    </ToastCtx.Provider>
  );
}
