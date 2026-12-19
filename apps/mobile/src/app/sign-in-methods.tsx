import type { SignInMethod } from '@familyvault/contract';
import { useCallback, useEffect, useState } from 'react';
import { Alert } from 'react-native';
import { Button, Card, ErrorText, Header, ListGroup, ListRow, Pill, Screen, T } from '../components/ui';
import { useSession } from '../lib/session';
import { NAMES, providersOnThisPhone, type Provider } from '../lib/social-sign-in';
import { serverAuth } from '../lib/api';
import { space } from '../theme/tokens';

const ICONS: Record<string, string> = { apple: 'phone-iphone', google: 'account-circle', microsoft: 'window', dev: 'badge' };
const nameOf = (p: string) => (p in NAMES ? NAMES[p as Provider] : p === 'dev' ? 'Test sign-in by name' : p);

/** Link Apple, Google and Microsoft to one account, so any of them opens the same vault. */
export default function SignInMethods() {
  const { signInMethods, addSignInMethod, removeSignInMethod, busy } = useSession();
  const [methods, setMethods] = useState<SignInMethod[] | null>(null);
  const [available, setAvailable] = useState<Provider[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setMethods(await signInMethods());
    } catch (e) {
      setError((e as Error).message);
    }
  }, [signInMethods]);

  useEffect(() => {
    void load();
    void (async () => {
      const [srv, phone] = await Promise.all([serverAuth().catch(() => null), providersOnThisPhone()]);
      setAvailable((['apple', 'google', 'microsoft'] as Provider[]).filter((p) => phone.includes(p) && (srv?.providers ?? []).includes(p)));
    })();
  }, [load]);

  const add = async (p: Provider) => {
    setError(null);
    try {
      if (await addSignInMethod(p)) await load();
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const remove = (p: string) =>
    Alert.alert(`Remove ${nameOf(p)}?`, `You won't be able to sign in with ${nameOf(p)} any more.`, [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Remove',
        style: 'destructive',
        onPress: async () => {
          try {
            await removeSignInMethod(p as Provider);
            await load();
          } catch (e) {
            setError((e as Error).message);
          }
        },
      },
    ]);

  const linked = new Set(methods?.map((m) => m.provider) ?? []);
  const toAdd = available.filter((p) => !linked.has(p));

  return (
    <Screen>
      <Header title="Sign-in methods" subtitle="Any of these opens the same account" />
      {methods ? (
        <ListGroup>
          {methods.map((m, i) => (
            <ListRow
              key={`${m.provider}-${i}`}
              icon={ICONS[m.provider] ?? 'login'}
              title={nameOf(m.provider)}
              subtitle={m.main ? 'The account was made with this' : 'Tap to remove'}
              right={m.main ? <Pill label="Main" tone="muted" /> : undefined}
              onPress={m.main ? undefined : () => remove(m.provider)}
            />
          ))}
        </ListGroup>
      ) : null}
      {toAdd.length ? (
        <Card style={{ gap: space.md }}>
          <T variant="title">Add another way to sign in</T>
          <T variant="body" muted>
            Useful when your Apple and Google accounts use the same email: link both, and either one opens your vault. We keep only
            an account number from each, never your email.
          </T>
          {toAdd.map((p) => (
            <Button key={p} label={`Add ${NAMES[p]}`} icon={ICONS[p]} variant="secondary" onPress={() => void add(p)} loading={busy} />
          ))}
        </Card>
      ) : null}
      <ErrorText error={error} />
    </Screen>
  );
}
