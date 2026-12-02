import { effectScope, getCurrentScope, onScopeDispose, type EffectScope, type InjectionKey } from "vue";

/**
 * Scoped lifecycle: a class whose `$setup()` runs inside its own effect scope, like `<script setup>` without a component.
 * Composables (`useFrame`, `useGSAPContext`, `useSafeClient`, `onScopeDispose`, `watch`...) can be used inside `$setup()`
 * and are all disposed when the instance is destroyed.
 *
 * Classes come from `scoped(Base, adapter)`: the host class (`Object`, three's `Mesh`...) is extended with a hidden core
 * stored under a symbol, so nothing of the lifecycle API can collide with the host's members. Everything is done through
 * the `S` helpers (`S.destroy(x)`, `S.add(parent, () => new Child())`...). `Scoped` is the plain version, with no host.
 *
 * - The scope is a child of the active one, so it is destroyed with its parent (a component on unmount, or the instance
 *   that created it). It throws without an active scope.
 * - Instances form a tree: one created during another one's `$setup()` / `S.add()` / `S.run()` becomes its child, and
 *   removes itself from the parent's children when destroyed. `S.children(x)` is in creation order unless `S.sortBy` set a
 *   comparator on the parent.
 * - Only classes marked `static root = true` (created directly from a component) may have no parent; any other throws,
 *   which catches a child created outside its parent's `S.add`.
 * - The adapter plugs the host in: `attach(self, ancestors)` at creation, `detach(self)` at destruction.
 * - The host constructor is called with no arguments, unless `hostArgs(...setupArgs)` returns some (for hosts that need them).
 *
 * The hook is named `$setup`, not `setup`, because hosts may already have a `setup` method (three's `NodeMaterial` and every
 * TSL `Node` do, the renderer calls it): it is the only name added flat on the host.
 *
 * A class takes one props object, typed by its generic (`scoped3(Mesh)<{ x: number }>`, `new Disc({ x: 1 })`), and reads it
 * with `this.$props` (any method, typed from the generic). `$setup()` has no parameter: TypeScript does not type a
 * subclass method's parameters from its base, but members are typed. Defaults: destructure, `const { z = 0 } = this.$props`.
 * `$props` and `$setup` are the only names added flat on the host (neither exists in three).
 *
 * `S.provide(key, value)` / `S.inject(key)` work like Vue's, along the scoped tree (Vue's own only follow components, so
 * they fail for an instance added later with `S.add`). Call them in `$setup`, typed by an `InjectionKey<T>`.
 * `S.createInjectionState(composable)` wraps them like VueUse's `createInjectionState`.
 *
 * Tags are like CSS classes on instances (the JS class is the tag name): `S.tag(x, "ghost")` by the creator or
 * `useTag("ghost")` in the instance's `$setup`, then `S.query` / `S.queryAll(root, ".ghost")`.
 *
 * A host's `clone()` (three objects, materials...) throws: create another instance instead.
 *
 * `$setup()` runs in the base constructor, before the subclass fields exist, so:
 * - receive everything through the props: no subclass constructor and no `private x` parameter properties;
 * - declare fields assigned in `$setup` with `declare field: Type`, otherwise they are reset to `undefined` afterwards;
 * - no field initializers (`count = 200`), set defaults in `$setup`.
 *
 * In a component, `useSafeClient` defers to `onMounted` (never runs on the server): use it for DOM / browser-only work.
 * Do not destroy instances from inside a `draw`.
 */

/** Key of the hidden core. Exported for typing only, use `S`. */
export const CORE = Symbol("scoped");

/** Anything made by `scoped()`. */
export type Scopable = { readonly [CORE]: Core };

/** Whether `value` was made by `scoped()` (e.g. to find the scoped owner of a plain three object). */
export const isScopable = (value: unknown): value is Scopable => typeof value === "object" && value !== null && CORE in value;

class Core {
    /** The core whose `$setup()` / `S.add()` / `S.run()` is running, i.e. the parent of what is created now. */
    static current: Core | null = null;

    readonly owner: Scopable;
    readonly parent: Core | null;
    readonly scope: EffectScope;
    readonly children: Scopable[] = [];
    props: object = {};
    compare: ((a: Scopable, b: Scopable) => number) | null = null;
    provides: Map<unknown, unknown> | null = null;

    constructor(owner: Scopable, parent: Core | null) {
        this.owner = owner;
        this.parent = parent;
        this.scope = effectScope();
    }

