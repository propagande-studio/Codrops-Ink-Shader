// Seeds of the voronoi in uv space (y down). Those with an amplitude drift slowly.
const SEEDS = [
    { x: 1.2, y: 0.4 },
    { x: 0.6, y: 1.3 },
    { x: 0.1, y: -0.1 },
    { x: 0.8, y: 0.25, xAmplitude: 0.3, xF: 0.2, yAmplitude: 0.05, yF: 0.1, animated: true },
    { x: 0.7, y: 1.9, xAmplitude: 0.3, xF: 0.2, yAmplitude: 0.1, yF: 0.05, animated: true },
    { x: -0.05, y: 3.2 },
    { x: 1.2, y: 3.4 },
];

/**
 * The shader loops over a fixed number of seeds (changing it would rebuild the shader), so a variant with fewer points parks
 * the others far away: their distance is above the start value of the search, they never are one of the two closest.
 */
export const MAX_POINTS = 12;
export const PARKED = { x: 100, y: 100 };

export const POINTS = [...SEEDS, ...Array.from({ length: MAX_POINTS - SEEDS.length }, () => PARKED)];
