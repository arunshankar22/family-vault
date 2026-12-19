/**
 * Opens an outside-family link in the browser. The page gets a sealed package from
 * the server and opens it with the key after # in the link, which browsers never send
 * to the server. Everything is drawn with textContent, never as HTML.
 * Bundled by `npm run build:viewer` into src/http/link-viewer.generated.ts.
 */
import { VaultCrypto, createNobleSodium, fromBase64, type LinkPackage } from '@familyvault/crypto';

const root = document.getElementById('app')!;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls?: string, text?: string): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  return e;
}

function fail(title: string, body: string) {
  root.replaceChildren();
  const card = el('section', 'card');
  card.append(el('h1', '', title), el('p', 'muted', body));
  root.append(card);
}

function formatDate(iso: string) {
  return new Date(iso).toLocaleString(undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' });
}

async function main() {
  const id = location.pathname.split('/').filter(Boolean).pop() ?? '';
  const key = new URLSearchParams(location.hash.slice(1)).get('k');
  if (!key) return fail('This link is incomplete', 'Ask the sender to share the whole link again.');

  const res = await fetch(`/public/links/${encodeURIComponent(id)}`, { cache: 'no-store' });
  if (!res.ok) return fail('This link has expired or was turned off', 'Ask the sender for a new link if you still need this record.');
  const body = (await res.json()) as { package: { nonce: string; ciphertext: string }; expiresAt: string };

  let pkg: LinkPackage;
  try {
    const vc = new VaultCrypto(createNobleSodium((n) => crypto.getRandomValues(new Uint8Array(n))));
    pkg = vc.decryptLinkPackage<LinkPackage>(body.package, fromBase64(key), id);
  } catch {
    return fail('This link could not be opened', 'Part of the link may be missing. Ask the sender to share it again.');
  }

  root.replaceChildren();
  const head = el('section', 'card');
  head.append(
    el('p', 'eyebrow', `${pkg.category} · shared by ${pkg.sharedBy}`),
    el('h1', '', pkg.title),
    el('p', 'muted', `Read-only. This link stops working on ${formatDate(body.expiresAt)}.`),
  );
  if (pkg.message) head.append(el('blockquote', 'note', pkg.message));
  root.append(head);

  for (const section of pkg.sections) {
    if (!section.rows.length) continue;
    const card = el('section', 'card');
    if (section.heading) card.append(el('h2', '', section.heading));
    const dl = el('dl');
    for (const row of section.rows) dl.append(el('dt', '', row.label), el('dd', '', row.value));
    card.append(dl);
    root.append(card);
  }

  if (pkg.files.length) {
    const card = el('section', 'card');
    card.append(el('h2', '', 'Documents'));
    for (const f of pkg.files) {
      const blob = new Blob([fromBase64(f.data) as BlobPart], { type: f.mime });
      const url = URL.createObjectURL(blob);
      if (f.mime.startsWith('image/')) {
        const img = el('img', 'preview');
        img.src = url;
        img.alt = f.name;
        card.append(img);
      }
      const a = el('a', 'button', `Download ${f.name}`);
      a.href = url;
      a.download = f.name;
      card.append(a);
    }
    root.append(card);
  }
}

main().catch(() => fail('Something went wrong', 'Please try again in a moment.'));
