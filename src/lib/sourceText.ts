const EXCERPT_LENGTH = 1500;
const ITEM_SEARCH_LENGTH = 350;
const EXCERPT_GAP = '\n[...]\n';

/** Shortens long text by taking evenly spaced parts, so later pages are covered too. */
export function sampleText(text: string, limit: number) {
  const source = text.trim();

  if (source.length <= limit) {
    return source;
  }

  const count = Math.max(2, Math.floor(limit / EXCERPT_LENGTH));
  const length = Math.floor(limit / count) - EXCERPT_GAP.length;
  const step = (source.length - length) / (count - 1);

  return Array.from({ length: count }, (_, index) => {
    const start = Math.round(index * step);
    const excerpt = source.slice(start, start + length);

    return excerpt.slice(
      index === 0 ? 0 : findExcerptStart(excerpt),
      index === count - 1 ? undefined : findExcerptEnd(excerpt)
    );
  }).join(EXCERPT_GAP);
}

/** Starts at a numbered item when one is near, so a question keeps its choices. */
function findExcerptStart(excerpt: string) {
  const item = excerpt.slice(0, ITEM_SEARCH_LENGTH).match(/\n(?=\s*\d{1,3}[.)]\s)/);

  // Otherwise only drop the word that was cut in half.
  return item?.index !== undefined ? item.index + 1 : excerpt.search(/\s/) + 1;
}

/** Leaves out a numbered item that was just starting when the excerpt ran out. */
function findExcerptEnd(excerpt: string) {
  const offset = Math.max(0, excerpt.length - ITEM_SEARCH_LENGTH);
  const items = Array.from(excerpt.slice(offset).matchAll(/\n(?=\s*\d{1,3}[.)]\s)/g));
  const last = items.at(-1)?.index;

  return last !== undefined
    ? offset + last
    : Math.max(excerpt.search(/\s\S*$/), 0) || excerpt.length;
}

/** Joins sources within the limit. Short ones stay whole and long ones share what is left. */
export function combineSources(sources: { title: string; text: string }[], limit: number) {
  const entries = sources
    .filter((source) => source.text.trim())
    .map((source, index) => ({ heading: `SOURCE ${index + 1}: ${source.title}\n`, ...source }));
  const separator = '\n\n';
  let remaining =
    limit - entries.reduce((total, entry) => total + entry.heading.length + separator.length, 0);
  let left = entries.length;
  const texts = new Map<string, string>();

  for (const entry of [...entries].sort((a, b) => a.text.length - b.text.length)) {
    const text = sampleText(entry.text, Math.max(0, Math.floor(remaining / left)));
    texts.set(entry.heading, text);
    remaining -= text.length;
    left -= 1;
  }

  return entries.map((entry) => `${entry.heading}${texts.get(entry.heading)}`).join(separator);
}
