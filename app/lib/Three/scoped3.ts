import { scoped, type Constructor, type ScopedClass, type ScopedForwardClass, type ScopedPropsClass } from "../Scoped";
import { threeAdapter } from "./threeAdapter";

/*
 * Making a three.js class scoped: three ways, depending on what the host's constructor needs. In all of them the class has
 * a `$setup()` (no parameter), runs in a scope, is attached to its nearest `Object3D` ancestor and disposed with it
 * (`threeAdapter`), and nothing else is added to the host.
 *
 * | Variant                                          | `new X(...)` takes       | The host is built with | `this.$props` |
 * |--------------------------------------------------|--------------------------|------------------------|---------------|
 * | `scoped3(Mesh)<Props>`                           | your props (`Props`)     | no argument            | `Props`       |
 * | `scoped3.forward(OrbitControls)`                 | the host's own arguments | those same arguments   | `{}`          |
 * | `scoped3.hostArgs(WebGPURenderer)<Props>(build)` | your props (`Props`)     | `build(props)`         | `Props`       |
 *
 * - `scoped3(Base)<Props>`: the usual case. Most three classes work without constructor arguments and are configured
 *   afterwards (`this.geometry = ...`, `this.material = ...`, `this.colorNode = ...`): do it in `$setup` from `this.$props`.
 *   `class Disc extends scoped3(Mesh)<{ radius: number }> { $setup() { this.geometry = new CircleGeometry(this.$props.radius) } }`
 *   then `new Disc({ radius: 10 })`.
 * - `scoped3.forward(Base)`: the host needs arguments at construction and your class takes exactly those, nothing more
 *   (controls take a camera and an element; a geometry its dimensions). The types come from three, nothing to write.
 *   `class Orbit extends scoped3.forward(OrbitControls) { $setup() { this.enableDamping = true } }`
 *   then `new Orbit(camera, canvas)`.
 * - `scoped3.hostArgs(Base)<Props>(build)`: the host needs arguments at construction, but your class takes other inputs.
 *   `build` turns your props into the host's arguments; it gets `props` typed by `Props`, and its result is checked
 *   against the host constructor. The renderer: its options (`antialias`, `alpha`) are fixed at construction, while the
 *   class takes the element to render into.
 *   `class R extends scoped3.hostArgs(WebGPURenderer)<{ parent: Ref }>(() => [{ antialias: true }]) { $setup() {...} }`
 *   then `new R({ parent })`.
 *
 * Choose by asking: can the host be configured after construction? Then `scoped3`. If not: do my inputs equal its
 * constructor arguments? Then `forward`, else `hostArgs`.
 */

const cache = new WeakMap<Constructor, unknown>();
const forwardCache = new WeakMap<Constructor, unknown>();

/**
 * Makes a three.js class scoped. Use it when the class can be configured after it is built, which is most of them
 * (`Mesh`, `Group`, `Line`, materials...).
 *
 * The three object is built with no argument; your class receives props (typed by the generic) and sets it up in
 * `$setup`, reading `this.$props`.
 *
 * @example
 * class Disc extends scoped3(Mesh)<{ radius: number }> {
 *     protected $setup() {
 *         this.geometry = new CircleGeometry(this.$props.radius);
 *     }
 * }
 * new Disc({ radius: 10 });
 *
 * When the three class needs arguments to be built (it cannot be configured afterwards), use instead:
 * - `scoped3.forward(Base)` if your class takes exactly those arguments: controls (`new Orbit(camera, canvas)`), a
 *   geometry with its dimensions (`new Sphere(10, 24, 16)`).
 * - `scoped3.hostArgs(Base)<Props>(build)` if your class takes something else and builds those arguments from its props:
 *   a renderer whose options are fixed at construction but which takes the element to render into.
 */
export function scoped3<B extends Constructor>(Base: B): ScopedClass<InstanceType<B>> {
    let Scoped = cache.get(Base) as ScopedClass<InstanceType<B>> | undefined;
    if (!Scoped) cache.set(Base, (Scoped = scoped(Base, threeAdapter)));
    return Scoped;
}

/**
 * Makes a three.js class scoped, keeping its own constructor. Use it when the class needs arguments to be built
 * (controls, geometries...) and you pass exactly those.
 *
 * `new` takes the same arguments as the three class (typed by three, nothing to write) and hands them over. There are
 * no props.
 *
 * @example
 * class Orbit extends scoped3.forward(OrbitControls) {
 *     protected $setup() {
 *         this.enableDamping = true;
 *     }
 * }
 * new Orbit(camera, canvas); // same arguments as `new OrbitControls(camera, canvas)`
 */
scoped3.forward = function <B extends Constructor>(Base: B): ScopedForwardClass<InstanceType<B>, ConstructorParameters<B>> {
    type Forward = ScopedForwardClass<InstanceType<B>, ConstructorParameters<B>>;
    let Scoped = forwardCache.get(Base) as Forward | undefined;
    if (!Scoped) forwardCache.set(Base, (Scoped = scoped(Base, threeAdapter, (...args: unknown[]) => args, "forward") as unknown as Forward));
    return Scoped;
};

/**
 * Makes a three.js class scoped when it needs arguments to be built, but your class takes something else.
 *
 * `new` takes your props (typed by the generic); `build` turns them into the arguments of the three class. `build` gets
 * typed props and its result is checked against the three constructor.
 *
 * @example
 * // The renderer's options are fixed at construction, while the class takes the element to render into.
 * class Renderer extends scoped3.hostArgs(WebGPURenderer)<{ parent: Ref<HTMLElement | null> }>(() => [{ antialias: true }]) {
 *     protected $setup() {
 *         // this.$props.parent
 *     }
 * }
 * new Renderer({ parent });
 */
scoped3.hostArgs = function <B extends Constructor>(Base: B) {
    return <P extends object>(build: (props: P) => ConstructorParameters<B>): ScopedPropsClass<InstanceType<B>, P> =>
        scoped(Base, threeAdapter, build as unknown as (props: object) => unknown[]) as unknown as ScopedPropsClass<InstanceType<B>, P>;
};
