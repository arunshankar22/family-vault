import { router } from 'expo-router';
import { AskCountries } from '../features/ask-countries';

/** Change the other countries someone has ties to, from Settings. */
export default function Countries() {
  return <AskCountries onDone={() => router.back()} />;
}
