/** Calls save only for a finite value that differs from the persisted source. */
export const saveFiniteStyle = (
  rawValue: string,
  currentValue: number,
  save: (value: number) => void
): void => {
  const value = Number(rawValue);
  if (Number.isFinite(value) && value !== currentValue) save(value);
};

/** The image focal point is a normalized proportion, not a freeform number. */
export const saveBoundedStyle = (
  rawValue: string,
  currentValue: number,
  save: (value: number) => void
): void => {
  const value = Number(rawValue);
  if (Number.isFinite(value) && value >= 0 && value <= 1 && value !== currentValue) save(value);
};
