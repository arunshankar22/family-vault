/** Removes anything in an error message or stack that could identify a person or unlock data. */
export function scrub(text: string, max = 1500): string {
  return text
    .replace(/#[^\s'"]*/g, '#[removed]') // keys in share links live after '#'
    .replace(/\?[^\s'"#]*/g, '?[removed]') // query strings
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[email]')
    .replace(/[A-Za-z0-9+/_=-]{32,}/g, '[long value]') // keys, tokens, ciphertext
    .replace(/\d[\d\s-]{4,}\d/g, '[number]') // account, card, phone and policy numbers
    .slice(0, max);
}
