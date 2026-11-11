export const present = (_: object, value: unknown) => value !== undefined;
export const trimmed = ({ value }: { value: unknown }) =>
  typeof value === 'string' ? value.trim() : value;
export const plain = /^(?:\P{Cc}|[\n\r\t])*$/u;
