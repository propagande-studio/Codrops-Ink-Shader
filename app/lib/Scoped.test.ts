import { describe, expect, expectTypeOf, test } from "vitest";
import { effectScope, onScopeDispose, ref, watch, type InjectionKey, type Ref } from "vue";
import { S, Scoped, scoped, useTag, type PropsOf, type Scopable } from "./Scoped";

/** Run `fn` inside a fresh Vue effect scope, like a component's setup, and stop it afterwards. */
function inScope<T>(fn: () => T): T {
    const scope = effectScope();
    try {
        return scope.run(fn)!;
    } finally {
        scope.stop();
    }
}

class Leaf extends Scoped<{ name: string; log?: string[] }> {
    protected $setup() {
        const { name, log } = this.$props;
        onScopeDispose(() => log?.push(`destroy ${name}`));
    }
}

class Root extends Scoped<{ log?: string[] }> {
    static override root = true;
    protected $setup() {}
}

const names = (target: Scopable) => S.children<Leaf>(target).map((child) => child.$props.name);

describe("tree", () => {
    test("children created in $setup and with S.add are kept in creation order", () => {
        inScope(() => {
            class Parent extends Scoped {
                static override root = true;
                protected $setup() {
                    new Leaf({ name: "a" });
                    new Leaf({ name: "b" });
                }
            }
            const parent = new Parent();
            S.add(parent, () => new Leaf({ name: "c" }));

            expect(names(parent)).toEqual(["a", "b", "c"]);
            expect(S.parent(S.children(parent)[0]!)).toBe(parent);
        });
    });

    test("S.add creates several children from an array, typed as a tuple", () => {
        inScope(() => {
            class Other extends Scoped {
                protected $setup() {}
            }
            const root = new Root();
            const single = S.add(root, () => new Leaf({ name: "a" }));
            const many = S.add(root, () => [new Leaf({ name: "b" }), new Other()]);

            expectTypeOf(single).toEqualTypeOf<Leaf | undefined>();
            expectTypeOf(many).toEqualTypeOf<readonly [Leaf, Other] | undefined>();
            expect(many?.[0].$props.name).toBe("b");
            expect(S.children(root)).toEqual([single, ...many!]);
        });
    });

    test("a destroyed child leaves its parent's children", () => {
        inScope(() => {
            const log: string[] = [];
            const root = new Root();
            const a = S.add(root, () => new Leaf({ name: "a", log }))!;
            S.add(root, () => new Leaf({ name: "b", log }));

            S.destroy(a);

            expect(names(root)).toEqual(["b"]);
            expect(log).toEqual(["destroy a"]);
        });
    });

    test("destroying a parent destroys its whole subtree", () => {
        inScope(() => {
            const log: string[] = [];
            const root = new Root();
            const a = S.add(root, () => new Leaf({ name: "a", log }))!;
            S.add(a, () => new Leaf({ name: "a.1", log }));
            S.add(root, () => new Leaf({ name: "b", log }));

            S.destroy(root);

            expect(log.sort()).toEqual(["destroy a", "destroy a.1", "destroy b"]);
            expect(S.children(root)).toEqual([]);
        });
    });

    test("stopping the Vue scope (a component unmount) destroys the root", () => {
        const log: string[] = [];
        inScope(() => {
            const root = new Root();
            S.add(root, () => new Leaf({ name: "a", log }));
        });
        expect(log).toEqual(["destroy a"]);
    });
});

describe("creation rules", () => {
    test("throws outside any scope", () => {
        expect(() => new Root()).toThrow(/outside a scope/);
    });

    test("throws without a scoped parent unless the class is a root", () => {
        inScope(() => {
            expect(() => new Leaf({ name: "orphan" })).toThrow(/has no parent/);
            expect(() => new Root()).not.toThrow();
        });
    });
});

describe("props", () => {
    test("$props holds what the constructor got", () => {
        inScope(() => {
            const root = new Root();
            const leaf = S.add(root, () => new Leaf({ name: "a" }))!;
            expect(leaf.$props).toEqual({ name: "a" });
            expect(S.props(leaf)).toBe(leaf.$props);
        });
    });

    test("a class without props takes no argument and has empty props", () => {
        inScope(() => {
            class Plain extends Scoped {
                static override root = true;
                protected $setup() {}
            }
            expect(new Plain().$props).toEqual({});
        });
    });

    test("types", () => {
        expectTypeOf<Leaf["$props"]>().toEqualTypeOf<{ name: string; log?: string[] }>();
        expectTypeOf<PropsOf<typeof Leaf>>().toEqualTypeOf<{ name: string; log?: string[] }>();
        // @ts-expect-error props are required
        expectTypeOf(() => new Leaf()).toBeFunction();
    });
});

