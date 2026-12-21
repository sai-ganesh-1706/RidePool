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
