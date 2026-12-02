import { writeFileSync } from "node:fs";
import { runnerImport, type Plugin } from "vite";

const BANNER = "// Auto-generated — do not edit manually\n";

export interface ScssToken {
    /** Absolute path to the TS source file. Must have a named `scss: string` export. */
    source: string;
    /** Absolute path to the output SCSS file. */
    output: string;
}

export function scssTokensPlugin(tokens: ScssToken[]): Plugin {
    function write(source: string, output: string, scss: unknown) {
        if (typeof scss !== "string") {
            throw new Error(`[scss-tokens] ${source} must export a named \`scss\` string`);
        }
        writeFileSync(output, `${BANNER}${scss.trimEnd()}\n`);
    }

    return {
        name: "scss-tokens",
        async config() {
            for (const { source, output } of tokens) {
                // Through Vite, not a native import: the sources use TypeScript that Node cannot strip (enums).
                const { module } = await runnerImport<{ scss?: unknown }>(source);
                write(source, output, module.scss);
            }
        },
        configureServer(server) {
            for (const { source } of tokens) {
                server.watcher.add(source);
            }
            server.watcher.on("change", async (file) => {
                const token = tokens.find((t) => t.source === file);
                if (!token) return;
                const mod = await server.ssrLoadModule(token.source);
                write(token.source, token.output, mod.scss);
            });
        },
    };
}
