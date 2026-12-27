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
        a: 'FamilyVault uses end-to-end, zero-knowledge encryption. Everything is encrypted on your phone before it is uploaded, and only you and the family you choose hold the keys. We never hold them, so even if our servers were breached, your vault would remain unreadable. We use widely reviewed encryption standards, plus post-quantum protection for keys shared with family. No system is immune to attack, so FamilyVault is designed so that a breach of our servers exposes only encrypted data.',
      },
      {
        q: 'How does it work?',
        a: 'You add records and documents on your phone, and they are encrypted there before they are saved. You invite the family members you trust. Day to day they see only what you choose. In an emergency they ask for more, show proof, and wait a set time, which you can cancel if you are fine.',
      },
      {
        q: 'Why should I use it?',
        a: 'So the people you love are not left guessing at the hardest time. FamilyVault gives them a clear list of what exists, where it is, and who to call first, without giving anyone your private details before they need them.',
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
        a: 'One safe place for the things your family would need if you were suddenly not around: bank and super accounts, insurance, property, bills, IDs, wills, and who to call. You choose who in your family can see it, and when.',
      },
      {
        q: 'Who is it for?',
        a: 'Anyone who keeps track of the family’s money, papers and accounts, so the rest of the family would be left guessing without them. It also suits parents setting things up for their children, and families looking after ageing parents.',
      },
      {
        q: 'When should I start?',
        a: 'Now, while you are well. It works best when it is ready long before anyone needs it. Start with a few important things, such as your main bank, super and insurance, and add more over time.',
      },
      {
        q: 'How does my family get in if something happens to me?',
        a: 'Only people you invited can ask. For sensitive records they send proof, such as a death certificate, and then wait. If you are fine, you can cancel their request during that wait.',
      },
      {
        q: 'Is it “set and forget”?',
        a: 'Mostly, but not completely. Once it is set up, update it when something changes, like a new bank or a new policy. The app reminds you before a saved document expires. You can also turn on regular check-ins: if you stop answering them, your family is alerted.',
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
        a: 'Your information is encrypted on your phone and can only be decrypted on the phones of you and the family you choose. It stays encrypted the whole way in between, including on our servers. Think of it as a safe that only you and your family hold keys to.',
      },
      {
        q: 'You say even you can’t see what’s in my vault. What does that mean?',
        a: 'FamilyVault is built on a zero-knowledge model. We store your encrypted data, but never your passphrase or encryption keys, which stay on your phone. To us, our staff and any attacker, your vault is unreadable. Titles and categories are encrypted too, so we cannot even tell what kind of records you keep.',
      },
      {
        q: 'What if FamilyVault is breached?',
        a: 'An attacker would find only encrypted data they cannot read, because the encryption keys are never on our servers.',
      },
      {
        q: 'Is my information stored in the cloud?',
        a: 'Yes, but only in encrypted form. That is how it stays safe if you lose your phone, and how your family can receive it. The test version uses a server in Singapore, so please use synthetic data only. We plan to keep real data in Australia.',
      },
      {
        q: 'What can FamilyVault see?',
        a: 'That you have an account, when the app is opened, and which screens are used, so we can fix problems. We never see what you write or upload, or your email.',
      },
      {
        q: 'Could anyone force you to hand my vault over?',
        a: 'Even if we were legally required to, we could only hand over encrypted data, which cannot be read without your keys.',
      },
      {
        q: 'Why don’t you use blockchain or other new technology?',
        a: 'Blockchain is built to share records publicly and keep them forever, which is the opposite of what a private family vault needs. It would also make it impossible to delete something. We use proven, widely reviewed encryption instead, plus post-quantum protection built for the future.',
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
        a: 'Your vault is not lost. Install FamilyVault on another phone, sign in, and use your recovery kit. Everything comes back just as it was.',
      },
      {
        q: 'What if I forget my passphrase?',
        a: 'Use your recovery kit. We can’t reset it for you, because we never had it. That is the trade-off of zero-knowledge security: nobody else can get in either.',
      },
      {
        q: 'What if I lose my passphrase and my recovery kit?',
        a: 'Then nobody, including us, can open your vault again. This is the one real risk of a vault that only you can open. Keep your recovery kit somewhere safe, and keep a second copy in another place.',
      },
      {
        q: 'What if my phone is flat, or I have no internet?',
        a: 'FamilyVault needs the internet to open your vault, and it never stores your vault unencrypted on the phone. When you are offline or your phone is flat, you can use another phone with your recovery kit once you are back online. For something you may need anywhere, such as your insurance details on a trip, make a PDF of that record before you go (open the record, tap Share, then Download PDF).',
      },
      {
        q: 'Where can I keep a backup?',
        a: 'Your encrypted vault is already backed up on our servers, so a lost phone loses nothing. What you must back up yourself is your recovery kit: on paper with your will, or with someone you trust. You can also make a PDF of a single record, but a PDF or printout is not encrypted, so store it as carefully as the original paper.',
      },
      {
        q: 'How do I make sure I never get locked out?',
        a: 'Keep your recovery kit in two safe places. Turn on Face ID or fingerprint so you rarely have to type your passphrase. Choose a passphrase you will remember, and open the app now and then so it stays familiar.',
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
        a: 'Use a long passphrase that you don’t use anywhere else. Turn on Face ID or fingerprint. Keep a screen lock on your phone. Store your recovery kit away from your phone. Only invite people you truly trust, and check who you have invited from time to time.',
      },
      {
        q: 'What if someone picks up my phone?',
        a: 'The vault locks automatically as soon as you leave the app. Anyone holding your phone would still need your passphrase, Face ID or fingerprint to open it.',
      },
      {
        q: 'Should I save passwords in FamilyVault?',
        a: 'You can, but for bank accounts it is usually better to save where the account is and who to call. After a death, banks have their own process and families usually should not sign in as the person who died.',
      },
      {
        q: 'Are there any risks in using it?',
        a: 'Three to know about. If you lose both your passphrase and your recovery kit, the vault can’t be opened. Anyone you give access to can read what you shared, so choose carefully. And a PDF or printout you make is not encrypted.',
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
        a: 'Like any other app, through the App Store or Google Play. Small fixes can also arrive on their own when you open the app. Updates never decrypt or change your records.',
      },
      {
        q: 'What should I know before I subscribe?',
        a: 'FamilyVault is free while it is being tested, and you can’t subscribe yet. Before you rely on any vault app, check three things: you have saved your recovery kit, you have invited at least one person you trust, and you know that nobody, including us, can get you back in without your passphrase or recovery kit.',
      },
    ],
  },
];

export const helpTopic = (id: HelpTopic['id']) => HELP_TOPICS.find((t) => t.id === id)!;
