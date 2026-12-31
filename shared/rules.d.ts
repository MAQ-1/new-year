export type Saved = { planetSeed: string; drawingData: number[][]; planetConfig: { portrait: boolean }; worldVersion: number }
export type Words = { senderName: string; receiverName: string; message: string }
export type Field = keyof Words
export type Left = { senderName: string; message: string }
export const VERSION: number
export const LIMITS: { name: number; message: number; strokes: number; points: number; body: number }
export const GRID: number
export const ID: RegExp
export function count(s: string): number
export function cleanName(v: unknown): string
export function cleanMessage(v: unknown): string
export function checkLetter(b: unknown): { ok: true; letter: Words } | { ok: false; fields: Partial<Record<Field, 'empty' | 'long'>> }
export function checkNote(b: unknown): { ok: true; note: Left } | { ok: false; fields: Partial<Record<keyof Left, 'empty' | 'long'>> }
export function checkWorld(b: unknown): Saved | null
