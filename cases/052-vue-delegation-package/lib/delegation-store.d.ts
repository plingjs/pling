import type {
  DelegationCredentialView,
  DelegationStore,
  IssuedDelegation,
} from "@plingjs/delegation";

export { DelegationError } from "@plingjs/delegation";
export type { DelegationCredentialView, IssuedDelegation } from "@plingjs/delegation";

export interface DelegationStoreOptions {
  now?: () => number;
  ttlMs?: number;
  maxTtlMs?: number;
}

export interface SharedDelegationStoreOptions extends DelegationStoreOptions {
  filePath: string;
}

export declare function createDelegationStore(options?: DelegationStoreOptions): DelegationStore & {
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

export declare function createSharedDelegationStore(options: SharedDelegationStoreOptions): DelegationStore & {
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
