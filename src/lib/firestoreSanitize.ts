function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') {
    return false;
  }

  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

/**
 * Drops `undefined`, which Firestore rejects. Class instances such as serverTimestamp(),
 * increment() and Timestamp must pass through untouched or they are saved as plain maps.
 */
export function sanitizeForFirestore(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sanitizeForFirestore).filter((item) => item !== undefined);
  }

  if (!isPlainObject(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value)
      .map(([key, item]) => [key, sanitizeForFirestore(item)] as const)
      .filter(([, item]) => item !== undefined)
  );
}
