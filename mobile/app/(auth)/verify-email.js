import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { getErrorMessage } from '../../src/api/client';
import Button from '../../src/components/Button';
import InlineError from '../../src/components/InlineError';
import Screen from '../../src/components/Screen';
import TextField from '../../src/components/TextField';
import { useAuth } from '../../src/context/AuthContext';
import { spacing, useThemedStyles } from '../../src/theme';

const RESEND_COOLDOWN_SEC = 60;

export default function VerifyEmailScreen() {
  const { styles } = useThemedStyles(createStyles);
  const { email } = useLocalSearchParams();
  const router = useRouter();
  const { verifyOtp, resendOtp } = useAuth();

  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [cooldown, setCooldown] = useState(RESEND_COOLDOWN_SEC);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const normalizedEmail = typeof email === 'string' ? email : '';
  const ready = /^\d{6}$/.test(code.trim()) && Boolean(normalizedEmail);

  const submit = async () => {
    if (!ready || loading) return;
    setLoading(true);
    setError('');
    setInfo('');
    try {
      await verifyOtp({ email: normalizedEmail, code: code.trim() });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const resend = async () => {
    if (cooldown > 0 || resending || !normalizedEmail) return;
    setResending(true);
    setError('');
    setInfo('');
    try {
      await resendOtp(normalizedEmail);
      setCooldown(RESEND_COOLDOWN_SEC);
      setInfo('A new 6-digit code was sent to your email.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setResending(false);
    }
  };

  return (
    <Screen scroll safe contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>Check your email</Text>
        <Text style={styles.subtitle}>
          Enter the 6-digit verification code sent to {normalizedEmail || 'your college email'}.
        </Text>
      </View>

      <View style={styles.form}>
        <TextField
          label="6-digit code"
          value={code}
          onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
          keyboardType="number-pad"
          placeholder="123456"
          maxLength={6}
          autoFocus
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <InlineError message={error} />
        {info ? <Text style={styles.info}>{info}</Text> : null}
        <Button title="Verify & continue" loading={loading} disabled={!ready} onPress={submit} />
      </View>

      <View style={styles.actions}>
        <Pressable onPress={resend} disabled={cooldown > 0 || resending}>
          <Text style={[styles.resend, (cooldown > 0 || resending) && styles.resendDisabled]}>
            {cooldown > 0 ? `Resend code in ${cooldown}s` : resending ? 'Sending…' : 'Resend code'}
          </Text>
        </Pressable>
        <Pressable onPress={() => router.back()}>
          <Text style={styles.back}>Use a different email</Text>
        </Pressable>
      </View>
    </Screen>
  );
}

const createStyles = (colors) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.xl },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 4, lineHeight: 22 },
  form: { gap: spacing.lg },
  info: { fontSize: 13, color: colors.success, fontWeight: '600' },
  actions: { alignItems: 'center', gap: spacing.md },
  resend: { fontSize: 15, fontWeight: '700', color: colors.primaryText },
  resendDisabled: { color: colors.muted },
  back: { fontSize: 14, color: colors.muted },
});
