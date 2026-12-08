// Event contract between the ask-me panel and the 3D map. The panel dispatches
// `map:mode`, `map:query` and `map:clear`; the map dispatches `map:select`.
// Import the types and helpers from here; do not redefine them.

export type Mode = 'vector' | 'graph';
export type Vec3 = [number, number, number];

export interface MapModeDetail { mode: Mode }
export interface MapQueryStartDetail { mode: Mode; phase: 'start' }
export interface MapQueryDoneDetail {
  mode: Mode;
  phase: 'done';
  query: string;
  /** Weighted average of the hit nodes' layout positions, slightly offset so it never sits on a node. */
  queryPoint: Vec3;
  /** Node and entity ids with a 0..1 relevance score (graph mode includes the expanded neighbours, decayed by hop). */
  hits: { id: string; score: number }[];
  /** Graph mode only (empty in vector mode): the edges walked, with the hop at which each was reached (1 or 2). */
  edges: { from: string; rel: string; to: string; hop: number }[];
}
export type MapQueryDetail = MapQueryStartDetail | MapQueryDoneDetail;
export interface MapSelectDetail { id: string }

declare global {
  interface WindowEventMap {
    'map:mode': CustomEvent<MapModeDetail>;
    'map:query': CustomEvent<MapQueryDetail>;
    'map:clear': CustomEvent<void>;
    'map:select': CustomEvent<MapSelectDetail>;
  }
}

export const emitMode = (mode: Mode) => window.dispatchEvent(new CustomEvent('map:mode', { detail: { mode } }));
export const emitQuery = (detail: MapQueryDetail) => window.dispatchEvent(new CustomEvent('map:query', { detail }));
export const emitClear = () => window.dispatchEvent(new CustomEvent('map:clear'));
export const emitSelect = (id: string) => window.dispatchEvent(new CustomEvent('map:select', { detail: { id } }));
