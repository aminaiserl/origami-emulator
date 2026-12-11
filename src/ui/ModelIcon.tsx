import type { ModelId } from '../origami/types';

/** Small schematic pictograms of the three models. */
export function ModelIcon({ id }: { id: ModelId }) {
  return (
    <svg className="model-icon" viewBox="0 0 64 48" aria-hidden="true">
      {id === 'crane' && (
        <g fill="currentColor">
          <path d="M32 30 22 10 30 28Z" opacity="0.65" />
          <path d="M32 30 42 8 34 29Z" />
          <path d="M30 32 8 14 6 18 12 18 28 34Z" />
          <path d="M34 32 56 16 38 35Z" opacity="0.8" />
          <path d="M26 34h12l-6 6Z" opacity="0.6" />
        </g>
      )}
      {id === 'plane' && (
        <g fill="currentColor">
          <path d="M4 24 60 10 26 28Z" />
          <path d="M26 28 60 10 34 38Z" opacity="0.65" />
        </g>
      )}
      {id === 'boat' && (
        <g fill="currentColor">
          <path d="M6 30h52l-10 12H16Z" />
          <path d="M22 30 32 8l10 22Z" opacity="0.7" />
        </g>
      )}
    </svg>
  );
}
