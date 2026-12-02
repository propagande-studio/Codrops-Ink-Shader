// @ts-check
import pluginVue from "eslint-plugin-vue";
import tseslint from "typescript-eslint";

export default tseslint.config(
    { ignores: ["dist", "node_modules", "app/assets/css/shared/_*.scss"] },
    ...tseslint.configs.recommended,
    ...pluginVue.configs["flat/recommended"],
    {
        files: ["**/*.vue"],
        languageOptions: { parserOptions: { parser: tseslint.parser } },
    },
    {
        rules: {
            "@typescript-eslint/no-extraneous-class": "error",
            // Components are named after their folder (Frame/Frame.vue), single words included.
            "vue/multi-word-component-names": "off",
            // Prettier owns the formatting.
            "vue/html-indent": "off",
            "vue/max-attributes-per-line": "off",
            "vue/singleline-html-element-content-newline": "off",
            "vue/multiline-html-element-content-newline": "off",
            "vue/html-closing-bracket-newline": "off",
            "vue/html-self-closing": "off",
        },
    },
);
