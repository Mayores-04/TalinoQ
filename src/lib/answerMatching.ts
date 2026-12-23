export function normalizeAnswer(value: string) {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Accepts the exact answer, the answer inside a longer sentence, or most of its key words. */
export function isSimilarAnswer(answer: string, expected: string) {
  const given = normalizeAnswer(answer);
  const target = normalizeAnswer(expected);

  if (!given || !target) {
    return false;
  }

  const compact = (value: string) => value.replace(/ /g, '');

  // "Lapu-Lapu" and "Lapulapu", or "photo synthesis", are the same answer, but "1.4" and "14" are not.
  const sameLetters = /\p{L}/u.test(target) && compact(given) === compact(target);

  if (given === target || sameLetters || ` ${given} `.includes(` ${target} `)) {
    return true;
  }

  const givenWords = new Set(given.split(' '));
  const keyWords = target.split(' ').filter((word) => word.length > 3);

  return (
    keyWords.length > 1 &&
    keyWords.filter((word) => givenWords.has(word)).length / keyWords.length >= 0.6
  );
}