    enter<T>(fn: () => T): T | undefined {
        const previous = Core.current;
        Core.current = this;
        try {
            return this.scope.run(fn);
        } finally {
            Core.current = previous;
        }
    }

    sortChildren() {
        if (this.compare) this.children.sort(this.compare);
    }
}

/** What a host library needs to plug in: called at creation (nearest ancestors first) and at destruction. */
export type Adapter<Host> = {
    attach?(self: Host, ancestors: unknown[]): void;
    detach?(self: Host): void;
};

// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type Constructor = abstract new (...args: any[]) => object;

declare abstract class ScopedMembers<P extends object> {
    readonly [CORE]: Core;
    /** The props given to the constructor, typed by the class generic. */
    readonly $props: P;
    protected abstract $setup(): void;
}

/** No props by default. */
type NoProps = Record<string, never>;

/** The props object is optional when every prop is (or when there is none). */
type PropsArgs<P extends object> = NoProps extends P ? [props?: P] : [props: P];

/** A class from `scoped()`: extend it with its props type, `class Disc extends scoped3(Mesh)<{ x: number }>`. */
export type ScopedClass<Host> = (abstract new <P extends object = NoProps>(...args: PropsArgs<P>) => Host & ScopedMembers<P>) & {
    root: boolean;
};

/** A class taking exactly the props `P` (not generic: they were fixed when the class was made, e.g. by `.hostArgs<P>`). */
export type ScopedPropsClass<Host, P extends object> = (abstract new (...args: PropsArgs<P>) => Host & ScopedMembers<P>) & {
    root: boolean;
};

/** A class from `scoped(..., "forward")`: it takes the host's own constructor arguments, and has no props. */
export type ScopedForwardClass<Host, Args extends unknown[]> = (abstract new (...args: Args) => Host & ScopedMembers<NoProps>) & {
    root: boolean;
};

/** The props of a scoped class, to reuse them: `class Wrapper extends Scoped<PropsOf<typeof Disc>>`. */
export type PropsOf<C extends abstract new (...args: never[]) => unknown> = InstanceType<C> extends { readonly $props: infer P } ? P : never;

/**
 * Turn `Base` into a scoped class: `class Disc extends scoped(Mesh, adapter)<{ r: number }> { $setup() {...} }`.
 * `hostArgs` builds the host constructor arguments from the props (none by default). With `mode = "forward"` the class
 * takes the host's own arguments and passes them on (no props).
 */
export function scoped<B extends Constructor>(
    Base: B,
    adapter: Adapter<InstanceType<B>> = {},
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    hostArgs: (...args: any[]) => unknown[] = () => [],
    mode: "props" | "forward" = "props",
): ScopedClass<InstanceType<B>> {
    abstract class Scoped extends Base {
        /** Set to `true` on classes created directly from a component, which have no parent. */
        static root = false;

        declare readonly [CORE]: Core;

        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        constructor(...args: any[]) {
            super(...hostArgs(...args));

            if (!getCurrentScope()) {
                throw new Error(`${new.target.name} was created outside a scope: create it in a component or inside a parent's $setup / S.add().`);
            }

            const parent = Core.current;
            if (!parent && !(new.target as unknown as { root: boolean }).root) {
                throw new Error(`${new.target.name} has no parent: create it inside a parent's $setup / S.add(), or mark it \`static root = true\`.`);
            }

            const self = this as unknown as Scopable & InstanceType<B>;
            const core = new Core(self, parent);
            (this as { [CORE]: Core })[CORE] = core;
            if (mode === "props") core.props = (args[0] as object | undefined) ?? {};

            parent?.children.push(self);
            parent?.sortChildren();

            core.enter(() => {
                onScopeDispose(() => {
                    const siblings = parent?.children;
                    const index = siblings?.indexOf(self) ?? -1;
                    if (index !== -1) siblings?.splice(index, 1);
                    adapter.detach?.(self);
                });

                const ancestors: unknown[] = [];
                for (let ancestor = parent; ancestor; ancestor = ancestor.parent) ancestors.push(ancestor.owner);
                adapter.attach?.(self, ancestors);

                this.$setup();
            });
        }

        get $props() {
            return this[CORE].props;
        }

        protected abstract $setup(): void;
    }

    // A host's `clone()` (three's `new this.constructor().copy(this)`) would build a scoped object without its props or
    // scope, and share its resources with the original: forbidden, with what to do instead. Hosts without one get nothing.
    if (typeof (Base.prototype as { clone?: unknown }).clone === "function") {
        Object.defineProperty(Scoped.prototype, "clone", {
            configurable: true,
            writable: true,
            value(this: object) {
                const name = this.constructor.name;
                throw new Error(
                    `${name}.clone(): a scoped object can't be cloned (its state lives in its $setup). Create another one instead: ` +
                        `\`new ${name}(props)\` in a $setup, or \`S.add(parent, () => new ${name}(props))\`.`,
                );
            },
        });
    }

    return Scoped as unknown as ScopedClass<InstanceType<B>>;
}

