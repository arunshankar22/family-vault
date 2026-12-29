/**
 * Plain-English answers to the questions testers asked, grouped by topic.
 * Every answer must stay true of what is built today. When a feature changes, change its answer here.
 * The "privacy" topic is also shown on the How we protect you page.
 */

export interface HelpQuestion {
  q: string;
  a: string;
}

export interface HelpTopic {
  id: 'top' | 'about' | 'privacy' | 'access' | 'protect' | 'more';
  title: string;
  icon: string;
  questions: HelpQuestion[];
}

export const HELP_TOPICS: HelpTopic[] = [
  {
    id: 'top',
    title: 'Top questions',
    icon: 'star-outline',
    questions: [
      {
        q: 'How secure is it?',
        a: 'Your vault is end-to-end encrypted on your phone before it is uploaded. Only you and your nominated contacts hold the keys, never us. If our servers were ever breached, attackers would get only encrypted data they can’t read.',
      },
      {
        q: 'How does it work?',
        a: 'Add your records and documents, and they are encrypted on your phone. Invite the family you trust. Day to day they see only what you choose. In an emergency they request more, provide proof and wait a set time, which you can cancel.',
      },
      {
        q: 'Why should I use it?',
        a: 'So your family isn’t left guessing at the worst possible time. They get a clear list of what you have, where it is and who to call, without seeing your private details before they need them.',
      },
    ],
  },
  {
    id: 'about',
    title: 'What FamilyVault is',
    icon: 'info-outline',
    questions: [
      {
        q: 'What is FamilyVault?',
        a: 'A secure place for what your family would need if something happened to you: bank and super accounts, insurance, property, bills, ID, your will and key contacts. You decide who sees what, and when.',
      },
      {
        q: 'Who is it for?',
        a: 'Anyone who looks after the family’s money, paperwork or accounts. It also suits parents setting things up for their kids, and families caring for ageing parents.',
      },
      {
        q: 'When should I start?',
        a: 'Now, while you’re well. Start with the essentials, such as your main bank, super and insurance, and add more over time.',
      },
      {
        q: 'How does my family get in if something happens to me?',
        a: 'Only people you’ve invited can ask. For sensitive records they provide proof, such as a death certificate, then wait a set time. If you’re fine, you can cancel.',
      },
      {
        q: 'Is it “set and forget”?',
        a: 'Mostly. Update it when something changes, such as a new bank or policy. Your phone reminds you before documents, insurance, car registration and bills you’ve dated fall due, and optional check-ins alert your family if you stop responding.',
      },
    ],
  },
  {
    id: 'privacy',
    title: 'Privacy and security',
    icon: 'lock',
    questions: [
      {
        q: 'What does “end-to-end encryption” mean?',
        a: 'Your information is encrypted on your phone and can only be decrypted on your phone and the phones of the family you choose. It stays encrypted everywhere in between, including on our servers.',
      },
      {
        q: 'You say even you can’t see what’s in my vault. What does that mean?',
        a: 'We use zero-knowledge encryption. We store your encrypted data but never your passphrase or keys, so neither we nor our staff can read it. Even titles and categories are encrypted.',
      },
      {
        q: 'What if FamilyVault is breached?',
        a: 'Attackers would get only encrypted data. The keys are never on our servers, so they couldn’t read it.',
      },
      {
        q: 'Is my information stored in the cloud?',
        a: 'Yes, but only in encrypted form, so it survives a lost phone and can reach your family. The test version uses a server in Singapore, so please use synthetic data only. We plan to keep real data in Australia.',
      },
      {
        q: 'What can FamilyVault see?',
        a: 'Only that you have an account, when the app is opened and which screens are used, so we can fix problems. Never what you write or upload, and never your email.',
      },
      {
        q: 'Could anyone force you to hand my vault over?',
        a: 'We could only hand over encrypted data, which can’t be read without your keys.',
      },
      {
        q: 'Why don’t you use blockchain or other new technology?',
        a: 'Blockchain is designed to make records public and permanent, which is the opposite of what a private vault needs. We use proven, independently reviewed encryption, plus post-quantum protection for the future.',
      },
    ],
  },
  {
    id: 'access',
    title: 'Losing your phone or passphrase',
    icon: 'phonelink-lock',
    questions: [
      {
        q: 'What if I lose my phone or it breaks?',
        a: 'Nothing is lost. Install FamilyVault on a new phone, sign in and use your recovery kit.',
      },
      {
        q: 'What if I forget my passphrase?',
        a: 'Use your recovery kit. We can’t reset it because we never have it. That’s what keeps everyone else out.',
      },
      {
        q: 'What if I lose my passphrase and my recovery kit?',
        a: 'Then no one, including us, can open your vault. Keep your recovery kit somewhere safe, with a second copy in another place.',
      },
      {
        q: 'What if my phone is flat, or I have no internet?',
        a: 'You need an internet connection to open your vault, as nothing is stored unencrypted on your phone. For anything you might need offline, such as travel insurance, save a PDF of that record beforehand (open the record, tap Share, then Download PDF).',
      },
      {
        q: 'Where can I keep a backup?',
        a: 'Your encrypted vault is already backed up on our servers. You only need to back up your recovery kit: on paper with your will, or with someone you trust. PDFs and printouts aren’t encrypted, so store them carefully.',
      },
      {
        q: 'How do I make sure I never get locked out?',
        a: 'Keep your recovery kit in two safe places, turn on Face ID or fingerprint, and choose a passphrase you’ll remember.',
      },
    ],
  },
  {
    id: 'protect',
    title: 'Protecting your information',
    icon: 'shield',
    questions: [
      {
        q: 'What can I do to keep my vault safe?',
        a: 'Use a long passphrase you don’t use anywhere else, turn on Face ID or fingerprint, keep a screen lock on your phone, store your recovery kit away from your phone, and only invite people you trust.',
      },
      {
        q: 'What if someone picks up my phone?',
        a: 'The vault locks as soon as you leave the app. They’d still need your passphrase, Face ID or fingerprint to open it.',
      },
      {
        q: 'Should I save passwords in FamilyVault?',
        a: 'You can, but for bank accounts it’s usually better to record where the account is and who to call. After a death, banks have their own process, and family generally shouldn’t log in as the person who died.',
      },
      {
        q: 'Are there any risks in using it?',
        a: 'Three: if you lose both your passphrase and recovery kit, the vault can’t be opened; anyone you share with can read what you shared; and PDFs or printouts aren’t encrypted.',
      },
    ],
  },
  {
    id: 'more',
    title: 'Updates and getting started',
    icon: 'system-update',
    questions: [
      {
        q: 'How does the app get updated?',
        a: 'Through the App Store or Google Play, like any app. Small fixes can also arrive automatically when you open it. Updates never decrypt or change your records.',
      },
      {
        q: 'What should I know before I subscribe?',
        a: 'FamilyVault is free during testing, and subscriptions aren’t available yet. Before relying on it, save your recovery kit, invite at least one person you trust, and remember that no one, including us, can get you back in without your passphrase or recovery kit.',
      },
    ],
  },
];

export const helpTopic = (id: HelpTopic['id']) => HELP_TOPICS.find((t) => t.id === id)!;
