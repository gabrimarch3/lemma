// Scena di ogni capitolo: dal tempo (e dalle battute della voce) allo stato dei due telefoni.
import type { Clock } from '../engine/clock.ts';
import type { Scene, SceneContext } from '../engine/types.ts';
import { arrivo, effetto, prima } from './part1.ts';
import { bloccato, forzatura, peek, ritorno, routine } from './part2.ts';

export type SceneFn = (c: Clock, ctx: SceneContext) => Scene;
export const SCENES: Record<string, SceneFn> = { prima, arrivo, effetto, peek, bloccato, ritorno, forzatura, routine };
