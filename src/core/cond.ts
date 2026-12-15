// The condition vocabulary shared by every system that gates something (scene options, trait reveals,
// region links, points of interest). Evaluation lives in systems/scene/conditions.ts.
export type Cond =
  | { tag: string } // a hidden capability from traits, conditions, equipment or relics
  | { trait: string }
  | { condition: string } // an injury or temporary state
  | { item: string } // carried or equipped
  | { flag: string; min?: number; max?: number } // run-level flag (default: >= 1)
  | { var: string; min?: number; max?: number } // encounter-level variable (default: >= 1)
  | { world: string } // a persistent world change has been recorded
  | { not: Cond }
  | { any: Cond[] };
