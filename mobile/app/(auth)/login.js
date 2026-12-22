import { Link, useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { getErrorMessage } from '../../src/api/client';
import Button from '../../src/components/Button';
import InlineError from '../../src/components/InlineError';
import Screen from '../../src/components/Screen';
import TextField from '../../src/components/TextField';
import { useAuth } from '../../src/context/AuthContext';
import { radius, shadowStrong, spacing, useThemedStyles } from '../../src/theme';

export default function LoginScreen() {
  const { colors, styles } = useThemedStyles(createStyles);
  const { login } = useAuth();
  const router = useRouter();
  const passwordRef = useRef(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const ready = Boolean(email.trim() && password);

  const submit = async () => {
    if (!ready || loading) return;
    setLoading(true);
    setError('');
    try {
      const res = await login({ email: email.trim(), password });
      if (res?.requiresVerification) {
        router.push({ pathname: '/verify-email', params: { email: res.email } });
      }
    } catch (err) {
      setError(getErrorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <Screen scroll safe contentContainerStyle={styles.content}>
      <View style={styles.hero}>
        <View style={styles.logo}>
          <Image source={require('../../assets/icon.png')} style={styles.logoImage} resizeMode="cover" />
        </View>
        <Text style={styles.title}>Ryvo</Text>
        <Text style={styles.subtitle}>Find your co-rider. Split the fare.</Text>
      </View>

      <View style={styles.form}>
        <TextField
          label="College email"
          value={email}
          onChangeText={setEmail}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          autoComplete="email"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
          submitBehavior="submit"
        />
        <TextField
          ref={passwordRef}
          label="Password"
          value={password}
          onChangeText={setPassword}
          secureTextEntry
          autoComplete="password"
          returnKeyType="go"
          onSubmitEditing={submit}
        />
        <InlineError message={error} />
        <Link href="/forgot-password" style={styles.forgotLink}>Forgot password?</Link>
        <Button title="Log in" loading={loading} disabled={!ready} onPress={submit} />
      </View>

      <Text style={styles.footer}>
        New here? <Link href="/register" style={styles.link}>Create an account</Link>
      </Text>
    </Screen>
  );
}

const createStyles = (colors) => StyleSheet.create({
  content: { flexGrow: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.xl },
  hero: { alignItems: 'center', gap: spacing.xs },
  logo: { width: 68, height: 68, borderRadius: radius.xl, overflow: 'hidden', backgroundColor: colors.primary, marginBottom: spacing.sm, ...shadowStrong },
  logoImage: { width: '100%', height: '100%' },
  title: { fontSize: 30, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 15, color: colors.muted },
  form: { gap: spacing.lg },
  forgotLink: { alignSelf: 'flex-end', color: colors.primaryText, fontSize: 14, fontWeight: '600', marginTop: -spacing.xs },
  footer: { textAlign: 'center', color: colors.muted, fontSize: 15 },
  link: { color: colors.primaryText, fontWeight: '700' },
});
