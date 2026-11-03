// @vitest-environment node
import { describe, expect, it } from "vitest";
import { createSignedSessionCookie } from "../lib/session-cookie.mjs";

function issue(codec) {
  let cookie = "";
  const session = codec.issue({ setHeader(name, value) { if (name === "set-cookie") cookie = value; } });
  return { session, cookie: cookie.split(";")[0] };
}

describe("052 · 共享签名会话 Cookie", () => {
  it("相同 secret 的实例认出同一个用户与会话", () => {
    const a = createSignedSessionCookie({ secret: "shared-session-secret-052" });
    const b = createSignedSessionCookie({ secret: "shared-session-secret-052" });
    const { session, cookie } = issue(a);
    expect(b.read(cookie)).toEqual(session);
  });

  it("不同 secret、篡改签名或过期都会拒绝", () => {
    const codec = createSignedSessionCookie({ secret: "shared-session-secret-052" });
    const { cookie } = issue(codec);
    const other = createSignedSessionCookie({ secret: "different-session-secret-052" });
    expect(other.read(cookie)).toBeNull();
    expect(codec.read(`${cookie}tampered`)).toBeNull();

    let clock = 1_000;
    const expiring = createSignedSessionCookie({ secret: "shared-session-secret-052", now: () => clock, ttlMs: 100 });
    const issued = issue(expiring);
    clock = 1_100;
    expect(expiring.read(issued.cookie)).toBeNull();
  });
});
