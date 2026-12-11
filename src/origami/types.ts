import type { Line, Vec2 } from './geometry';

export type ModelId = 'crane' | 'plane' | 'boat';
export type SizeId = 'small' | 'medium' | 'large';
export type ColorId = 'red' | 'blue' | 'yellow' | 'green';
export type PaperFormat = 'square' | 'rect';

/**
 * One flat convex piece of paper. `up` tells which side faces the viewer (+z):
 * true — the coloured side, false — the white side. `both` marks a stack whose two
 * outer faces are coloured (used for multi-layer flaps in key-frame shapes).
 */
export interface Facet {
  id: string;
  pts: Vec2[];
  layer: number;
  up: boolean;
  both?: boolean;
  group: string;
}

export interface PaperState {
  facets: Facet[];
  /** Crease lines (fold-and-unfold) drawn on top of the sheet. */
  creases: Line[];
}

export type FoldDir = 'valley' | 'mountain';

/** A rotation of part of the paper around a line lying in the paper plane. */
export interface Hinge {
  line: Line;
  /** A point strictly on the moving side, or 'all' to move every selected facet (turn over). */
  side: Vec2 | 'all';
  /** Only facets of these groups move (default: all groups). */
  groups?: string[];
  /** valley — the flap rises towards the viewer; mountain — goes behind. */
  dir: FoldDir;
  /** Rotation at the end of the step. Default π (flat fold). */
  maxAngle?: number;
  /** Group assigned to moved pieces in the resulting state. */
  setGroup?: string;
}

export type StepKind =
  | 'valley'
  | 'mountain'
  | 'crease'
  | 'turn'
  | 'squash'
  | 'petal'
  | 'reverse'
  | 'open';

export interface StepDef {
  title: string;
  instruction: string;
  /** How the user knows the fold is complete. */
  doneHint: string;
  kind: StepKind;
  hinges: Hinge[];
  /** Marked corner / edge point to take (sheet coordinates). */
  grab: Vec2;
  /** Where the grabbed point must be released. Default: grab mirrored across hinge 0. */
  target?: Vec2;
  /** Key-frame shape for complex folds (squash, petal, ...). Animated by hinges, then cross-faded. */
  result?: PaperState;
  /** Fold and unfold: geometry stays, a crease is added. */
  crease?: boolean;
}

export interface Piece extends Facet {
  /** Index of the hinge that moves this piece, -1 when static. */
  hinge: number;
  /** Layer of the piece at the end of the fold (valid for flat, non-morph folds). */
  endLayer: number;
}

export interface PreparedStep {
  index: number;
  def: StepDef;
  before: PaperState;
  pieces: Piece[];
  after: PaperState;
  grab: Vec2;
  target: Vec2;
  morph: boolean;
}

export interface OrigamiModel {
  id: ModelId;
  name: string;
  /** Accusative form for sentences: «складываем журавлика». */
  nameAcc: string;
  description: string;
  format: PaperFormat;
  initial: PaperState;
  steps: PreparedStep[];
  /** Rotation (radians, around the paper z axis) used to present the finished model upright. */
  displayRotZ: number;
}
