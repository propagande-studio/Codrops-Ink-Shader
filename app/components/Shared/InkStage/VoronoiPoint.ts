import { Vector2 } from "three/webgpu";
import { P } from "@propagande/utils";
import { useFrame } from "@propagande/utils/voir";
import { Scoped } from "~/lib/Scoped";

export type VoronoiPointProps = {
    x: number;
    y: number;
    xAmplitude?: number;
    yAmplitude?: number;
    xF?: number;
    yF?: number;
    animated?: boolean;
};

/** A voronoi seed (uv space, y down), fixed or drifting around its origin on slow sines. `set` moves it to a new layout at once. */
export class VoronoiPoint extends Scoped<VoronoiPointProps> {
    declare position: Vector2;
    declare props: VoronoiPointProps;

    protected $setup() {
        this.props = { ...this.$props };
        this.position = new Vector2(this.props.x, this.props.y);

        useFrame(({ et }) => {
            const { x, y, xAmplitude = 0.2, yAmplitude = 0.2, xF = 0.2, yF = 0.2, animated = false } = this.props;
            if (!animated) return this.position.set(x, y);

            this.position.set(
                P.Lerp(x - xAmplitude, x + xAmplitude, Math.sin(et * xF) * 0.5 + 0.5),
                P.Lerp(y - yAmplitude, y + yAmplitude, Math.sin(et * yF) * 0.5 + 0.5),
            );
        });
    }

    set(props: VoronoiPointProps) {
        this.props = { ...props };
        this.position.set(props.x, props.y);
    }
}
