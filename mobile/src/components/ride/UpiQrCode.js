import QRCode from 'qrcode';
import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';

/**
 * Pure-JS UPI QR code renderer (no native SVG dependency; works in Expo Go).
 * Always renders on a white quiet-zone card so scanners can read it in dark mode too.
 */
export default function UpiQrCode({ value, size = 180 }) {
  const matrix = useMemo(() => {
    const qr = QRCode.create(value, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const rows = [];
    for (let r = 0; r < count; r++) {
      const row = [];
      for (let c = 0; c < count; c++) {
        row.push(Boolean(qr.modules.get(r, c)));
      }
      rows.push(row);
    }
    return { count, rows };
  }, [value]);

  const cellSize = Math.max(2, Math.floor(size / matrix.count));
  const gridSize = cellSize * matrix.count;

  return (
    <View style={styles.frame}>
      <View style={{ width: gridSize, height: gridSize }}>
        {matrix.rows.map((row, r) => (
          <View key={r} style={styles.row}>
            {row.map((dark, c) => (
              <View
                key={c}
                style={{
                  width: cellSize,
                  height: cellSize,
                  backgroundColor: dark ? '#000000' : '#FFFFFF',
                }}
              />
            ))}
          </View>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    backgroundColor: '#FFFFFF',
    padding: 14,
    borderRadius: 14,
    alignSelf: 'center',
  },
  row: {
    flexDirection: 'row',
  },
});
