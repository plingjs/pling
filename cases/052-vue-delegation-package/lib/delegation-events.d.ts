export interface DelegationInvalidationEvent {
  type: "credential_revoked";
  reason: "revoked" | "rotated";
  at: number;
  credentialId: string;
  delegationId: string;
  sessionId: string;
  userId: string;
  agentId: string;
  replacedBy?: string;
}

export declare function createDelegationEventHub(): {
  subscribe(userId: string, listener: (event: DelegationInvalidationEvent) => void): () => void;
  publish(event: DelegationInvalidationEvent): void;
  close(): void;
  size(): number;
};

export interface SharedFileDelegationEventBusOptions {
  filePath: string;
  pollMs?: number;
  now?: () => number;
}

export declare function createSharedFileDelegationEventBus(
  options: SharedFileDelegationEventBusOptions,
): {
  subscribe(userId: string, listener: (event: DelegationInvalidationEvent) => void): () => void;
  publish(event: DelegationInvalidationEvent): void;
  close(): void;
  size(): number;
  filePath: string;
};
