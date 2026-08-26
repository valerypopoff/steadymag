/**
 * Match editor letter shortcuts by either the character the active keyboard
 * layout produces or the physical Latin key. This keeps documented shortcuts
 * usable on non-Latin layouts without intercepting editable controls.
 */
export const matchesLetterShortcut = (
  event: Pick<KeyboardEvent, "code" | "key">,
  letter: string
): boolean => {
  const expected = letter.toLowerCase();
  return event.key.toLowerCase() === expected || event.code === `Key${expected.toUpperCase()}`;
};
