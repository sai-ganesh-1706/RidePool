import { StyleSheet, Text, View } from 'react-native';
import { spacing, useThemedStyles } from '../../theme';
import { formatRupees } from '../../utils/format';
import Avatar from '../Avatar';
import Badge from '../Badge';
import Button from '../Button';
import Card from '../Card';

const STATUS_BADGE = {
  PAID: { label: 'Paid', tone: 'success' },
  SUBMITTED: { label: 'Claimed', tone: 'primary' },
  PENDING: { label: 'Pending', tone: 'warning' },
};

export default function MemberList({
  ride,
  busyUserId,
  onConfirmPayment,
  onRejectPayment,
  onMarkCashPaid,
  onRevertPayment,
}) {
  const { styles } = useThemedStyles(createStyles);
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

        return (
          <View key={member.userId} style={[styles.row, index > 0 && styles.divider]}>
            <Avatar name={member.name} />
            <View style={styles.info}>
              <Text style={styles.name} numberOfLines={1}>
                {member.name}
              </Text>
              <Text style={styles.sub} numberOfLines={1}>
                {subText}
              </Text>
            </View>

            {completed && (
              <View style={styles.payment}>
                <Text style={styles.share}>{formatRupees(member.fareShare ?? 0)}</Text>
                {ride.isCreator && !member.isCreator ? (
                  member.paymentStatus === 'SUBMITTED' ? (
                    <View style={styles.actions}>
                      <Button
                        title="Confirm"
                        variant="success"
                        disabled={busyUserId === member.userId}
                        small
                        onPress={() => onConfirmPayment(member)}
                      />
                      <Button
                        title="Not received"
                        variant="secondary"
                        disabled={busyUserId === member.userId}
                        small
                        onPress={() => onRejectPayment(member)}
                      />
                    </View>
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
        );
      })}
    </Card>
  );
}

const createStyles = (colors) =>
  StyleSheet.create({
    heading: { fontSize: 12, fontWeight: '700', color: colors.muted, textTransform: 'uppercase', letterSpacing: 0.6, marginBottom: spacing.xs },
    row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm },
    divider: { borderTopWidth: 1, borderTopColor: colors.border },
    info: { flex: 1 },
    name: { fontSize: 15, fontWeight: '600', color: colors.text },
    sub: { fontSize: 13, color: colors.muted },
    payment: { alignItems: 'flex-end', gap: 6 },
    actions: { flexDirection: 'row', gap: 6 },
    share: { fontSize: 15, fontWeight: '800', color: colors.text },
  });
