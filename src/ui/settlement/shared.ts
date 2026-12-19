import type { Ctx } from '../context.js';

export const costText = (ctx: Ctx, cost: { item: string; qty: number }[]): string => (cost.length ? cost.map((c) => `${c.qty} ${ctx.content.items[c.item]?.name.toLowerCase() ?? c.item}`).join(', ') : 'nothing');

