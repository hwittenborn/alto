/** Whether `version` ("0.14.0") is newer than `current`. Anything else than three numbers never is. */
export function isNewer(version: string, current: string): boolean {
  const parse = (text: string) => /^(\d+)\.(\d+)\.(\d+)$/.exec(text)?.slice(1).map(Number);
  const a = parse(version);
  const b = parse(current);
  if (!a || !b) return false;
  const i = a.findIndex((part, index) => part !== b[index]);
  return i !== -1 && a[i]! > b[i]!;
}
