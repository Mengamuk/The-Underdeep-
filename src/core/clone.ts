// A deep copy that also works in older phone browsers, which lack structuredClone.
// Game state is plain data (it is saved as JSON), so the fallback is exact for it.
export function clone<T>(value: T): T {
  const native = (globalThis as { structuredClone?: <V>(v: V) => V }).structuredClone;
  return typeof native === 'function' ? native(value) : (JSON.parse(JSON.stringify(value)) as T);
}
