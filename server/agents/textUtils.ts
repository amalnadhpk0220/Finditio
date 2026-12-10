const WORD_RE = /[\p{L}\p{N}_]+/gu;

export const STOP = new Set([
  'a', 'an', 'the', 'and', 'or', 'of', 'in', 'on', 'at', 'to', 'for', 'with', 'near', 'by', 'from',
  'is', 'are', 'was', 'were', 'it', 'its', 'this', 'that', 'my', 'i', 'me', 'we', 'has', 'have',
  'had', 'be', 'been', 'found', 'lost', 'item', 'one', 'some', 'very', 'there', 'their',
  'your', 'you', 'got', 'also', 'but', 'not', 'no', 'yes', 'any', 'all', 'can', 'will', 'inside',
  'small', 'big', 'large', 'left', 'right',
]);

export const SHADE_WORDS = new Set(['dark', 'light', 'deep', 'bright', 'pale', 'dull', 'navy', 'royal']);

export const COLOR_MAP: Record<string, string> = {
  navy: 'blue', azure: 'blue', cobalt: 'blue', sky: 'blue', indigo: 'blue', turquoise: 'blue', cyan: 'blue',
  maroon: 'red', burgundy: 'red', crimson: 'red', scarlet: 'red', pink: 'red',
  grey: 'gray', silver: 'gray', charcoal: 'gray', metallic: 'gray',
  beige: 'beige', tan: 'beige', khaki: 'beige', cream: 'beige', ivory: 'beige', brown: 'brown',
  violet: 'purple', lavender: 'purple', magenta: 'purple',
  gold: 'yellow', golden: 'yellow', mustard: 'yellow',
  olive: 'green', teal: 'green', lime: 'green',
};

export const COLORS = new Set([
  'red', 'blue', 'green', 'yellow', 'black', 'white', 'gray', 'brown', 'orange', 'purple', 'beige',
]);

const CATEGORY_GROUPS: string[][] = [
  ['bag', 'backpack', 'rucksack', 'handbag', 'satchel', 'tote', 'schoolbag', 'duffel', 'sling'],
  ['phone', 'smartphone', 'mobile', 'cellphone', 'iphone', 'android'],
  ['wallet', 'purse', 'cardholder', 'billfold'],
  ['key', 'keys', 'keychain', 'keyring', 'fob'],
  ['laptop', 'macbook', 'computer', 'chromebook'],
  ['headphones', 'headphone', 'earphones', 'earbuds', 'earbud', 'airpods', 'headset'],
  ['watch', 'smartwatch', 'wristwatch'],
  ['glasses', 'spectacles', 'eyeglasses', 'sunglasses'],
  ['bottle', 'flask', 'tumbler', 'thermos'],
  ['card', 'id', 'idcard', 'badge'],
  ['book', 'notebook', 'textbook', 'diary', 'journal'],
  ['jacket', 'coat', 'hoodie', 'sweater', 'jersey', 'sweatshirt'],
  ['umbrella'],
  ['charger', 'cable', 'adapter', 'powerbank'],
  ['calculator'],
];

export function stem(w: string): string {
  if (w.length > 3 && w.endsWith('s') && !w.endsWith('ss')) {
    return w.slice(0, -1);
  }
  return w;
}

export function tokens(text: unknown, minLen = 2): Set<string> {
  if (!text) return new Set();
  const out = new Set<string>();
  const matches = String(text).toLowerCase().match(WORD_RE) ?? [];
  for (const w of matches) {
    if (w.length < minLen || STOP.has(w)) continue;
    out.add(stem(w));
  }
  return out;
}

export function overlap(a: Set<string>, b: Set<string>): number | null {
  if (!a.size || !b.size) return null;
  let inter = 0;
  for (const item of a) {
    if (b.has(item)) inter += 1;
  }
  const unionSize = a.size + b.size - inter;
  const jac = inter / unionSize;
  const cont = inter / Math.min(a.size, b.size);
  return 0.5 * jac + 0.5 * cont;
}

export function baseColors(values: string[] | null | undefined): Set<string> {
  const out = new Set<string>();
  for (const v of values ?? []) {
    const words = String(v).toLowerCase().match(WORD_RE) ?? [];
    for (let w of words) {
      if (SHADE_WORDS.has(w) && w !== 'navy') continue;
      w = COLOR_MAP[w] ?? w;
      if (COLORS.has(w)) out.add(w);
    }
  }
  return out;
}

const GROUP_INDEX = new Map<string, number>();
CATEGORY_GROUPS.forEach((group, idx) => {
  for (const word of group) {
    GROUP_INDEX.set(stem(word), idx);
  }
});

function catGroups(text: unknown): Set<number> {
  const out = new Set<number>();
  for (const t of tokens(text)) {
    const grp = GROUP_INDEX.get(t);
    if (grp !== undefined) out.add(grp);
  }
  return out;
}

function isSubset(a: Set<string>, b: Set<string>): boolean {
  for (const item of a) {
    if (!b.has(item)) return false;
  }
  return true;
}

export function categorySimilarity(a: unknown, b: unknown): number | null {
  const ta = tokens(a);
  const tb = tokens(b);
  if (!ta.size || !tb.size) return null;

  if (ta.size === tb.size && isSubset(ta, tb)) return 1.0;

  const ga = catGroups(a);
  const gb = catGroups(b);
  for (const g of ga) {
    if (gb.has(g)) return 0.9;
  }

  if (isSubset(ta, tb) || isSubset(tb, ta)) return 0.6;
  for (const t of ta) {
    if (tb.has(t)) return 0.6;
  }
  return 0.0;
}
