// Source of truth for `app/assets/css/shared/_typography.scss` (generated, do not edit).

// Figma Typography collection:
// https://www.figma.com/design/{project-specific-url}
// Sizes are design pixels (SCSS uses the 10px reference rem scale), `letterSpacing` is a percentage of the font size.
// Each style becomes a `typo-{name}` mixin: base values apply on mobile, `desktop` overrides apply from the `lg` breakpoint.

export enum Font {
    Display = "display",
    Text = "text",
    Mono = "mono",
}

export const fonts = {
    [Font.Display]: ["Helvetica Now Display", "helvetica", "arial", "sans-serif"],
    [Font.Text]: ["Helvetica Now Text", "helvetica", "arial", "sans-serif"],
    [Font.Mono]: ["ui-monospace", "Menlo", "Consolas", "monospace"],
} as const satisfies Record<Font, readonly string[]>;

export type TypographyValues = {
    size: number;
    /** Unitless, relative to the font size. */
    lineHeight: number;
    /** Percentage of the font size, e.g. -4 → -0.04em. */
    letterSpacing?: number;
};

export type TypographyStyle = TypographyValues & {
    font: Font;
    weight: number;
    uppercase?: boolean;
    desktop?: Partial<TypographyValues>;
};

export const typography = {
    h1: {
        font: Font.Display,
        weight: 500,
        size: 32,
        lineHeight: 1,
        letterSpacing: -4,
        desktop: { size: 80, letterSpacing: -3 },
    },
    body: {
        font: Font.Display,
        weight: 400,
        size: 16,
        lineHeight: 1.2,
        letterSpacing: -5,
        desktop: { size: 20 },
    },
    // The demo interface (frame, labels, buttons), as in the Codrops demos.
    mono: {
        font: Font.Mono,
        weight: 400,
        size: 12,
        lineHeight: 1.4,
    },
    "mono-caps": {
        font: Font.Mono,
        weight: 400,
        size: 12,
        lineHeight: 1.4,
        letterSpacing: 20,
        uppercase: true,
    },
} as const satisfies Record<string, TypographyStyle>;

export type Typography = keyof typeof typography;

const rem = (px: number) => `${px / 10}rem`;
const em = (percent: number) => `${percent / 100}em`;
const family = (font: Font) => fonts[font].map((name) => (name.includes(" ") ? `"${name}"` : name)).join(", ");

const declarations = ({ font, weight, size, lineHeight, letterSpacing, uppercase }: TypographyStyle) =>
    [
        `font-family: $font-${font};`,
        `font-size: ${rem(size)};`,
        `font-weight: ${weight};`,
        `line-height: ${lineHeight};`,
        uppercase && "text-transform: uppercase;",
        letterSpacing !== undefined && `letter-spacing: ${em(letterSpacing)};`,
    ].filter(Boolean) as string[];

const desktopDeclarations = ({ size, lineHeight, letterSpacing }: Partial<TypographyValues>) =>
    [
        size !== undefined && `font-size: ${rem(size)};`,
        lineHeight !== undefined && `line-height: ${lineHeight};`,
        letterSpacing !== undefined && `letter-spacing: ${em(letterSpacing)};`,
    ].filter(Boolean) as string[];

const mixin = (name: string, style: TypographyStyle) => {
    const lines = declarations(style).map((line) => `    ${line}`);
    const desktop = style.desktop ? desktopDeclarations(style.desktop) : [];
    if (desktop.length) {
        lines.push("", "    @include layout-lg {", ...desktop.map((line) => `        ${line}`), "    }");
    }
    return `@mixin typo-${name} {\n${lines.join("\n")}\n}\n`;
};

export const scss =
    [
        '@use "./responsive" as *;\n',
        ...Object.keys(fonts).map((name) => `$font-${name}: ${family(name as Font)};`),
        `$typo-names: (${Object.keys(typography).join(", ")});\n`,
        ...Object.entries(typography as Record<string, TypographyStyle>).map(([name, style]) => mixin(name, style)),
    ].join("\n") + "\n";
