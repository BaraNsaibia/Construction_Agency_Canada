export type Vec3 = [number, number, number];

export type MaterialName =
  // Walls and roofs
  | 'brick' | 'redBrick' | 'limestone' | 'fieldstone' | 'concrete' | 'siding' | 'charcoal' | 'cedar' | 'trim'
  | 'zinc' | 'seam' | 'slate' | 'shingle'
  // Timber frame
  | 'pine' | 'plywood'
  // Metals
  | 'bronze' | 'graphite' | 'steel'
  // Glass: clear with a real room behind it, clear guard, and panes with a painted-in room
  | 'glass' | 'rail' | 'pane'
  // Inside
  | 'plaster' | 'oak' | 'tile' | 'carpet' | 'linen' | 'wool' | 'walnut' | 'books' | 'lamp'
  // Ground and surroundings
  | 'paving' | 'asphalt' | 'gravel' | 'stone' | 'mulch' | 'grass' | 'water' | 'solar'
  | 'leaf' | 'birch' | 'needle' | 'shrub' | 'blade' | 'bloom' | 'bark' | 'birchBark'
  // Painted doors and shutters, and the crane
  | 'blue' | 'darkGlass' | 'rubber' | 'crane';

/**
 * Order of construction: foundations, structure, envelope, then what makes it lived in.
 * `city` is the garden and the street around it. `works` is the building site, present only while the frame goes up.
 */
export type Stage = 'base' | 'frame' | 'skin' | 'life' | 'city' | 'works';

export type Category =
  | 'foundation' | 'slab' | 'column' | 'core' | 'stair' | 'glazing' | 'fins' | 'balustrade'
  | 'solar' | 'walls' | 'roof' | 'structure' | 'fitout' | 'planting' | 'site'
  | 'beam' | 'plumbing' | 'electrical' | 'ventilation' | 'door' | 'other';

/** Flat board of any shape: its outline and holes in metres, and its thickness. */
export type Point = [number, number];
export interface Panel { points: Point[]; holes: Point[][]; depth: number }

export interface Part {
  geometry: string;
  material: MaterialName;
  stage: Stage;
  level: number;
  /** Floor height the part grows from while it is being placed. */
  floor: number;
  component: string;
  p: Vec3;
  s: Vec3;
  rx: number;
  ry: number;
  quaternion?: [number, number, number, number];
  /** Outward direction, for façade parts that slide into place. */
  nx: number;
  nz: number;
  order: number;
  /** Part of the crane that turns. */
  jib?: boolean;
  /** Casts no shadow: it may sink out of sight when it stands before the camera. */
  faint?: boolean;
  /** How the part appears in the line drawing. */
  line?: 'edges' | 'axis' | 'top' | 'none';
}

export interface Component { key: string; category: Category; level: number }

export interface View { azimuth: number; elevation: number; distance: number; height: number; /** Where the sun stands, when it should not follow the viewpoint. */ sun?: number }

export interface BuildingModel {
  id: string;
  parts: Part[];
  components: Component[];
  panels: Record<string, Panel>;
  /** Highest level index; parts are staggered against it. */
  levels: number;
  /** Level that is only a roof, if there is one. */
  roof?: number;
  /** Clear height above the finished building. */
  top: number;
  lamps: Vec3[];
  view: View;
  /** Street, trees and the crane. They set the scene but are not part of the building record. */
  scenery: Part[];
  /** Point the crane's jib turns around. */
  crane?: Vec3;
  /** Height of open water, which mirrors the scene. */
  water?: number;
  /** Enclosed footprints: centre x and z, half width, half depth, top, how fast the roof rises above it, and the lowest floor. At most four. */
  inside: [x: number, z: number, w: number, d: number, top: number, rise?: number, base?: number][];
  /** Floor heights and room width used to paint rooms behind opaque panes. */
  room: { base: number; height: number; width: number };
}
