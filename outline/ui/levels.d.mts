// What levels.mjs gives, for what is checked outside the page's own project (the tests).
type Colours = Record<string, string | boolean>;
export function levels(colours: Colours, dark?: boolean): Colours;
export function inMode(colours: Colours, dark: boolean): Colours;
export function complete(colours: Colours): Colours;
export function toCss(colours: Record<string, string>): string;
export function lowestContrast(colours: Colours): { ratio: number; text: string; on: string };
export function contrast(a: string, b: string): number;
export function oklab(colour: string): number[];
export function fromOklab(l: number, a: number, b: number): string;
