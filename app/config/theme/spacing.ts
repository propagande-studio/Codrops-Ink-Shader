// Figma SPACINGS collection;
// https://www.figma.com/design/{project-specific-url}
// Values are design pixels; SCSS uses the site's 10px reference rem scale.
export const paddingsAndMargins = {
    0: 0,
    2: 2,
    4: 4,
    8: 8,
    12: 12,
    16: 16,
    24: 24,
    32: 32,
    40: 40,
    48: 48,
    64: 64,
    80: 80,
    96: 96,
    120: 120,
    160: 160,
    232: 232,
} as const satisfies Record<number, number>;

export const spacings = {
    xs: 12,
    s: 24,
    m: 40,
    l: 60,
    xl: 80,
    xxl: 232,
} as const satisfies Record<string, number>;

export const gridSpacing = {
    "margin-side": 20,
} as const satisfies Record<string, number>;

export type PaddingAndMargin = keyof typeof paddingsAndMargins;
export type Spacing = keyof typeof spacings;
export type GridSpacing = keyof typeof gridSpacing;

export const scss =
    [
        ...Object.entries(paddingsAndMargins).map(([key, value]) => `$spacing-${key}: ${value / 10}rem;`),
        ...Object.entries(spacings).map(([key, value]) => `$spacing-${key}: ${value / 10}rem;`),
        ...Object.entries(gridSpacing).map(([key, value]) => `$grid-${key}: ${value / 10}rem;`),
    ].join("\n") + "\n";
