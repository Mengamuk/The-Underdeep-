import type { CombatEngine } from './types.js';

/** Engines are registered, not imported, so combat stays replaceable and testable. */
export class CombatRegistry {
  private readonly engines = new Map<string, CombatEngine>();

  register(engine: CombatEngine): this {
    if (this.engines.has(engine.id)) throw new Error(`Combat engine "${engine.id}" is already registered.`);
    this.engines.set(engine.id, engine);
    return this;
  }

  get(id: string): CombatEngine | undefined {
    return this.engines.get(id);
  }

  ids(): string[] {
    return [...this.engines.keys()];
  }
}
