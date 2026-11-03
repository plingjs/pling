// Node 22+ 自带一个「未启用」的 localStorage 全局：没传 `--localstorage-file` 时它求值为 undefined，
// 并且会盖住 jsdom 提供的那个。于是 `localStorage` 在测试里变成 undefined —— 不是我们的代码有问题。
//
// 这里补一个最小的内存实现，让测试拿到真实的 Storage 语义。
// 用 getOwnPropertyDescriptor 判断（它不会触发 Node 那个 getter，免得刷一行 ExperimentalWarning）。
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
  Object.defineProperty(globalThis, "localStorage", { value: memoryStorage(), configurable: true, writable: true });
}

// 案例 021：业务走「假后端」（默认 400ms）。测试里默认调成 0 ——
// 0ms 时 `write()` 不 await，状态**同步**落地，于是从 020 复制过来的用例一行都不用改。
// 要验「慢后端 + 期望」的用例，自己在用例里 `setLatency(60)`（下一条用例会被这里重置）。
import { beforeEach } from "vitest";
import { setLatency } from "../src/api/backend";

beforeEach(() => {
  setLatency(0);
});
