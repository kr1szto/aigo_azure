import type { State, AuditEvent } from '../shared/model.ts';

/** Persistence contract for the authoritative Dataverse implementation. */
export interface Store {
  load(): Promise<State>;
  commit(next: State, expectedRevision: number, event: AuditEvent): Promise<State>;
}
