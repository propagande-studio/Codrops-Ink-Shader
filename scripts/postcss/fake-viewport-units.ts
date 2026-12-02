import type { PluginCreator } from "postcss";

/**
 * Map of logical block-axis viewport units to the CSS custom property that
 * overrides them. The override variables are written (as `px` values) onto
 * `:root` by the viewport manager from `@propagande/utils`, which
 * compensates for the iOS Safari URL-bar height jump.
 *
 * Inline-axis units (`vi`, `svi`, …) are intentionally not rewritten: they
 * have no equivalent JS-driven source and don't suffer from the toolbar issue.
 */
const REPLACEMENTS: Record<string, string> = {
    vb: "--vh",
    svb: "--svh",
    dvb: "--dvh",
    lvb: "--lvh",
};

const UNITS = Object.keys(REPLACEMENTS);

// Match `<number><unit>` where the unit is one of UNITS, with strict boundaries
// so that e.g. `vb` does not match inside `svb` / `dvb` / `lvb`.
const FINDER = new RegExp(`(-?[0-9.]+)(?<![a-z])(${UNITS.join("|")})\\b`, "g");

const plugin: PluginCreator<object> = () => ({
    postcssPlugin: "postcss-fake-viewport-units",
    Once(root, helpers) {
        if (!root.source && helpers.result.root.source) {
            root.source = helpers.result.root.source;
        }

        root.walkRules((rule) => {
            rule.walkDecls((decl) => {
                const { value } = decl;
                FINDER.lastIndex = 0;
                if (!FINDER.test(value)) return;
                FINDER.lastIndex = 0;

                const usedVars = new Set<string>();
                const replaced = value.replace(FINDER, (_match, n: string, unit: string) => {
                    const cssVar = REPLACEMENTS[unit]!;
                    usedVars.add(cssVar);
                    return `calc(var(${cssVar}, 1${unit}) * ${n})`;
                });

                // Skip if every var() the rewrite would produce is already present
                // (e.g. the declaration was authored or generated upstream).
                const alreadyApplied = [...usedVars].every((v) => value.includes(`var(${v}`));
                if (alreadyApplied) return;

                const final = decl.important ? `${replaced}${decl.raws.important || " !important"}` : replaced;

                // Insert after, preserving the original declaration as a fallback
                // (and its source-order precedence).
                rule.insertAfter(decl, {
                    prop: decl.prop,
                    value: final,
                    source: decl.source,
                });
            });
        });
    },
});

plugin.postcss = true;
export default plugin;
