export interface DelegationCredentialView {
  credentialId: string;
  delegationId: string;
  sessionId: string;
  agentId: string;
  userId: string;
  scope: string[];
  issuedAt: number;
  expiresAt: number;
  revokedAt?: number;
}

export interface IssuedDelegation extends DelegationCredentialView {
  token: string;
}

export interface DelegationStoreOptions {
  now?: () => number;
  ttlMs?: number;
  maxTtlMs?: number;
}

export interface SharedDelegationStoreOptions extends DelegationStoreOptions {
  filePath: string;
}

export declare class DelegationError extends Error {
  readonly code: string;
  readonly status: number;
}

export declare function createDelegationStore(options?: DelegationStoreOptions): {
  issue(input: {
    userId: string;
    agentId: string;
    scope: readonly string[];
    ttlMs?: number;
  }): IssuedDelegation;
  introspect(input: { token: string }): DelegationCredentialView;
  refresh(input: { token: string; userId: string }): IssuedDelegation;
  revoke(input: { token: string; userId: string }): DelegationCredentialView;
  size(): number;
};

export declare function createSharedDelegationStore(options: SharedDelegationStoreOptions): {
  issue(input: {
    userId: string;
    agentId: string;
    scope: readonly string[];
    ttlMs?: number;
  }): IssuedDelegation;
  introspect(input: { token: string }): DelegationCredentialView;
  refresh(input: { token: string; userId: string }): IssuedDelegation;
  revoke(input: { token: string; userId: string }): DelegationCredentialView;
  size(): number;
};
