export const breakpoints = {
    xs: 390,
    sm: 480,
    md: 768,
    lg: 1024,
    xlg: 1280,
    xl: 1440,
    xxl: 1680,
    "3xl": 1920,
    "4xl": 2560,
} as const satisfies Record<string, number>;

export const designSize = {
    mobile: breakpoints.xs,
    tablet: breakpoints.md,
    desktop: breakpoints.xl,
    "scaling-stop": breakpoints["3xl"],
} as const satisfies Record<string, number>;

export type Breakpoint = keyof typeof breakpoints;

const scssMap = (name: string, map: Record<string, number>) => `$${name}: (
${Object.entries(map)
    .map(([k, v]) => `    "${k}": ${v}px,`)
    .join("\n")}
);\n`;

const scssMapUnitless = (name: string, map: Record<string, number>) => `$${name}: (
${Object.entries(map)
    .map(([k, v]) => `    "${k}": ${v},`)
    .join("\n")}
);\n`;

export const scss = `${scssMap("breakpoints", breakpoints)}\n${scssMap("design-size", designSize)}\n${scssMapUnitless("design-unitless", designSize)}`;
