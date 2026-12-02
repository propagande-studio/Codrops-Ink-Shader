export const colors = {
    black: "#000000",
    white: "#ffffff",
    primary: "#1617DF",
} as const satisfies Record<string, string>;

export const withAlpha = (color: Color, alpha: number) => {
    return `${color}${Math.round(alpha * 255)
        .toString(16)
        .padStart(2, "0")}`;
};

export type Color = keyof typeof colors;
export type ColorValues = (typeof colors)[Color];

export const scss =
    Object.entries(colors)
        .map(([k, v]) => `$${k}: ${v};`)
        .join("\n") + "\n";
