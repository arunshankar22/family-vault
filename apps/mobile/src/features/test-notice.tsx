import * as SecureStore from 'expo-secure-store';
import { useEffect, useState } from 'react';
import { Modal, ScrollView, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Button, Icon, T } from '../components/ui';
import { TEST_NOTICE_KEY, TEST_NOTICE_VERSION } from '../lib/diagnostics';
import { useTheme } from '../theme/theme';
import { radius, space } from '../theme/tokens';

const POINTS: Array<{ icon: string; text: string }> = [
  { icon: 'science', text: 'This is a test version of FamilyVault. Use synthetic (fake) names, numbers and documents only. The app can load a sample family for you (Settings).' },
  { icon: 'public', text: 'The test server is outside Australia and has not had its independent security review yet. Please do not add anything real, even though everything is encrypted on your phone.' },
  { icon: 'delete-sweep', text: 'Test accounts and records may be wiped at any time.' },
  { icon: 'insights', text: 'To improve the app, the test team sees which screens you open and when, the sign-in method you use and your first name. Never what is in your vault. This is kept for 90 days.' },
  { icon: 'feedback', text: 'Tell us what confused you or went wrong: Settings > Send feedback. If the app crashes, it sends us the error (never your records). You can turn that off in Settings.' },
];

/** Shown once (and again when the notice changes) before anyone uses the test build. */
export function TestNotice() {
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const [show, setShow] = useState(false);

  useEffect(() => {
    void SecureStore.getItemAsync(TEST_NOTICE_KEY).then((v) => setShow(v !== TEST_NOTICE_VERSION));
  }, []);

  const agree = async () => {
    await SecureStore.setItemAsync(TEST_NOTICE_KEY, TEST_NOTICE_VERSION);
    setShow(false);
  };

  return (
    <Modal visible={show} animationType="slide" presentationStyle="fullScreen" onRequestClose={() => undefined}>
      <ScrollView
        style={{ flex: 1, backgroundColor: colors.canvas }}
        contentContainerStyle={{ padding: space.page, paddingTop: insets.top + space.xl, paddingBottom: insets.bottom + space.xxxl, gap: space.xl }}
      >
        <View style={{ alignSelf: 'flex-start', backgroundColor: colors.brandGoldSoft, borderRadius: radius.button, padding: space.md }}>
          <Icon name="science" size={28} color={colors.onBrandGold} />
        </View>
        <T variant="display" accessibilityRole="header">
          Before you start: synthetic data only
        </T>
        {POINTS.map((p) => (
          <View key={p.icon} style={{ flexDirection: 'row', gap: space.md, alignItems: 'flex-start' }}>
            <Icon name={p.icon} color={colors.brandPrimary} />
            <T style={{ flex: 1 }}>{p.text}</T>
          </View>
        ))}
        <Button label="I'll use synthetic data" icon="check" onPress={agree} />
      </ScrollView>
    </Modal>
  );
}