describe("onDestroy", () => {
    test("runs on destruction, and can be unregistered", () => {
        inScope(() => {
            const root = new Root();
            const leaf = S.add(root, () => new Leaf({ name: "a" }))!;
            const calls: string[] = [];
            S.onDestroy(leaf, () => calls.push("kept"));
            const off = S.onDestroy(leaf, () => calls.push("removed"));

            off();
            S.destroy(leaf);

            expect(calls).toEqual(["kept"]);
        });
    });
});

describe("S.sortBy", () => {
    test("keeps the children sorted (stable) and on every new child", () => {
        inScope(() => {
            const order = new Map<Scopable, number>();
            const root = new Root();
            const add = (name: string, rank: number) => {
                const leaf = S.add(root, () => new Leaf({ name }))!;
                order.set(leaf, rank);
                return leaf;
            };
            const a = add("a", 0);
            add("b", 0);
            add("c", 0);

            S.sortBy(root, (x, y) => (order.get(x) ?? 0) - (order.get(y) ?? 0));
            order.set(a, 5);
            S.resort(root);
            expect(names(root)).toEqual(["b", "c", "a"]);

            add("d", 0);
            expect(names(root)).toEqual(["b", "c", "d", "a"]);
        });
    });
});

describe("provide / inject", () => {
    const Theme: InjectionKey<string> = Symbol("theme");

    test("resolved from the nearest ancestor, also for instances added later", () => {
        inScope(() => {
            const seen: string[] = [];
            class Reader extends Scoped {
                protected $setup() {
                    seen.push(S.inject(Theme));
                }
            }
            class Provider extends Scoped<{ theme: string }> {
                protected $setup() {
                    S.provide(Theme, this.$props.theme);
                    new Reader();
                }
            }
            const root = new Root();
            const outer = S.add(root, () => new Provider({ theme: "light" }))!;
            const inner = S.add(outer, () => new Provider({ theme: "dark" }))!;
            S.add(outer, () => new Reader());

            expect(seen).toEqual(["light", "dark", "light"]);
            expect(S.run(inner, () => S.inject(Theme))).toBe("dark");
        });
    });

    test("throws when nothing is provided, unless a fallback is given", () => {
        inScope(() => {
            const root = new Root();
            expect(() => S.run(root, () => S.inject(Theme))).toThrow(/nothing provided for "theme"/);
            expect(S.run(root, () => S.inject(Theme, undefined))).toBeUndefined();
            expect(S.run(root, () => S.inject(Theme, "fallback"))).toBe("fallback");
        });
    });

    test("must be called in a $setup", () => {
        expect(() => S.inject(Theme)).toThrow(/must be called in a \$setup/);
        expect(() => S.provide(Theme, "x")).toThrow(/must be called in a \$setup/);
    });
});

describe("S.createInjectionState", () => {
    test("one state shared by the provider and its descendants, typed by the composable", () => {
        inScope(() => {
            const [provideCounter, useCounter] = S.createInjectionState((start: number) => ({ count: ref(start) }), { name: "counter" });
            expectTypeOf(useCounter).returns.toEqualTypeOf<{ count: Ref<number> }>();

            const root = new Root();
            const provided = S.run(root, () => provideCounter(3))!;
            const child = S.add(root, () => new Leaf({ name: "a" }))!;

            expect(S.run(child, () => useCounter())).toBe(provided);
            expect(S.run(root, () => useCounter())).toBe(provided);
            expect(provided.count.value).toBe(3);
        });
    });

    test("the composable's effects live and die with the provider", () => {
        const fired: string[] = [];
        inScope(() => {
            const [provideColor] = S.createInjectionState(() => {
                const color = ref("red");
                watch(color, (value) => fired.push(value), { flush: "sync" });
                return { color };
            });
            const root = new Root();
            const state = S.run(root, () => provideColor())!;

            state.color.value = "blue";
            S.destroy(root);
            state.color.value = "green";
        });
        expect(fired).toEqual(["blue"]);
    });

    test("throws with its name when not provided, unless defaultValue", () => {
        inScope(() => {
            const [, useMissing] = S.createInjectionState(() => 1, { name: "missing state" });
            const [, useDefault] = S.createInjectionState(() => 1, { defaultValue: 0 });
            const root = new Root();

            expect(() => S.run(root, () => useMissing())).toThrow(/"missing state"/);
            expect(S.run(root, () => useDefault())).toBe(0);
        });
    });
});

