// Mirrors the bot panel's event contract (window CustomEvents).
export type MapMode = 'vector' | 'graph';
export interface MapModeDetail { mode: MapMode }
export interface MapQueryStart { mode: MapMode; phase: 'start' }
export interface MapQueryDone {
  mode: MapMode;
  phase: 'done';
  query: string;
  queryPoint?: [number, number, number];
  hits: { id: string; score: number }[];
  edges?: { from: string; rel: string; to: string; hop?: number }[];
}
export type MapQueryDetail = MapQueryStart | MapQueryDone;
export interface MapSelectDetail { id: string }
