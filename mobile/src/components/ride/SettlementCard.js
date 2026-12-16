import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Pressable, Share, StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useThemedStyles } from '../../theme';
import { formatRupees } from '../../utils/format';
import { buildUpiUrl, openUpiPayment } from '../../utils/upi';
import Button from '../Button';
import Card from '../Card';
import SheetModal from '../SheetModal';
import TextField from '../TextField';
import UpiQrCode from './UpiQrCode';

/**
 * Fare summary & UPI/Cash settlement shown after a ride is completed:
 *  - organiser: total, collection progress, full settlement summary when settled, and Edit fare (while all others are PENDING)
 *  - rider: Share/Copy UPI ID, Open UPI App, "I've Paid" (UPI with optional UTR last 4, or Cash), SUBMITTED waiting state, and PAID confirmation
 */
export default function SettlementCard({ ride, userId, claiming = false, onEditFare, onClaimPayment }) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
  const [qrModalOpen, setQrModalOpen] = useState(false);
  const [paymentMethod, setPaymentMethod] = useState('UPI');
  const [utrLast4, setUtrLast4] = useState('');

  const me = ride.members.find((member) => member.userId === userId);
  const organiserMember = ride.members.find((member) => member.isCreator);
  const others = ride.members.filter((member) => !member.isCreator);

  const paidRiders = others.filter((member) => member.paymentStatus === 'PAID');
  const collected = paidRiders.reduce((sum, member) => sum + (member.fareShare ?? 0), 0);
  const expected = others.reduce((sum, member) => sum + (member.fareShare ?? 0), 0);
  const allPaid = others.length > 0 && paidRiders.length === others.length;
  const nobodyActedYet = others.every((member) => member.paymentStatus === 'PENDING');
  const progress = expected > 0 ? Math.min(collected / expected, 1) : 0;

  const myShare = me?.fareShare ?? 0;
  const riderShareAmount = others[0]?.fareShare ?? 0;
  const utrValid = paymentMethod === 'CASH' || !utrLast4 || /^\d{4}$/.test(utrLast4);

  const riderUpiUrl = ride.creator.upiId
    ? buildUpiUrl({
        upiId: ride.creator.upiId,
        name: ride.creator.name,
        amount: ride.isCreator ? riderShareAmount : myShare,
        note: `Ridepool ${ride.from.name} to ${ride.to.name}`,
      })
    : null;

  const handleOpenUpi = () => {
    if (!ride.creator.upiId) return;
    openUpiPayment({
      upiId: ride.creator.upiId,
      name: ride.creator.name,
      amount: myShare,
      note: `Ridepool ${ride.from.name} to ${ride.to.name}`,
    });
  };

  const openClaimModal = (initialMethod = 'UPI') => {
    setPaymentMethod(initialMethod);
    setClaimModalOpen(true);
  };

  const submitClaim = async () => {
    if (claiming || !utrValid) return;
    const ok = await onClaimPayment?.({
      paymentMethod,
      utrLast4: paymentMethod === 'UPI' ? utrLast4 || undefined : undefined,
    });
    if (ok) {
      setClaimModalOpen(false);
      setUtrLast4('');
    }
  };

  return (
    <Card>
      <Text style={styles.heading}>Fare & Settlement</Text>
      <View style={styles.totalRow}>
        <Text style={styles.total}>{formatRupees(ride.totalFare)}</Text>
        <Text style={styles.totalSub}>total paid to the driver</Text>
      </View>

      {ride.isCreator ? (
        allPaid ? (
          <View style={styles.settledBox}>
            <View style={styles.settledHeader}>
              <Ionicons name="checkmark-circle" size={20} color={colors.success} />
              <Text style={styles.settledTitle}>
                {formatRupees(collected)} / {formatRupees(expected)} · Fully settled
              </Text>
            </View>
            <Text style={styles.settledSub}>
              {paidRiders.length} rider{paidRiders.length === 1 ? '' : 's'} paid
            </Text>
            <View style={styles.summaryRows}>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Total fare</Text>
                <Text style={styles.summaryValue}>{formatRupees(ride.totalFare)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Your share</Text>
                <Text style={styles.summaryValue}>{formatRupees(organiserMember?.fareShare ?? 0)}</Text>
              </View>
              <View style={styles.summaryRow}>
                <Text style={styles.summaryLabel}>Collected from riders</Text>
                <Text style={[styles.summaryValue, { color: colors.success }]}>{formatRupees(collected)}</Text>
              </View>
            </View>
          </View>
        ) : (
          <>
            <View style={styles.track}>
              <View style={[styles.fill, { width: `${progress * 100}%` }]} />
            </View>
            <Text style={styles.line}>
              Collected {formatRupees(collected)} of {formatRupees(expected)} ({paidRiders.length}/{others.length} paid)
            </Text>
            <View style={styles.organiserActions}>
              {ride.creator.upiId && (
                <Button
                  title="Show QR"
                  icon="qr-code-outline"
                  variant="secondary"
                  small
                  style={styles.organiserBtn}
                  onPress={() => setQrModalOpen(true)}
                />
              )}
              {nobodyActedYet && (
                <Button
                  title="Edit fare"
                  icon="create-outline"
                  variant="secondary"
                  small
                  style={styles.organiserBtn}
                  onPress={onEditFare}
                />
              )}
            </View>
          </>
        )
      ) : me ? (
        me.paymentStatus === 'PAID' ? (
          <View style={[styles.owe, styles.oweDone]}>
            <Ionicons name="checkmark-circle" size={22} color={colors.success} />
            <Text style={[styles.oweText, { color: colors.success }]}>
              You’ve paid your {formatRupees(myShare)} share
              {me.paymentMethod ? ` via ${me.paymentMethod === 'CASH' ? 'Cash' : 'UPI'}` : ''}
            </Text>
          </View>
        ) : me.paymentStatus === 'SUBMITTED' ? (
          <View style={[styles.owe, styles.oweSubmitted]}>
            <Ionicons name="time-outline" size={22} color={colors.primaryText} />
            <Text style={[styles.oweText, { color: colors.primaryText }]}>
              Payment submitted via {me.paymentMethod === 'CASH' ? 'Cash' : 'UPI'}
              {me.utrLast4 ? ` (UTR ••••${me.utrLast4})` : ''} · Waiting for {ride.creator.name} to confirm
            </Text>
          </View>
        ) : (
          <View style={styles.riderPending}>
            <View style={[styles.owe, styles.oweDue]}>
              <Ionicons name="wallet-outline" size={22} color={colors.warning} />
              <Text style={[styles.oweText, { color: colors.warning }]}>
                Pay {ride.creator.name} {formatRupees(myShare)}
              </Text>
            </View>

            {ride.creator.upiId ? (
              <View style={styles.upiBox}>
                <Text style={styles.upiLabel}>Scan or copy organiser’s UPI</Text>
                {riderUpiUrl && <UpiQrCode value={riderUpiUrl} size={168} />}
                <Text style={styles.upiValue} selectable>
                  {ride.creator.upiId}
                </Text>
                <View style={styles.upiButtons}>
                  <Button
                    title="Share UPI"
                    icon="copy-outline"
                    small
                    style={styles.upiBtn}
                    onPress={() => Share.share({ message: ride.creator.upiId })}
                  />
                  <Button
                    title="Open UPI"
                    icon="open-outline"
                    variant="secondary"
                    small
                    style={styles.upiBtn}
                    onPress={handleOpenUpi}
                  />
                </View>
                <Text style={styles.upiHint}>
                  Scan from a friend’s phone, or take a screenshot and upload it in GPay/PhonePe (“Scan any QR → Upload from gallery”).
                </Text>
              </View>
            ) : (
              <Text style={styles.noUpiNote}>
                {ride.creator.name} hasn’t added a UPI ID yet — pay them directly via UPI or in cash.
              </Text>
            )}

            <View style={styles.claimButtons}>
              <Button
                title="Paid via UPI"
                icon="flash-outline"
                disabled={claiming}
                loading={claiming}
                style={styles.claimBtn}
                onPress={() => openClaimModal('UPI')}
              />
              <Button
                title="Paid Cash"
                icon="cash-outline"
                variant="secondary"
                disabled={claiming}
                style={styles.claimBtn}
                onPress={() => openClaimModal('CASH')}
              />
            </View>
          </View>
        )
      ) : null}

      <SheetModal
        visible={qrModalOpen}
        title="Show QR to riders"
        onClose={() => setQrModalOpen(false)}
        scroll
      >
        <Text style={styles.modalHelp}>
          Riders can scan this QR code directly from your screen to pay {formatRupees(riderShareAmount)} each.
        </Text>
        {riderUpiUrl && <UpiQrCode value={riderUpiUrl} size={220} />}
        <Text style={styles.qrModalUpi} selectable>
          {ride.creator.upiId}
        </Text>
        <Button title="Done" onPress={() => setQrModalOpen(false)} />
      </SheetModal>

      <SheetModal
        visible={claimModalOpen}
        title="Confirm your payment"
        onClose={() => !claiming && setClaimModalOpen(false)}
        scroll
      >
        <View style={styles.methodTabs}>
          {['UPI', 'CASH'].map((method) => {
            const active = paymentMethod === method;
            return (
              <Pressable
                key={method}
                onPress={() => setPaymentMethod(method)}
                style={[styles.methodTab, active && styles.methodTabActive]}
              >
                <Ionicons
                  name={method === 'UPI' ? 'flash-outline' : 'cash-outline'}
                  size={16}
                  color={active ? colors.onPrimary : colors.textSoft}
                />
                <Text style={[styles.methodTabText, active && styles.methodTabTextActive]}>
                  {method === 'UPI' ? 'UPI' : 'Cash'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        <Text style={styles.modalHelp}>
          {paymentMethod === 'UPI'
            ? `Only submit after completing the ${formatRupees(myShare)} UPI transfer to ${ride.creator.name}. They will verify it in their UPI app.`
            : `Only submit after handing ${formatRupees(myShare)} in cash to ${ride.creator.name}. They will confirm receipt.`}
        </Text>

        {paymentMethod === 'UPI' && (
          <TextField
            label="Last 4 digits of UPI Ref / UTR (optional)"
            value={utrLast4}
            onChangeText={(text) => setUtrLast4(text.replace(/[^0-9]/g, '').slice(0, 4))}
            keyboardType="number-pad"
            placeholder="e.g. 4821"
            maxLength={4}
            error={!utrValid ? 'Enter 4 digits or leave blank' : undefined}
          />
        )}

        <Button
          title={`Submit ${formatRupees(myShare)} (${paymentMethod === 'UPI' ? 'UPI' : 'Cash'})`}
          loading={claiming}
          disabled={claiming || !utrValid}
          onPress={submitClaim}
        />
      </SheetModal>
    </Card>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    heading: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6 },
    totalRow: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
    total: { fontSize: 30, fontWeight: '800', color: colors.text },
    totalSub: { fontSize: 13, color: colors.muted },
    track: { height: 8, borderRadius: 4, backgroundColor: colors.bg, overflow: 'hidden', marginTop: spacing.xs },
    fill: { height: 8, borderRadius: 4, backgroundColor: colors.primary },
    line: { fontSize: 14, fontWeight: '600', color: colors.textSoft },
    settledBox: { backgroundColor: colors.successSoft, borderRadius: radius.md, padding: spacing.md, gap: spacing.xs },
    settledHeader: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
    settledTitle: { flex: 1, fontSize: 15, fontWeight: '800', color: colors.success },
    settledSub: { fontSize: 13, fontWeight: '600', color: colors.success },
    summaryRows: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.sm, gap: 6 },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryLabel: { fontSize: 13, color: colors.textSoft },
    summaryValue: { fontSize: 14, fontWeight: '700', color: colors.text },
    riderPending: { gap: spacing.sm },
    upiBox: {
      backgroundColor: colors.bg,
      borderRadius: radius.md,
      padding: spacing.md,
      gap: spacing.sm,
    },
    upiLabel: { fontSize: 12, color: colors.muted, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.5 },
    upiValue: { fontSize: 16, color: colors.text, fontWeight: '800', textAlign: 'center' },
    upiButtons: { flexDirection: 'row', gap: spacing.sm },
    upiBtn: { flex: 1 },
    upiHint: { fontSize: 12, color: colors.muted, lineHeight: 17, textAlign: 'center' },
    organiserActions: { flexDirection: 'row', gap: spacing.sm },
    organiserBtn: { flex: 1 },
    qrModalUpi: { fontSize: 16, fontWeight: '800', color: colors.text, textAlign: 'center' },
    noUpiNote: { fontSize: 13, color: colors.muted, lineHeight: 18 },
    claimButtons: { flexDirection: 'row', gap: spacing.sm },
    claimBtn: { flex: 1 },
    owe: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
    oweDue: { backgroundColor: colors.warningSoft },
    oweSubmitted: { backgroundColor: colors.primarySoft },
    oweDone: { backgroundColor: colors.successSoft },
    oweText: { flex: 1, fontSize: 14, fontWeight: '700', lineHeight: 20 },
    methodTabs: { flexDirection: 'row', gap: spacing.sm },
    methodTab: {
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 6,
      paddingVertical: 10,
      borderRadius: radius.md,
      backgroundColor: colors.bg,
      borderWidth: 1,
      borderColor: colors.border,
    },
    methodTabActive: { backgroundColor: colors.primary, borderColor: colors.primary },
    methodTabText: { fontSize: 14, fontWeight: '700', color: colors.textSoft },
    methodTabTextActive: { color: colors.onPrimary },
    modalHelp: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  });
