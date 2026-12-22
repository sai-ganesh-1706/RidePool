import { useRouter } from 'expo-router';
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

export default function ForgotPasswordScreen() {
  const { styles } = useThemedStyles(createStyles);
  const router = useRouter();
  const { forgotPassword, resetPassword } = useAuth();

  const [step, setStep] = useState('email'); // 'email' | 'reset'
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [cooldown, setCooldown] = useState(0);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const timer = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(timer);
  }, [cooldown]);

  const normalizedEmail = email.trim().toLowerCase();

  const sendCode = async () => {
    if (!normalizedEmail || loading) return;
    setLoading(true);
    setError('');
    setInfo('');
    try {
      await forgotPassword(normalizedEmail);
      setStep('reset');
      setCooldown(RESEND_COOLDOWN_SEC);
      setInfo('If an account exists for this email, a 6-digit reset code has been sent.');
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const submitReset = async () => {
    if (!/^\d{6}$/.test(code.trim()) || newPassword.length < 8 || loading) return;
    setLoading(true);
    setError('');
    setInfo('');
    try {
      await resetPassword({ email: normalizedEmail, code: code.trim(), newPassword });
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll safe contentContainerStyle={styles.content}>
      <View>
        <Text style={styles.title}>Reset password</Text>
        <Text style={styles.subtitle}>
          {step === 'email'
            ? 'Enter your college email to receive a 6-digit reset code.'
            : `Enter the 6-digit code sent to ${normalizedEmail} and choose a new password.`}
        </Text>
      </View>

      {step === 'email' ? (
        <View style={styles.form}>
          <TextField
            label="College email"
            value={email}
            onChangeText={setEmail}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            autoComplete="email"
            returnKeyType="go"
            onSubmitEditing={sendCode}
          />
          <InlineError message={error} />
          <Button title="Send reset code" loading={loading} disabled={!normalizedEmail} onPress={sendCode} />
        </View>
      ) : (
        <View style={styles.form}>
          <TextField
            label="6-digit code"
            value={code}
            onChangeText={(value) => setCode(value.replace(/[^0-9]/g, '').slice(0, 6))}
            keyboardType="number-pad"
            placeholder="123456"
            maxLength={6}
            autoFocus
          />
          <TextField
            label="New password"
            value={newPassword}
            onChangeText={setNewPassword}
            secureTextEntry
            hint="At least 8 characters"
            error={newPassword.length > 0 && newPassword.length < 8 ? 'Use at least 8 characters' : undefined}
            returnKeyType="go"
            onSubmitEditing={submitReset}
          />
          <InlineError message={error} />
          {info ? <Text style={styles.info}>{info}</Text> : null}
          <Button
            title="Reset password"
            loading={loading}
            disabled={!/^\d{6}$/.test(code.trim()) || newPassword.length < 8}
            onPress={submitReset}
          />
          <Pressable onPress={sendCode} disabled={cooldown > 0 || loading} style={styles.resendWrap}>
            <Text style={[styles.resend, (cooldown > 0 || loading) && styles.resendDisabled]}>
              {cooldown > 0 ? `Resend code in ${cooldown}s` : 'Resend code'}
            </Text>
          </Pressable>
        </View>
      )}

      <Pressable onPress={() => router.back()}>
        <Text style={styles.back}>Back to log in</Text>
      </Pressable>
    </Screen>
  );
}

const createStyles = (colors) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.xl },
  title: { fontSize: 26, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted, marginTop: 4, lineHeight: 22 },
  form: { gap: spacing.lg },
  info: { fontSize: 13, color: colors.success, fontWeight: '600' },
  resendWrap: { alignItems: 'center' },
  resend: { fontSize: 15, fontWeight: '700', color: colors.primaryText },
  resendDisabled: { color: colors.muted },
  back: { textAlign: 'center', fontSize: 14, color: colors.muted },
});
