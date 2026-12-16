import * as Linking from 'expo-linking';
import { Alert, Share } from 'react-native';

/**
 * Builds an NPCI-standard UPI deep link that pre-fills payee, amount, and ride note.
 */
export function buildUpiUrl({ upiId, name, amount, note }) {
  const params = new URLSearchParams({
    pa: upiId,
    pn: name,
    am: String(amount),
    cu: 'INR',
    tn: note,
  });
  return `upi://pay?${params.toString()}`;
}

/**
 * Opens the device's UPI app chooser. Falls back to a helpful alert if no UPI app handles the link.
 */
export async function openUpiPayment({ upiId, name, amount, note }) {
  const url = buildUpiUrl({ upiId, name, amount, note });
  try {
    await Linking.openURL(url);
    return true;
  } catch {
    Alert.alert(
      'Could not open UPI app',
      `No UPI app was found on this device. You can pay ${name} directly using their UPI ID: ${upiId}`,
      [
        { text: 'OK', style: 'cancel' },
        { text: 'Share / Copy UPI ID', onPress: () => Share.share({ message: upiId }) },
      ],
    );
    return false;
  }
}
