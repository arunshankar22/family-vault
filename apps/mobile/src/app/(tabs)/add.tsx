import { router } from 'expo-router';
import { View } from 'react-native';
import { Banner, Card, ListGroup, ListRow, Screen, T } from '../../components/ui';
import { useCountry } from '../../lib/country';
import { CATEGORIES } from '../../lib/model';
import { useSession } from '../../lib/session';
import { OwnVaultPrompt } from '../../features/own-vault-prompt';
import { space } from '../../theme/tokens';

export default function Add() {
  const { vault } = useSession();
  const { categoryExamples } = useCountry();
  if (vault?.role !== 'owner') {
    return (
      <Screen>
        <T variant="display" accessibilityRole="header">
          Add
        </T>
        <OwnVaultPrompt text="Records you add go into your own vault. You choose who sees them." />
      </Screen>
    );
  }
  return (
    <Screen>
      <View style={{ gap: space.sm }}>
        <T variant="display" accessibilityRole="header">
          Add to your vault
        </T>
        <T variant="bodyLarge" muted>
          One line is enough to start. You can add details later.
        </T>
      </View>
      <Banner tone="gold" icon="science" text="Test version: use synthetic data only. Real documents wait until our security review is done." />
      <ListGroup>
        <ListRow
          icon="document-scanner"
          title="Scan or choose a policy or certificate"
          subtitle="Reads the details on this phone and fills them in"
          onPress={() => router.push({ pathname: '/edit', params: { read: '1' } })}
        />
        <ListRow
          icon="badge"
          title="Personal document"
          subtitle="Passport, licence, certificates, resume"
          onPress={() => router.push('/add-document')}
        />
        <ListRow icon="flag" title="Emergency summary" subtitle="Who to call first" onPress={() => router.push('/summary')} />
      </ListGroup>
      <ListGroup>
        {CATEGORIES.map((c) => (
          <ListRow
            key={c.id}
            icon={c.icon}
            title={c.title}
            subtitle={categoryExamples[c.id]}
            onPress={() => (c.id === 'documents' ? router.push('/documents') : router.push({ pathname: '/edit', params: { category: c.id } }))}
          />
        ))}
      </ListGroup>
    </Screen>
  );
}
