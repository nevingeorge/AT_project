import { useRef, useState } from 'react';
import { Pressable, StyleSheet, View, type GestureResponderEvent } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { Stroke } from '../lib/posts';
import { colors, radius } from '../theme';
import { Body, Button, Chip } from './ui';

const size = 1000;
// Keeps a drawing well under the database's limit.
const maxLength = 150000;
const inks = [colors.ink, '#E8833A', '#C0392B', '#2E86C1', '#27AE60', '#F1C40F', '#8E44AD'];
const widths = { Thin: 6, Thick: 18 };

export function DrawingView({ strokes }: { strokes: Stroke[] }) {
  return (
    <Svg viewBox={`0 0 ${size} ${size}`} style={styles.canvas}>
      {strokes.map((s, i) => (
        <Path key={i} d={s.d} stroke={s.c} strokeWidth={s.w} fill="none" strokeLinecap="round" strokeLinejoin="round" />
      ))}
    </Svg>
  );
}

// onDrawing tells the screen to stop scrolling while a finger is drawing.
export function DrawingPad({
  strokes,
  onChange,
  onDrawing,
}: {
  strokes: Stroke[];
  onChange: (strokes: Stroke[]) => void;
  onDrawing: (drawing: boolean) => void;
}) {
  const [ink, setInk] = useState(inks[0]);
  const [width, setWidth] = useState(widths.Thin);
  const [current, setCurrent] = useState<Stroke | null>(null);
  const scale = useRef(1);
  const last = useRef({ x: 0, y: 0 });
  const full = strokes.reduce((n, s) => n + s.d.length, 0) >= maxLength;

  function point(e: GestureResponderEvent) {
    return {
      x: Math.round(e.nativeEvent.locationX * scale.current),
      y: Math.round(e.nativeEvent.locationY * scale.current),
    };
  }

  function start(e: GestureResponderEvent) {
    onDrawing(true);
    const { x, y } = (last.current = point(e));
    // A tap on its own draws a dot.
    setCurrent({ c: ink, w: width, d: `M${x} ${y}L${x} ${y}` });
  }

  function move(e: GestureResponderEvent) {
    const { x, y } = point(e);
    // Skipping tiny moves keeps drawings small.
    if (Math.hypot(x - last.current.x, y - last.current.y) < 4) return;
    last.current = { x, y };
    setCurrent((s) => s && { ...s, d: `${s.d}L${x} ${y}` });
  }

  function finish() {
    onDrawing(false);
    if (current) onChange([...strokes, current]);
    setCurrent(null);
  }

  return (
    <View style={{ gap: 8 }}>
      <View
        style={styles.pad}
        onLayout={(e) => (scale.current = size / e.nativeEvent.layout.width)}
        onStartShouldSetResponder={() => !full}
        onResponderTerminationRequest={() => false}
        onResponderGrant={start}
        onResponderMove={move}
        onResponderRelease={finish}
        onResponderTerminate={finish}>
        <View pointerEvents="none">
          <DrawingView strokes={current ? [...strokes, current] : strokes} />
        </View>
      </View>
      {full && <Body muted>This drawing is full.</Body>}
      <View style={styles.row}>
        {inks.map((c) => (
          <Pressable
            key={c}
            accessibilityRole="button"
            accessibilityState={{ selected: c === ink }}
            onPress={() => setInk(c)}
            style={[styles.swatch, { backgroundColor: c }, c === ink && styles.chosen]}
          />
        ))}
      </View>
      <View style={styles.row}>
        {Object.entries(widths).map(([label, w]) => (
          <Chip key={label} label={label} selected={w === width} onPress={() => setWidth(w)} />
        ))}
      </View>
      <View style={styles.row}>
        <Button
          title="Undo"
          variant="secondary"
          disabled={!strokes.length}
          onPress={() => onChange(strokes.slice(0, -1))}
        />
        <Button title="Clear" variant="secondary" disabled={!strokes.length} onPress={() => onChange([])} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  pad: { borderWidth: 2, borderColor: colors.border, borderRadius: radius / 2, overflow: 'hidden' },
  canvas: { width: '100%', aspectRatio: 1, backgroundColor: colors.card, borderRadius: radius / 2 },
  swatch: { width: 36, height: 36, borderRadius: 18, borderWidth: 2, borderColor: colors.border },
  chosen: { borderWidth: 5 },
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
});
