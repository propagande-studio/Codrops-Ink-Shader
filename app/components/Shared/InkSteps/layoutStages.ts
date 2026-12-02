export type Placement = { column: number; row: number };

/** `horizontal`: the stages flow left to right, a placement's column is its x. `vertical`: top to bottom, its column is its y. */
export type Direction = "horizontal" | "vertical";

export type Layout = {
    direction: Direction;
    /** Vertical: the room under each tile for its label, that a link goes straight down through before it bends. */
    labelSpace: number;
    width: number;
    height: number;
    tiles: { id: string; column: number; row: number; x: number; y: number }[];
    links: { from: string; to: string; x1: number; y1: number; x2: number; y2: number }[];
};

type Options = {
    tileWidth: number;
    tileHeight: number;
    gapX: number;
    gapY: number;
    padding: number;
    direction?: Direction;
    /** Vertical only: room under each tile for its label (see `Layout`). */
    labelSpace?: number;
};

/**
 * A tile of `area` square pixels with the aspect ratio of `view`: a miniature of the screen, whatever its shape (wide on a
 * desktop, tall on a phone), at about the same size.
 */
export function tileSize(view: { width: number; height: number }, area: number) {
    const aspect = view.width / view.height;
    return { width: Math.round(Math.sqrt(area * aspect)), height: Math.round(Math.sqrt(area / aspect)) };
}

/**
 * Stages as the graph shows them: those that are not a detail, each linked to the visible stages it comes from, going
 * through the details left out. Several paths to the same stage count once.
 */
export function visibleStages<S extends { id: string; inputs: string[]; detail: boolean }>(stages: S[]): S[] {
    const byId = new Map(stages.map((stage) => [stage.id, stage]));
    const visibleInputs = (id: string, seen = new Set<string>()): string[] =>
        byId.get(id)!.inputs.flatMap((input) => {
            const stage = byId.get(input);
            if (!stage) throw new Error(`Stage "${id}" has an unknown input "${input}".`);
            if (seen.has(input)) return [];
            seen.add(input);
            return stage.detail ? visibleInputs(input, seen) : [input];
        });

    return stages.filter((stage) => !stage.detail).map((stage) => ({ ...stage, inputs: [...new Set(visibleInputs(stage.id))] }));
}

/**
 * Puts each stage at its cell of a grid (`placements`, by id): stages on the same row are aligned, so a link between them
 * is straight. In the `vertical` direction the grid is transposed: a placement's column goes down, its row across, and the
 * links join the bottom of a tile to the top of the next. Throws when a stage has no place, when a place
 * is unknown, or when two stages share one.
 */
export function layoutStages(
    stages: { id: string; inputs: string[] }[],
    placements: Record<string, Placement>,
    { tileWidth, tileHeight, gapX, gapY, padding, direction = "horizontal", labelSpace = 0 }: Options,
): Layout {
    const ids = new Set(stages.map((stage) => stage.id));
    for (const id of Object.keys(placements)) {
        if (!ids.has(id)) throw new Error(`Placement for unknown stage "${id}".`);
    }

    const cells = new Map<string, string>();
    const tiles: Layout["tiles"] = stages.map(({ id }) => {
        const place = placements[id];
        if (!place) throw new Error(`Stage "${id}" has no placement.`);
        const cell = `${place.column}:${place.row}`;
        if (cells.has(cell)) throw new Error(`Stages "${cells.get(cell)}" and "${id}" share the cell ${cell}.`);
        cells.set(cell, id);
        const [across, down] = direction === "horizontal" ? [place.column, place.row] : [place.row, place.column];
        return { id, ...place, x: padding + across * (tileWidth + gapX), y: padding + down * (tileHeight + gapY) };
    });

    const placed = new Map(tiles.map((tile) => [tile.id, tile]));
    const links: Layout["links"] = stages.flatMap((stage) =>
        stage.inputs.map((input) => {
            const from = placed.get(input);
            const to = placed.get(stage.id)!;
            if (!from) throw new Error(`Stage "${stage.id}" has an input "${input}" that is not in the graph.`);
            return direction === "horizontal"
                ? { from: input, to: stage.id, x1: from.x + tileWidth, y1: from.y + tileHeight / 2, x2: to.x, y2: to.y + tileHeight / 2 }
                : { from: input, to: stage.id, x1: from.x + tileWidth / 2, y1: from.y + tileHeight, x2: to.x + tileWidth / 2, y2: to.y };
        }),
    );

    const columns = Math.max(...tiles.map((tile) => tile.column)) + 1;
    const rows = Math.max(...tiles.map((tile) => tile.row)) + 1;
    const [across, down] = direction === "horizontal" ? [columns, rows] : [rows, columns];
    return {
        direction,
        labelSpace,
        width: padding * 2 + across * tileWidth + (across - 1) * gapX,
        height: padding * 2 + down * tileHeight + (down - 1) * gapY,
        tiles,
        links,
    };
}
