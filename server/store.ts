import { readFile, mkdir, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import type { State, AuditEvent } from '../shared/model.ts';
import { clone, Problem, validateChain } from './domain.ts';
import { seed } from './seed.ts';
export interface Store {
  load(): Promise<State>;
  commit(next: State, expectedRevision: number, event: AuditEvent): Promise<State>;
}
export class DemoStore implements Store {
  private tail: Promise<unknown> = Promise.resolve();
  constructor(private filename = path.resolve('.local/demo-registry.json')) {}
  async load(): Promise<State> {
    try {
      const state = JSON.parse(await readFile(this.filename, 'utf8')) as State;
      if (!validateChain(state.audit)) throw new Error('Invalid audit chain');
      return state;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === 'ENOENT') return seed();
      throw e;
    }
  }
  async commit(next: State, expectedRevision: number, event: AuditEvent): Promise<State> {
    const task = this.tail.then(async () => {
      const current = await this.load();
      if (current.revision !== expectedRevision)
        throw new Problem(409, 'REVISION_CONFLICT', 'The registry changed. Reload before saving.');
      if (
        event.revision !== expectedRevision + 1 ||
        event.previousHash !== (current.audit.at(-1)?.entryHash ?? 'GENESIS')
      )
        throw new Problem(409, 'AUDIT_CONFLICT', 'Audit publication is inconsistent.');
      const result = {
        ...clone(next),
        revision: expectedRevision + 1,
        audit: [...current.audit, event],
      };
      await mkdir(path.dirname(this.filename), { recursive: true });
      const temp = this.filename + '.' + randomUUID() + '.tmp';
      await writeFile(temp, JSON.stringify(result), { mode: 0o600 });
      await rename(temp, this.filename);
      return result;
    });
    this.tail = task.catch(() => {});
    return task;
  }
}
export class MemoryStore implements Store {
  constructor(public state: State) {}
  async load() {
    return clone(this.state);
  }
  async commit(next: State, expected: number, event: AuditEvent) {
    if (this.state.revision !== expected)
      throw new Problem(409, 'REVISION_CONFLICT', 'Registry changed.');
    this.state = { ...clone(next), revision: expected + 1, audit: [...this.state.audit, event] };
    return this.load();
  }
}
