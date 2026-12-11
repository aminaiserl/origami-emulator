import { buildBoat } from './models/boat';
import { buildCrane } from './models/crane';
import { buildPlane } from './models/plane';
import type { ColorId, ModelId, OrigamiModel, PaperFormat, SizeId } from './types';

export const MODEL_IDS: ModelId[] = ['crane', 'plane', 'boat'];
export const SIZE_IDS: SizeId[] = ['small', 'medium', 'large'];
export const COLOR_IDS: ColorId[] = ['red', 'blue', 'yellow', 'green'];

export interface ColorInfo {
  label: string;
  hex: string;
}

export const COLORS: Record<ColorId, ColorInfo> = {
  red: { label: 'Красный', hex: '#d62839' },
  blue: { label: 'Синий', hex: '#1f5fbf' },
  yellow: { label: 'Жёлтый', hex: '#f2c230' },
  green: { label: 'Зелёный', hex: '#2e9d57' },
};

export interface SizeInfo {
  label: string;
  /** World units per sheet unit. */
  scale: number;
  dimensions: Record<PaperFormat, string>;
}

export const SIZES: Record<SizeId, SizeInfo> = {
  small: { label: 'Маленький', scale: 0.8, dimensions: { square: '10 × 10 см', rect: 'A6, 10,5 × 14,8 см' } },
  medium: { label: 'Средний', scale: 1.05, dimensions: { square: '15 × 15 см', rect: 'A5, 14,8 × 21 см' } },
  large: { label: 'Большой', scale: 1.3, dimensions: { square: '20 × 20 см', rect: 'A4, 21 × 29,7 см' } },
};

export const FORMAT_LABEL: Record<PaperFormat, string> = {
  square: 'квадратный',
  rect: 'прямоугольный',
};

let cache: Record<ModelId, OrigamiModel> | null = null;

export function getModels(): Record<ModelId, OrigamiModel> {
  if (!cache) cache = { crane: buildCrane(), plane: buildPlane(), boat: buildBoat() };
  return cache;
}

export function getModel(id: ModelId): OrigamiModel {
  return getModels()[id];
}