/** The plain scoped base class, with no host. */
// eslint-disable-next-line @typescript-eslint/no-extraneous-class
export const Scoped = scoped(class {});

/** `S.inject`: throws when nothing is provided, unless a fallback is given (`S.inject(key, undefined)` for an optional one). */
type Inject = {
    <T>(key: InjectionKey<T> | string): T;
    <T, F>(key: InjectionKey<T> | string, fallback: F): T | F;
};

const describeKey = (key: unknown) => (typeof key === "symbol" ? (key.description ?? "a symbol key") : String(key));

/** `S.createInjectionState`: `useX()` returns the state, or throws when none was provided (unless `defaultValue`). */
type CreateInjectionState = <A extends unknown[], R>(
    composable: (...args: A) => R,
    options?: { name?: string; injectionKey?: InjectionKey<R> | string; defaultValue?: R },
) => readonly [(...args: A) => R, () => R];

const tags = new WeakMap<Scopable, Set<string>>();

/** `".a.b"` -> `["a", "b"]`. Only tags for now (no combinators, no `#id`, no `:not`). */
function parseSelector(selector: string) {
    if (!/^(\.[\w-]+)+$/.test(selector)) {
        throw new Error(`Invalid scoped selector "${selector}": use tags only, like ".ghost" or ".ghost.selected".`);
    }
    return selector.slice(1).split(".");
}

/** Whether `node` has every tag in `required`. */
function matches(node: Scopable, required: string[]) {
    const own = tags.get(node);
    return required.every((tag) => own?.has(tag));
}

/** Descendants of `root` (not `root` itself), depth first, a parent before its children, in tree order. */
function* descendants(root: Scopable): Generator<Scopable> {
    for (const child of root[CORE].children) {
        yield child;
        yield* descendants(child);
    }
}

/** Tag the current instance, in its `$setup`: `useTag("ghost")` (see `S.tag`). */
export function useTag(...names: string[]) {
    S.tag(S.current(), ...names);
}

