export type Speaker = "n" | "q";
export interface Beat {
  id: number; speaker: Speaker; line: string; shot: string; gesture: string; reaction: string;
  space: number; start: number; end: number;
}
export interface Sprite {
  x: number; y: number; w: number; h: number; url: string;
}
export interface Film {
  roleAtlas?:string; rehearsal?:{seconds:number[];audio:string}; assets: Record<string, Sprite>; beats: Beat[]; audio: string; cost: string;
}
export type Point = {x: number; y: number};
