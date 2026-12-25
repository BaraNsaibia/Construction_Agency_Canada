import type { BuildingModel } from '../types.ts';
import { fieldstone } from './fieldstone.ts';
import { hillcrest } from './hillcrest.ts';
import { lakeside } from './lakeside.ts';
import { mapleRow } from './maple-row.ts';
import { orchard } from './orchard.ts';
import { summit } from './summit.ts';

export const MODELS = { hillcrest, lakeside, 'maple-row': mapleRow, fieldstone, orchard, summit } satisfies Record<string, () => BuildingModel>;

export type ModelId = keyof typeof MODELS;