/** Helpers on scoped instances. A namespace, like `P`, so nothing collides with locals or with the host's members. */
export const S = {
    /**
     * Create a child inside `parent`: it is destroyed with it and removed from its children when destroyed. Return an array
     * to create several at once, typed as a tuple: `S.add(group, () => [new A(), new B()])`.
     */
    add<const C extends Scopable | readonly Scopable[]>(parent: Scopable, create: () => C): C | undefined {
        return parent[CORE].enter(create);
    },

    /** Run `fn` inside the instance scope, e.g. to use a composable after an `await` in `$setup`. */
    run<T>(target: Scopable, fn: () => T): T | undefined {
        return target[CORE].enter(fn);
    },

    /** Stop the scope: every `onScopeDispose` / `S.onDestroy` and composable cleanup runs. */
    destroy(target: Scopable) {
        target[CORE].scope.stop();
    },

    /**
     * Register a cleanup run when `target` is destroyed, whether by `S.destroy` or because its parent was.
     * Returns a function that unregisters it, for subscriptions made by another instance.
     */
    onDestroy(target: Scopable, fn: () => void) {
        let active = true;
        target[CORE].enter(() =>
            onScopeDispose(() => {
                if (active) fn();
            }),
        );
        return () => {
            active = false;
        };
    },

    /**
     * Provide `value` under `key` to every instance created below the current one (its children, their children...).
     * Call it in `$setup`. Typed by the key: `const GraphKey: InjectionKey<NodeGraph> = Symbol("graph")`.
     */
    provide<T>(key: InjectionKey<T> | string, value: T) {
        const core = Core.current;
        if (!core) throw new Error("S.provide() must be called in a $setup (or S.add / S.run).");
        (core.provides ??= new Map()).set(key, value);
    },

    /**
     * The nearest value provided under `key` by the current instance or one of its ancestors. Throws when there is none,
     * unless a fallback is given (`S.inject(key, undefined)` for an optional injection). Like VueUse's `injectLocal`, an
     * instance sees what it provided itself. Call it in `$setup`: it also works for instances added later with `S.add`,
     * unlike Vue's `inject`.
     */
    inject: function <T, F>(key: InjectionKey<T> | string, ...fallback: [F?]): T | F {
        const core = Core.current;
        if (!core) throw new Error("S.inject() must be called in a $setup (or S.add / S.run).");
        for (let ancestor: Core | null = core; ancestor; ancestor = ancestor.parent) {
            if (ancestor.provides?.has(key)) return ancestor.provides.get(key) as T;
        }
        if (fallback.length) return fallback[0] as F;
        throw new Error(`S.inject(): nothing provided for "${describeKey(key)}" by this instance or its ancestors (provide it in an ancestor's $setup first).`);
    } as Inject,

    /**
     * Like VueUse's `createInjectionState`, along the scoped tree: `const [provideX, useX] = S.createInjectionState(composable)`.
     * `provideX(...args)` runs the composable in the current instance's scope (its effects live and die with it) and provides
     * the result; `useX()` gets it from the current instance or an ancestor, typed by the composable, and throws when none
     * provided it (unless `defaultValue`). `name` labels the error. Both in `$setup`.
     */
    createInjectionState: function <A extends unknown[], R>(
        composable: (...args: A) => R,
        options: { name?: string; injectionKey?: InjectionKey<R> | string; defaultValue?: R } = {},
    ) {
        const key: InjectionKey<R> | string = options.injectionKey ?? Symbol(options.name ?? "injection state");
        const provideState = (...args: A) => {
            const state = composable(...args);
            S.provide(key, state);
            return state;
        };
        const useState = (): R => ("defaultValue" in options ? S.inject(key, options.defaultValue as R) : S.inject(key));
        return [provideState, useState] as const;
    } as CreateInjectionState,

    /** The instance whose `$setup` / `S.add` / `S.run` is running. Throws elsewhere. */
    current(): Scopable {
        if (!Core.current) throw new Error("S.current() must be called in a $setup (or S.add / S.run).");
        return Core.current.owner;
    },

    /** The props of another instance (in a class, use `this.$props`). */
    props<T extends Scopable>(target: T): T extends { readonly $props: infer P } ? P : object {
        return target[CORE].props as T extends { readonly $props: infer P } ? P : object;
    },

    parent(target: Scopable): Scopable | null {
        return target[CORE].parent?.owner ?? null;
    },

    /** The children, in creation order unless a comparator was set with `S.sortBy`. Do not mutate. */
    children<T extends Scopable = Scopable>(target: Scopable): readonly T[] {
        return target[CORE].children as T[];
    },

    /**
     * Keep the children of `target` sorted with `compare` (stable, so creation order breaks ties): sorts now and on every
     * new child. Replaces any previous comparator. Call `S.resort` when what `compare` reads changes.
     */
    sortBy(target: Scopable, compare: (a: Scopable, b: Scopable) => number) {
        target[CORE].compare = compare;
        target[CORE].sortChildren();
    },

    resort(target: Scopable) {
        target[CORE].sortChildren();
    },

    /** Add tags to `target`, like CSS classes on an element: `S.tag(ghost, "ghost")`. Found by `S.query(".ghost")`. */
    tag(target: Scopable, ...names: string[]) {
        let own = tags.get(target);
        if (!own) tags.set(target, (own = new Set()));
        for (const name of names) own.add(name);
    },

    untag(target: Scopable, ...names: string[]) {
        const own = tags.get(target);
        for (const name of names) own?.delete(name);
    },

    hasTag(target: Scopable, name: string) {
        return tags.get(target)?.has(name) ?? false;
    },

    /**
     * The first descendant of `root` (not `root` itself) matching `selector`, in tree order, or null:
     * `S.query(root, ".selected")`. Selectors are tags only: `.a`, `.a.b` (every tag). A full walk: keep the result
     * rather than querying every frame.
     */
    query(root: Scopable, selector: string): Scopable | null {
        const required = parseSelector(selector);
        for (const node of descendants(root)) if (matches(node, required)) return node;
        return null;
    },

    /** Every descendant of `root` (not `root` itself) matching `selector`, in tree order: `S.queryAll(root, ".ghost")`. See `S.query`. */
    queryAll(root: Scopable, selector: string): Scopable[] {
        const required = parseSelector(selector);
        const found: Scopable[] = [];
        for (const node of descendants(root)) if (matches(node, required)) found.push(node);
        return found;
    },
};
