import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

/**
 * Catches unexpected JavaScript/render errors anywhere in the component tree
 * so the app shows a friendly recovery screen instead of force-closing.
 */
export default class ErrorBoundary extends React.Component {
  state = { hasError: false, message: '' };

  static getDerivedStateFromError(error) {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error, info) {
    console.error('Unhandled UI error:', error, info?.componentStack);
  }

  reset = () => {
    this.setState({ hasError: false, message: '' });
  };

  render() {
    if (!this.state.hasError) return this.props.children;

    return (
      <View style={styles.container}>
        <View style={styles.card}>
          <Text style={styles.badge}>!</Text>
          <Text style={styles.title}>Something went wrong</Text>
          <Text style={styles.body}>
            The app hit an unexpected problem, but your data is safe. Tap below to continue.
          </Text>
          {__DEV__ && this.state.message ? (
            <Text style={styles.detail} numberOfLines={3}>{this.state.message}</Text>
          ) : null}
          <Pressable style={styles.button} onPress={this.reset}>
            <Text style={styles.buttonText}>Try again</Text>
          </Pressable>
        </View>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FAF8F2',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 360,
    backgroundColor: '#FFFFFF',
    borderRadius: 20,
    padding: 24,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: '#EDE8D8',
  },
  badge: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: '#FFF4CC',
    color: '#8A5A00',
    fontSize: 24,
    fontWeight: '800',
    textAlign: 'center',
    lineHeight: 48,
    marginBottom: 14,
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: '#1C1A14',
    marginBottom: 8,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: '#6F6A5A',
    textAlign: 'center',
    marginBottom: 16,
  },
  detail: {
    fontSize: 12,
    color: '#DC2626',
    backgroundColor: '#FDECEC',
    padding: 10,
    borderRadius: 10,
    marginBottom: 16,
    width: '100%',
  },
  button: {
    backgroundColor: '#F5B301',
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 12,
    width: '100%',
    alignItems: 'center',
  },
  buttonText: {
    color: '#1F1500',
    fontSize: 15,
    fontWeight: '700',
  },
});
