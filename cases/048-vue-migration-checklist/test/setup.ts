// Node 22 的未启用 localStorage 全局会盖住 jsdom 的实现；测试里补一个最小内存版。
function memoryStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length(): number {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (key: string) => map.get(key) ?? null,
    key: (index: number) => [...map.keys()][index] ?? null,
    removeItem: (key: string) => void map.delete(key),
    setItem: (key: string, value: string) => void map.set(key, String(value)),
  };
}

const descriptor = Object.getOwnPropertyDescriptor(globalThis, "localStorage");
const usable = descriptor !== undefined && descriptor.value !== null && typeof descriptor.value === "object";

if (!usable) {
  Object.defineProperty(globalThis, "localStorage", {
    value: memoryStorage(),
    configurable: true,
    writable: true,
  });
}
