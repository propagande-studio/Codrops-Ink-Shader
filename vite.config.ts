import { fileURLToPath } from "node:url";
import vue from "@vitejs/plugin-vue";
import sortMediaQueries from "postcss-sort-media-queries";
import { defineConfig } from "vitest/config";
import fakeViewportUnits from "./scripts/postcss/fake-viewport-units.ts";
import { scssTokensPlugin } from "./scripts/vite/scss-tokens.ts";

const app = (path: string) => fileURLToPath(new URL(`./app/${path}`, import.meta.url));

export default defineConfig({
    // Relative asset URLs: the build works from any folder (tympanus.net/Tutorials/...).
    base: "./",

    resolve: {
        alias: { "~": app("") },
    },

    plugins: [
        vue(),
        scssTokensPlugin(
            ["breakpoints", "colors", "spacing", "typography"].map((name) => ({
                source: app(`config/theme/${name}.ts`),
                output: app(`assets/css/shared/_${name}.scss`),
            })),
        ),
    ],

    css: {
        preprocessorOptions: {
            scss: {
                additionalData: '@use "~/assets/css/_shared.scss" as *;',
            },
        },
        postcss: {
            plugins: [fakeViewportUnits(), sortMediaQueries({ sort: "mobile-first" })],
        },
    },

    build: {
        // three's WebGPU build uses top-level await.
        target: "esnext",
        // A single page whose bundle is mostly three.js.
        chunkSizeWarningLimit: 1500,
    },

    test: {
        include: ["app/**/*.test.ts"],
        environment: "node",
    },
});
