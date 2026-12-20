import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { Icon, ListGroup, T } from '../components/ui';
import type { HelpQuestion } from '../lib/help-content';
import { useTheme } from '../theme/theme';
import { space } from '../theme/tokens';

/** Tap-to-open questions. One answer is open at a time. */
export function FaqList({ questions, initialOpen = null }: { questions: HelpQuestion[]; initialOpen?: number | null }) {
  const { colors } = useTheme();
  const [open, setOpen] = useState<number | null>(initialOpen);
  return (
    <ListGroup>
      {questions.map((f, i) => (
        <Pressable
          key={f.q}
          onPress={() => setOpen(open === i ? null : i)}
          accessibilityRole="button"
          accessibilityState={{ expanded: open === i }}
          style={{ padding: space.lg, gap: space.sm, minHeight: 56 }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.md }}>
            <T variant="rowTitle" style={{ flex: 1 }}>
              {f.q}
            </T>
            <Icon name={open === i ? 'expand-less' : 'expand-more'} color={colors.inkSecondary} />
          </View>
          {open === i ? (
            <T variant="body" muted>
              {f.a}
            </T>
          ) : null}
        </Pressable>
      ))}
    </ListGroup>
  );
}
