import type { LinkPackage } from '@familyvault/crypto';
import { country } from './country';
import { categoryById, type Entry } from './model';
import { renewalLine, renewalOf } from './renewals';

/**
 * Turns records into plain sections for a link or a PDF. Runs on the phone only;
 * the result is sealed (link) or printed locally (PDF) before it goes anywhere.
 */
export function packageFor(entries: Entry[], sharedBy: string, files: LinkPackage['files']): LinkPackage {
  const record = entries.find((e) => e.content.kind === 'record');
  const sections: LinkPackage['sections'] = [];
  let title = 'Family record';
  let category = 'Record';

  for (const e of entries) {
    const c = e.content;
    if (c.kind === 'record') {
      title = c.title;
      category = categoryById(c.category).title;
      const renewal = c.expiresOn && c.category !== 'documents' ? renewalOf(c) : null;
      const rows = [
        ...(c.provider ? [{ label: 'Provider', value: c.provider }] : []),
        ...(c.summary ? [{ label: 'Summary', value: c.summary }] : []),
        ...(renewal ? [{ label: renewal.label, value: renewalLine(renewal) }] : []),
        ...c.fields.map((f) => ({ label: f.label, value: f.value })),
      ];
      sections.push({ rows });
      if (c.noteToFamily) sections.push({ heading: 'Note from the primary account holder', rows: [{ label: 'Note', value: c.noteToFamily }] });
      if (c.contacts?.length) {
        sections.push({
          heading: 'Who to contact',
          rows: c.contacts.map((p) => ({ label: `${p.name} · ${p.role}`, value: [p.phone, p.why].filter(Boolean).join(' · ') || '-' })),
        });
      }
    } else if (c.kind === 'access') {
      sections.push({ heading: 'How to sign in', rows: [...(c.signIn ? [{ label: 'Steps', value: c.signIn }] : []), ...(c.fields ?? [])] });
    } else if (c.kind === 'transfer') {
      sections.push({ heading: 'Take over or transfer', rows: c.steps.map((s, i) => ({ label: `Step ${i + 1}`, value: s })) });
    } else if (c.kind === 'summary') {
      title = record ? title : 'Emergency summary';
      category = record ? category : 'Start here';
      sections.push({
        heading: 'Call first',
        rows: c.callFirst.map((p) => ({ label: `${p.name} · ${p.role}`, value: p.phone ?? '-' })),
      });
      sections.push({ heading: 'First week', rows: c.firstWeek.map((s, i) => ({ label: `${i + 1}. ${s.title}`, value: s.detail ?? '' })) });
    }
  }
  return { v: 1, title, category, sharedBy, sections, files, createdAt: new Date().toISOString() };
}

const esc = (s: string) => s.replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[ch]!);

/** Printable HTML for expo-print. Images are embedded; other files are listed by name. */
export function pdfHtml(pkg: LinkPackage): string {
  const sections = pkg.sections
    .filter((s) => s.rows.length)
    .map(
      (s) => `<section>${s.heading ? `<h2>${esc(s.heading)}</h2>` : ''}<dl>${s.rows
        .map((r) => `<dt>${esc(r.label)}</dt><dd>${esc(r.value)}</dd>`)
        .join('')}</dl></section>`,
    )
    .join('');
  const files = pkg.files.length
    ? `<section><h2>Documents</h2>${pkg.files
        .map((f) =>
          /^image\/(png|jpe?g|gif|webp)$/.test(f.mime)
            ? `<figure><img src="data:${f.mime};base64,${toStdBase64(f.data)}"/><figcaption>${esc(f.name)}</figcaption></figure>`
            : `<p>Attached separately: ${esc(f.name)}</p>`,
        )
        .join('')}</section>`
    : '';
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><style>
body{font-family:-apple-system,Helvetica,Arial,sans-serif;color:#003D2B;margin:32px;font-size:13px;line-height:1.45}
header{border-bottom:2px solid #005B45;padding-bottom:12px;margin-bottom:16px}
.eyebrow{color:#005B45;font-weight:600;margin:0}h1{font-size:22px;margin:4px 0}h2{font-size:15px;margin:18px 0 6px}
dt{color:#4F655D;font-size:11px;margin-top:6px}dd{margin:0}img{max-width:100%;max-height:520px;border:1px solid #D5E6DF;border-radius:6px}
figure{margin:12px 0}figcaption{color:#4F655D;font-size:11px}footer{margin-top:24px;color:#4F655D;font-size:10px}
</style></head><body><header><p class="eyebrow">${esc(pkg.category)} · shared by ${esc(pkg.sharedBy)}</p><h1>${esc(pkg.title)}</h1>
${pkg.message ? `<p>${esc(pkg.message)}</p>` : ''}</header>${sections}${files}
<footer>Made on ${new Date(pkg.createdAt).toLocaleDateString(country().locale)} from FamilyVault. Keep this document somewhere safe.</footer></body></html>`;
}

function toStdBase64(b64url: string): string {
  const s = b64url.replace(/-/g, '+').replace(/_/g, '/');
  return s + '='.repeat((4 - (s.length % 4)) % 4);
}
