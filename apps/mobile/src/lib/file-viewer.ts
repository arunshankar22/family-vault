import { toBase64 } from '@familyvault/crypto';
import { PDFJS_SCRIPTS } from './pdfjs.generated';

/** What the in-app viewer can show. Everything else can still be shared to another app. */
export type PreviewKind = 'pdf' | 'image' | null;

export function previewKind(mime: string, name = ''): PreviewKind {
  const m = mime.toLowerCase();
  if (m === 'application/pdf' || /\.pdf$/i.test(name)) return 'pdf';
  if (/^image\/(jpe?g|png|gif|webp|heic|heif|bmp)$/.test(m)) return 'image';
  return null;
}

/** Messages the viewer page sends back to the app. */
export type ViewerMessage = { type: 'ready'; pages?: number } | { type: 'error'; reason: 'password' | 'broken' | 'other'; message: string };

/**
 * A self-contained page for the WebView. The decrypted bytes go in as text and stay in memory:
 * nothing is written to disk and the page cannot load anything from the internet.
 */
export function viewerHtml(kind: Exclude<PreviewKind, null>, mime: string, bytes: Uint8Array, colors: { canvas: string; ink: string; muted: string }): string {
  const data = JSON.stringify(toBase64(bytes)); // base64url: only letters, digits, - and _
  const head = `<!doctype html><html><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, minimum-scale=1, maximum-scale=6, user-scalable=yes">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data: blob:; worker-src blob:; connect-src data: blob:">
<style>
  html,body{margin:0;padding:0;background:${colors.canvas};color:${colors.ink};font:15px -apple-system,system-ui,Roboto,sans-serif}
  #pages{display:flex;flex-direction:column;align-items:center;gap:12px;padding:12px 8px 32px}
  .page{background:#fff;box-shadow:0 1px 4px rgba(0,0,0,.18);border-radius:2px;position:relative}
  .page canvas{display:block;width:100%;height:100%}
  .img{display:flex;min-height:100vh;align-items:center;justify-content:center}
  .img img{max-width:100%;height:auto;display:block}
  .note{padding:40px 24px;text-align:center;color:${colors.muted}}
</style></head><body>`;
  const shared = `<script>
  const send = (m) => window.ReactNativeWebView && window.ReactNativeWebView.postMessage(JSON.stringify(m));
  function bytesFrom(b64url){
    const b64 = b64url.replace(/-/g,'+').replace(/_/g,'/') + '==='.slice((b64url.length + 3) % 4);
    const bin = atob(b64); const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  </script>`;

  if (kind === 'image') {
    return `${head}${shared}<div class="img"><img id="img" alt=""></div><script>
  const img = document.getElementById('img');
  const raw = ${data};
  img.onload = () => send({ type: 'ready' });
  img.onerror = () => send({ type: 'error', reason: 'broken', message: 'This picture could not be shown.' });
  img.src = 'data:${mime.replace(/[^a-z0-9/.+-]/gi, '')};base64,' + raw.replace(/-/g,'+').replace(/_/g,'/') + '==='.slice((raw.length + 3) % 4);
  </script></body></html>`;
  }

  return `${head}${shared}<div id="pages"></div>${PDFJS_SCRIPTS}<script type="module">
  const lib = globalThis.pdfjsLib;
  const holder = document.getElementById('pages');
  try {
    const pdf = await lib.getDocument({ data: bytesFrom(${data}), isEvalSupported: false, useSystemFonts: true, enableXfa: false, stopAtErrors: false }).promise;
    const width = Math.min(window.innerWidth - 16, 900);
    const dpr = window.devicePixelRatio || 1;
    const pages = [];
    for (let n = 1; n <= pdf.numPages; n++) {
      const page = await pdf.getPage(n);
      const base = page.getViewport({ scale: 1 });
      const fit = width / base.width;
      const box = document.createElement('div');
      box.className = 'page';
      box.style.width = width + 'px';
      box.style.height = Math.round(base.height * fit) + 'px';
      holder.appendChild(box);
      pages.push({ page, box, fit, done: false });
    }
    send({ type: 'ready', pages: pdf.numPages });
    // Draw pages as they come into view, sharp enough to zoom in, without running out of memory.
    const draw = async (p) => {
      if (p.done) return; p.done = true;
      const sharp = Math.min(dpr * 2, 4096 / (p.page.getViewport({ scale: p.fit }).width), Math.sqrt(16e6 / (p.box.offsetWidth * p.box.offsetHeight)));
      const vp = p.page.getViewport({ scale: p.fit * sharp });
      const canvas = document.createElement('canvas');
      canvas.width = Math.floor(vp.width); canvas.height = Math.floor(vp.height);
      p.box.appendChild(canvas);
      await p.page.render({ canvas, canvasContext: canvas.getContext('2d'), viewport: vp }).promise;
    };
    const seen = new IntersectionObserver((items) => {
      for (const it of items) if (it.isIntersecting) draw(pages.find((p) => p.box === it.target)).catch(() => {});
    }, { rootMargin: '100% 0px' });
    pages.forEach((p) => seen.observe(p.box));
  } catch (e) {
    const password = e && e.name === 'PasswordException';
    holder.innerHTML = '<div class="note">' + (password ? 'This PDF has its own password, so it cannot be shown here. Use Share to open it in another app.' : 'This PDF could not be shown here. Use Share to open it in another app.') + '</div>';
    send({ type: 'error', reason: password ? 'password' : 'broken', message: String(e && e.message || e) });
  }
  </script></body></html>`;
}
