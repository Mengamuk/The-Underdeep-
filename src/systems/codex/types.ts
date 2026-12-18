export type CodexCategory = 'creature' | 'phenomenon' | 'technology' | 'place' | 'trait' | 'condition' | 'material';

export interface CodexDef {
  id: string;
  category: CodexCategory;
  title: string;
  note: string;
}
export type CodexDefs = Record<string, CodexDef>;
