// Dove si ferma lo spettatore nella forzatura: cercato sulla copia vera intorno ai valori di data/example.ts.
import { forceMissFor, forceStopFor } from '../engine/spec.ts';
import type { SceneContext } from '../engine/types.ts';

export const PRED: Record<string, string> = { it: 'Sole', en: 'impact' };
export const STOP = (ctx: SceneContext) => forceStopFor(ctx.article(), ctx.ex.forceWords, ctx.ex.forceStop, PRED[ctx.lang]);
export const MISS = (ctx: SceneContext) => forceMissFor(ctx.article(), ctx.ex.forceWords, ctx.ex.forceMiss);
