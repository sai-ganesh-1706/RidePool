import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { Share, StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useThemedStyles } from '../../theme';
import { formatRupees } from '../../utils/format';
import { openUpiPayment } from '../../utils/upi';
import Button from '../Button';
import Card from '../Card';
import SheetModal from '../SheetModal';
import TextField from '../TextField';

/**
 * Fare summary & UPI settlement shown after a ride is completed:
 *  - organiser: total, collection progress, full settlement summary when settled, and Edit fare (while all others are PENDING)
 *  - rider: Pay via UPI, Share/Copy UPI ID, "I've Paid" (optional UTR last 4), SUBMITTED waiting state, and PAID confirmation
 */
export default function SettlementCard({ ride, userId, claiming = false, onEditFare, onClaimPayment }) {
  const { colors, styles } = useThemedStyles(createStyles);
  const [claimModalOpen, setClaimModalOpen] = useState(false);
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
  const utrValid = !utrLast4 || /^\d{4}$/.test(utrLast4);

  const handleOpenUpi = () => {
    if (!ride.creator.upiId) return;
    openUpiPayment({
      upiId: ride.creator.upiId,
      name: ride.creator.name,
      amount: myShare,
      note: `Ridepool ${ride.from.name} to ${ride.to.name}`,
    });
  };

  const submitClaim = async () => {
    if (claiming || !utrValid) return;
    const ok = await onClaimPayment?.(utrLast4 || undefined);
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
            {nobodyActedYet && (
              <Button title="Edit fare" icon="create-outline" variant="secondary" small onPress={onEditFare} />
            )}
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
              Payment submitted{me.utrLast4 ? ` (UTR ••••${me.utrLast4})` : ''} · Waiting for {ride.creator.name} to confirm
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
              <>
                <Button title={`Pay ${formatRupees(myShare)} via UPI`} icon="flash-outline" onPress={handleOpenUpi} />
                <View style={styles.upiRow}>
                  <Text style={styles.upiLabel}>UPI ID: </Text>
                  <Text style={styles.upiValue} selectable numberOfLines={1}>
                    {ride.creator.upiId}
                  </Text>
                  <Button
                    title="Copy / Share"
                    variant="secondary"
                    small
                    onPress={() => Share.share({ message: ride.creator.upiId })}
                  />
                </View>
              </>
            ) : (
              <Text style={styles.noUpiNote}>
                {ride.creator.name} hasn’t added a UPI ID yet — ask them directly or pay cash.
              </Text>
            )}

            <Button
              title="I've Paid"
              icon="checkmark-done-outline"
              variant="secondary"
              disabled={claiming}
              loading={claiming}
              onPress={() => setClaimModalOpen(true)}
            />
          </View>
        )
      ) : null}

      <SheetModal
        visible={claimModalOpen}
        title="Confirm your payment"
        onClose={() => !claiming && setClaimModalOpen(false)}
        scroll
      >
        <Text style={styles.modalHelp}>
          Only submit after completing the {formatRupees(myShare)} transfer to {ride.creator.name}. They will verify it in their UPI app.
        </Text>
        <TextField
          label="Last 4 digits of UPI Ref / UTR (optional)"
          value={utrLast4}
          onChangeText={(text) => setUtrLast4(text.replace(/[^0-9]/g, '').slice(0, 4))}
          keyboardType="number-pad"
          placeholder="e.g. 4821"
          maxLength={4}
          error={!utrValid ? 'Enter 4 digits or leave blank' : undefined}
        />
        <Button
          title={`Submit ${formatRupees(myShare)} claim`}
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
    settledTitle: { fontSize: 15, fontWeight: '800', color: colors.success },
    settledSub: { fontSize: 13, fontWeight: '600', color: colors.success },
    summaryRows: { borderTopWidth: 1, borderTopColor: colors.border, marginTop: spacing.xs, paddingTop: spacing.sm, gap: 6 },
    summaryRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
    summaryLabel: { fontSize: 13, color: colors.textSoft },
    summaryValue: { fontSize: 14, fontWeight: '700', color: colors.text },
    riderPending: { gap: spacing.sm },
    upiRow: {
      flexDirection: 'row',
      alignItems: 'center',
      backgroundColor: colors.bg,
      borderRadius: radius.md,
      paddingHorizontal: spacing.md,
      paddingVertical: spacing.xs,
      gap: spacing.xs,
    },
    upiLabel: { fontSize: 13, color: colors.muted, fontWeight: '600' },
    upiValue: { flex: 1, fontSize: 13, color: colors.text, fontWeight: '700' },
    noUpiNote: { fontSize: 13, color: colors.muted, lineHeight: 18 },
    owe: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md },
    oweDue: { backgroundColor: colors.warningSoft },
    oweSubmitted: { backgroundColor: colors.primarySoft },
    oweDone: { backgroundColor: colors.successSoft },
    oweText: { flex: 1, fontSize: 14, fontWeight: '700', lineHeight: 20 },
    modalHelp: { fontSize: 14, color: colors.muted, lineHeight: 20 },
  });
