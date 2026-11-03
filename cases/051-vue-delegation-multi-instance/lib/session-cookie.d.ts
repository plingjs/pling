export interface SignedSessionView {
  userId: string;
  expiresAt: number;
}

export interface SignedSessionCookieOptions {
  secret: string;
  now?: () => number;
  ttlMs?: number;
  cookieName?: string;
  secure?: boolean;
}

export declare function createSignedSessionCookie(options: SignedSessionCookieOptions): {
  read(cookieHeader: string | undefined): SignedSessionView | null;
  ensure(
    req: { headers: { cookie?: string } },
    res: { setHeader(name: string, value: string): void },
  ): SignedSessionView;
  issue(res: { setHeader(name: string, value: string): void }): SignedSessionView;
  cookieName: string;
};
