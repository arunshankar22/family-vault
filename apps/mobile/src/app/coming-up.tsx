import { Card, Header, LockNote, Screen, T } from '../components/ui';
import { ComingUpList, useComingUp } from '../features/coming-up';

/** Everything that expires or is due soon, in every vault this person keeps. */
export default function ComingUp() {
  const items = useComingUp();
  return (
    <Screen>
      <Header title="Coming up" subtitle="The next 90 days" />
      {items.length ? (
        <ComingUpList items={items} />
      ) : (
        <Card muted>
          <T variant="body" muted>
            Nothing is due soon. Add a date to an insurance policy, bill, car registration or document and it shows here.
          </T>
        </Card>
      )}
      <LockNote text="Reminders are set on this phone. We can't read your dates, so on a new phone open FamilyVault once to turn them on." />
    </Screen>
  );
}
