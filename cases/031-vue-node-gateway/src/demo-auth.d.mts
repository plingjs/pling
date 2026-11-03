export const SESSION_COOKIE: string;

export interface DemoAuthOptions {
  username: string;
  password: string;
  publicOrigin: string;
  secureCookie?: boolean;
  sessionTtlMs?: number;
  loginWindowMs?: number;
  maxLoginFailures?: number;
  now?: () => number;
}

export interface DemoAuth {
  origin: string;
  username: string;
  password: string;
  login(
    username: unknown,
    password: unknown,
    peer?: string,
  ): { ok: true; username: string; cookie: string } | { ok: false; status: number };
  logout(cookieHeader?: string): string;
  sessionFromCookie(cookieHeader?: string): { username: string } | null;
  authorize({ headers }: { headers: Headers }):
    | { ok: true; user: { id: string } }
    | { ok: false; status: number; message: string };
}

export function createDemoAuth(options: DemoAuthOptions): DemoAuth;
export function createDemoAuthHttpHandler(auth: DemoAuth): (
  req: unknown,
  res: unknown,
) => Promise<boolean>;
