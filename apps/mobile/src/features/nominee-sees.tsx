import { View } from 'react-native';
import { Choice, ListGroup, ListRow, SectionTitle } from '../components/ui';
import { space } from '../theme/tokens';

/** What a nominee can see and when, with the one choice the holder makes per person. */
export function NomineeSees({ steps, onChange }: { steps: boolean; onChange: (v: boolean) => void }) {
  return (
    <View style={{ gap: space.md }}>
      <SectionTitle title="What they can see" />
      <ListGroup>
        <ListRow icon="visibility" title="As soon as they join" subtitle={'Only what you set to "Share now"'} />
        <ListRow icon="lock" title="After an emergency is confirmed" subtitle="All your other records. You can stop any request." />
      </ListGroup>
      <Choice
        kind="checkbox"
        title="Include sign-in and transfer steps"
        subtitle="They see these only after an emergency. Untick this if they don't need them."
        selected={steps}
        onPress={() => onChange(!steps)}
      />
    </View>
  );
}
