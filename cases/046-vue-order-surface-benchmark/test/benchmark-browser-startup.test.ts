// @vitest-environment node
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDomBenchmarkHarness, runStartupPhase } from "../benchmark/harness/browser";

const mocks = vi.hoisted(() => ({
  createServer: vi.fn(),
  launch: vi.fn(),
}));
vi.mock("node:fs", async (importOriginal) => ({
  ...await importOriginal<typeof import("node:fs")>(),
  existsSync: () => true,
}));
vi.mock("vite", () => ({ createServer: mocks.createServer }));
vi.mock("playwright-core", () => ({ chromium: { launch: mocks.launch } }));

describe("case046 browser startup phases", () => {
  afterEach(() => vi.useRealTimers());

  it("returns a timely resource without disposing it", async () => {
    const close = vi.fn(async () => {});
    const resource = { close };
    await expect(runStartupPhase("test-create", 100, async () => resource, r => r.close())).resolves.toBe(resource);
    expect(close).not.toHaveBeenCalled();
  });

  it("rejects a timed-out phase and closes its late resource", async () => {
    vi.useFakeTimers();
    const close = vi.fn(async () => {});
    let resolve!: (resource: { close: typeof close }) => void;
    const pending = new Promise<{ close: typeof close }>(done => { resolve = done; });
    const result = runStartupPhase("test-create", 100, () => pending, r => r.close());
    const rejected = expect(result).rejects.toThrow(/test-create failed/);
    await vi.advanceTimersByTimeAsync(100);
    await rejected;
    resolve({ close });
    await vi.advanceTimersByTimeAsync(0);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("preserves the startup cause and does not dispose a missing resource", async () => {
    const cause = new Error("launch rejected");
    const close = vi.fn(async () => {});
    await expect(runStartupPhase("test-launch", 100, async () => { throw cause; }, close))
      .rejects.toMatchObject({ message: expect.stringContaining("test-launch failed"), cause });
    expect(close).not.toHaveBeenCalled();
  });
});

describe("case046 resource cleanup", () => {
  beforeEach(() => vi.resetAllMocks());
  afterEach(() => vi.useRealTimers());

  function serverFixture() {
    const server = {
      listen: vi.fn(async () => {}),
      close: vi.fn(async () => {}),
      httpServer: { address: () => ({ port: 12345 }) },
    };
    mocks.createServer.mockResolvedValue(server);
    return server;
  }

  it("closes Vite on launch failure and retains the phase error", async () => {
    const server = serverFixture();
    const error = new Error("Chrome startup failed");
    mocks.launch.mockRejectedValue(error);
    await expect(createDomBenchmarkHarness()).rejects.toMatchObject({
      message: expect.stringContaining("chrome-launch failed"),
      cause: error,
    });
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(mocks.launch).toHaveBeenCalledWith(expect.objectContaining({ timeout: 20_000 }));
  });

  it("closes Vite even when browser teardown fails", async () => {
    const server = serverFixture();
    const error = new Error("Chrome close failed");
    const close = vi.fn(async () => { throw error; });
    mocks.launch.mockResolvedValue({ close });
    const harness = await createDomBenchmarkHarness();
    expect(harness).not.toBeNull();
    await expect(harness!.close()).rejects.toBe(error);
    expect(close).toHaveBeenCalledTimes(1);
    expect(server.close).toHaveBeenCalledTimes(1);
  });

  it("releases a partially started server and closes a late listen result", async () => {
    vi.useFakeTimers();
    const server = serverFixture();
    let complete!: () => void;
    server.listen.mockImplementation(() => new Promise<void>(resolve => { complete = resolve; }));
    const setup = createDomBenchmarkHarness();
    const rejected = expect(setup).rejects.toThrow(/vite-listen failed/);
    await vi.advanceTimersByTimeAsync(10_000);
    await rejected;
    expect(server.close).toHaveBeenCalledTimes(1);
    expect(mocks.launch).not.toHaveBeenCalled();
    complete();
    await vi.advanceTimersByTimeAsync(0);
    expect(server.close).toHaveBeenCalledTimes(2);
  });
});
