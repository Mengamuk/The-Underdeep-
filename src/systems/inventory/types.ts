export type EquipSlot = 'hand' | 'body' | 'head' | 'light' | 'charm';
export const EQUIP_SLOTS: readonly EquipSlot[] = ['hand', 'body', 'head', 'light', 'charm'];

export type ItemCategory = 'weapon' | 'tool' | 'garment' | 'light' | 'consumable' | 'material' | 'relic' | 'curio';

/** What a relic does to the item it is fitted to. All of it is hidden from the player. */
export interface RelicEffect {
  grants: string[];
  suppresses?: string[];
  drawbacks?: string[];
  /** Slots of items it can be fitted to. Any, when omitted. */
  fits?: EquipSlot[];
}

export interface ItemDef {
  id: string;
  name: string;
  description: string;
  category: ItemCategory;
  /** Where it is worn or held. Items without a slot are carried. */
  slot?: EquipSlot;
  /** Hidden capabilities. */
  tags: string[];
  /** When the tags apply. Default: equipped for slotted items, carried for everything else. */
  activeWhen?: 'equipped' | 'carried';
  /** How many relics can be fitted. */
  sockets?: number;
  /** Present on items that are themselves relics. */
  relic?: RelicEffect;
}
export type ItemDefs = Record<string, ItemDef>;

export interface ItemInstance {
  itemId: string;
  quantity: number;
  /** Item ids of relics fitted to this instance. */
  mods?: string[];
}

export interface ItemCost {
  item: string;
  qty: number;
}

/** What a person has on them. Characters extend this; the Refuge storage is a plain ItemInstance[]. */
export interface Loadout {
  equipment: Partial<Record<EquipSlot, ItemInstance>>;
  inventory: ItemInstance[];
}