describe("scoped(Base, adapter)", () => {
    class Host {
        parent: Host | null = null;
        children: Host[] = [];
        add(child: Host) {
            child.parent = this;
            this.children.push(child);
        }
    }

    const attached: string[] = [];
    const ScopedHost = scoped(Host, {
        attach(self, ancestors) {
            (ancestors.find((a) => a instanceof Host) as Host | undefined)?.add(self);
            attached.push((self as unknown as { $props: { name: string } }).$props.name);
        },
        detach(self) {
            self.parent?.children.splice(self.parent.children.indexOf(self), 1);
            self.parent = null;
        },
    });

    class Node extends ScopedHost<{ name: string }> {
        protected $setup() {}
    }
    class HostRoot extends ScopedHost<{ name: string }> {
        static override root = true;
        protected $setup() {}
    }

    test("the adapter attaches to the nearest host ancestor, even through a plain scoped one, and detaches", () => {
        inScope(() => {
            const root = new HostRoot({ name: "root" });
            const plain = S.add(root, () => new Leaf({ name: "plain" }))!;
            const node = S.add(plain, () => new Node({ name: "node" }))!;

            expect(node.parent).toBe(root);
            expect(root.children).toEqual([node]);
            expect(attached).toContain("node");

            S.destroy(node);
            expect(root.children).toEqual([]);
        });
    });

    test("the host keeps its own parent / children / add (no collision)", () => {
        inScope(() => {
            const root = new HostRoot({ name: "root" });
            expect(typeof root.add).toBe("function");
            expect(root.children).toEqual([]);
            expect(S.children(root)).toEqual([]);
        });
    });
});

describe("tags and queries", () => {
    class Item extends Scoped<{ name: string; tags?: string[] }> {
        protected $setup() {
            if (this.$props.tags) useTag(...this.$props.tags);
        }
    }
    class Other extends Scoped<{ name: string }> {
        protected $setup() {}
    }
    const name = (x: Scopable | null) => (x ? (x as Item).$props.name : null);

    function tree() {
        const root = new Root();
        const a = S.add(root, () => new Item({ name: "a", tags: ["ghost"] }))!; // tagged by itself
        const a1 = S.add(a, () => new Item({ name: "a1" }))!;
        S.tag(a1, "ghost", "selected"); // tagged by its creator
        const b = S.add(root, () => new Other({ name: "b" }))!;
        S.tag(b, "ghost");
        return { root, a, a1, b };
    }

    test("tag / untag / hasTag", () => {
        inScope(() => {
            const { a1 } = tree();
            expect(S.hasTag(a1, "selected")).toBe(true);
            S.untag(a1, "selected");
            expect(S.hasTag(a1, "selected")).toBe(false);
        });
    });

    test("queryAll: descendants in tree order (a parent before its children), every tag required", () => {
        inScope(() => {
            const { root, a } = tree();
            expect(S.queryAll(root, ".ghost").map(name)).toEqual(["a", "a1", "b"]);
            expect(S.queryAll(root, ".ghost.selected").map(name)).toEqual(["a1"]);
            expect(S.queryAll(a, ".ghost").map(name)).toEqual(["a1"]); // not the root itself
            expect(S.queryAll(root, ".missing")).toEqual([]);
        });
    });

    test("query: the first match in tree order, or null", () => {
        inScope(() => {
            const { root } = tree();
            expect(name(S.query(root, ".selected"))).toBe("a1");
            expect(name(S.query(root, ".ghost"))).toBe("a");
            expect(S.query(root, ".missing")).toBeNull();
        });
    });

    test("destroyed instances are no longer found", () => {
        inScope(() => {
            const { root, a } = tree();
            S.destroy(a);
            expect(S.queryAll(root, ".ghost").map(name)).toEqual(["b"]);
        });
    });

    test("only tag selectors: anything else throws", () => {
        inScope(() => {
            const { root } = tree();
            expect(() => S.query(root, "Item")).toThrow(/Invalid scoped selector "Item"/);
            expect(() => S.queryAll(root, ".a > .b")).toThrow(/tags only/);
        });
    });
});
