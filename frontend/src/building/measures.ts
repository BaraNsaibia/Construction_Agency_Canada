// Heights of the two houses in the scroll story, in metres. Kept apart from their models, so the home page needs no 3D code.
export const SLAB = 0.4;
/** Hillcrest: ground floor, upper floor and attic. Level 3 is the roof. */
export const ROOF = 3;
export const FLOORS_AT = [0.6, 3.7, 6.62, 7.3] as const;
/** Finished floor of a level. */
export const floorY = (level: number) => FLOORS_AT[Math.min(ROOF, Math.max(0, level))];
/** Lakeside, whose floors can be opened one by one. Level 2 is the roof. */
export const LAKE_ROOF = 2;
export const LAKE_FLOORS = [0.55, 3.75, 6.95] as const;
/** Gap that opens between levels when a house is taken apart. */
export const EXPLODE_GAP = 1.9;
