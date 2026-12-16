import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { radius, spacing, useThemedStyles } from '../../theme';
import { formatRupees } from '../../utils/format';
import Avatar from '../Avatar';
import Badge from '../Badge';
import Button from '../Button';
import Card from '../Card';
import { callNumber } from '../DriverCard';

const STATUS_BADGE = {
  PAID: { label: 'Paid', tone: 'success' },
  SUBMITTED: { label: 'Claimed', tone: 'primary' },
  PENDING: { label: 'Pending', tone: 'warning' },
};

export default function MemberList({
  ride,
  userId,
  busyUserId,
  onConfirmPayment,
  onRejectPayment,
  onMarkCashPaid,
  onRevertPayment,
}) {
  const { colors, styles } = useThemedStyles(createStyles);
  const completed = ride.status === 'COMPLETED';

  return (
    <Card>
      <Text style={styles.heading}>
        Riders · {ride.members.length}/{ride.maxRiders}
      </Text>
      {ride.members.map((member, index) => {
        const badge = STATUS_BADGE[member.paymentStatus] ?? STATUS_BADGE.PENDING;
        const paymentMeta =
          completed && !member.isCreator
            ? [
                member.paymentMethod === 'CASH' ? 'Cash' : member.paymentMethod === 'UPI' ? 'UPI' : null,
                member.utrLast4 ? `UTR ••••${member.utrLast4}` : null,
              ]
                .filter(Boolean)
                .join(' · ')
            : null;
        const subText = [member.isCreator ? 'Organiser' : null, member.hostelBlock, paymentMeta].filter(Boolean).join(' · ') || 'Rider';

        const isSubmittedForOrganiser = completed && ride.isCreator && !member.isCreator && member.paymentStatus === 'SUBMITTED';
        const canCall = ride.isMember && member.userId !== userId && Boolean(member.phone);

        return (
          <View key={member.userId} style={[styles.item, index > 0 && styles.divider]}>
            <View style={styles.row}>
              <Avatar name={member.name} />
              <View style={styles.info}>
                <Text style={styles.name} numberOfLines={1}>
                  {member.name}
                </Text>
                <Text style={styles.sub} numberOfLines={1}>
                  {subText}
                </Text>
                {canCall && (
                  <Text style={styles.phone} numberOfLines={1}>
                    {member.phone}
                  </Text>
                )}
              </View>

              {canCall && (
                <Pressable
                  onPress={() => callNumber(member.phone)}
                  hitSlop={8}
                  accessibilityLabel={`Call ${member.name}`}
                  style={({ pressed }) => [styles.callBtn, pressed && { opacity: 0.7 }]}
                >
                  <Ionicons name="call" size={18} color={colors.success} />
                </Pressable>
              )}

              {completed && (
                <View style={styles.payment}>
                  <Text style={styles.share}>{formatRupees(member.fareShare ?? 0)}</Text>
                  {ride.isCreator && !member.isCreator ? (
                    isSubmittedForOrganiser ? (
                      <Badge label={badge.label} tone={badge.tone} />
                    ) : member.paymentStatus === 'PAID' ? (
                      <Button
                        title="Paid ✓"
                        variant="secondary"
                        disabled={busyUserId === member.userId}
                        small
                        onPress={() => onRevertPayment(member)}
                      />
                    ) : (
                      <Button
                        title="Mark paid"
                        variant="primary"
                        disabled={busyUserId === member.userId}
                        small
                        onPress={() => onMarkCashPaid(member)}
                      />
                    )
                  ) : (
                    <Badge label={badge.label} tone={badge.tone} />
                  )}
                </View>
              )}
            </View>

            {isSubmittedForOrganiser && (
              <View style={styles.actions}>
                <Button
                  title="Confirm"
                  variant="success"
                  disabled={busyUserId === member.userId}
                  small
                  style={styles.actionBtn}
                  onPress={() => onConfirmPayment(member)}
                />
                <Button
                  title="Not received"
                  variant="secondary"
                  disabled={busyUserId === member.userId}
                  small
                  style={styles.actionBtn}
                  onPress={() => onRejectPayment(member)}
                />
              </View>
            )}
          </View>
        );
      })}
    </Card>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    heading: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: spacing.xs },
    item: { paddingVertical: spacing.sm, gap: spacing.sm },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
    divider: { borderTopWidth: 1, borderTopColor: colors.border },
    info: { flex: 1, minWidth: 0 },
    name: { fontSize: 15, fontWeight: '600', color: colors.text },
    sub: { fontSize: 13, color: colors.muted },
    phone: { fontSize: 12, fontWeight: '600', color: colors.textSoft, marginTop: 2 },
    callBtn: {
      width: 36,
      height: 36,
      borderRadius: radius.pill,
      backgroundColor: colors.successSoft,
      alignItems: 'center',
      justifyContent: 'center',
      flexShrink: 0,
    },
    payment: { alignItems: 'flex-end', gap: 6, flexShrink: 0 },
    actions: { flexDirection: 'row', gap: spacing.sm },
    actionBtn: { flex: 1 },
    share: { fontSize: 15, fontWeight: '800', color: colors.text },
  });
