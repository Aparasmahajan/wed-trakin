import { useState } from 'react';
import { KeyboardAvoidingView, Platform, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Diya, Toran, useToast } from '../components/motion';
import { Button, Field, T } from '../components/ui';
import { useAuth } from '../lib/auth';
import { space, useColors } from '../lib/theme';

export default function Login() {
  const c = useColors();
  const { requestOtp, verifyOtp } = useAuth();
  const toast = useToast();
  const [step, setStep] = useState<'phone' | 'code'>('phone');
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [devCode, setDevCode] = useState<string | null>(null);

  const sendCode = async () => {
    setBusy(true);
    try {
      const r = await requestOtp(phone);
      setDevCode(r.devCode ?? null);
      setStep('code');
    } catch (e) {
      toast((e as Error).message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const verify = async () => {
    setBusy(true);
    try {
      await verifyOtp(phone, code, name);
    } catch (e) {
      toast((e as Error).message, 'error');
      setBusy(false);
    }
  };

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: c.paper }}>
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ flex: 1 }}>
        <View style={{ flex: 1, padding: space.xl, justifyContent: 'center', gap: space.xl, maxWidth: 440, width: '100%', alignSelf: 'center' }}>
          <View style={{ alignItems: 'center', gap: space.md }}>
            <Toran width={260} />
            <Diya size={52} />
            <T v="display" style={{ textAlign: 'center' }}>
              Shaadi Ledger
            </T>
            <T soft style={{ textAlign: 'center' }}>
              Plan every function, track every rupee — together with both families.
            </T>
          </View>

          {step === 'phone' ? (
            <Animated.View entering={FadeInDown.duration(200)} style={{ gap: space.lg }}>
              <Field label="Your name" value={name} onChangeText={setName} placeholder="e.g. Priya Sharma" autoComplete="name" />
              <Field label="Phone number" value={phone} onChangeText={setPhone} placeholder="98765 43210" keyboardType="phone-pad" autoComplete="tel" hint="We'll send you a 6-digit code" />
              <Button title="Send code" onPress={sendCode} loading={busy} disabled={phone.replace(/\D/g, '').length < 10} />
            </Animated.View>
          ) : (
            <Animated.View entering={FadeInDown.duration(200)} style={{ gap: space.lg }}>
              <Field
                label={`Code sent to ${phone}`}
                value={code}
                onChangeText={(t) => setCode(t.replace(/\D/g, '').slice(0, 6))}
                placeholder="••••••"
                keyboardType="number-pad"
                autoComplete="one-time-code"
                autoFocus
                style={{ fontSize: 24, letterSpacing: 8, textAlign: 'center' }}
                hint={devCode ? `Dev mode — your code is ${devCode}` : undefined}
              />
              <Button title="Continue" onPress={verify} loading={busy} disabled={code.length !== 6} />
              <Button title="Use a different number" kind="ghost" onPress={() => setStep('phone')} />
            </Animated.View>
          )}
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
