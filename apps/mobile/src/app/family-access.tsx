import { router } from 'expo-router';
import { FamilyAccess } from '../features/family-access';

/** Change when nominees can see records, for the whole vault. */
export default function FamilyAccessScreen() {
  return <FamilyAccess onDone={() => router.back()} />;
}
