import js from "@eslint/js";
import reactHooks from "eslint-plugin-react-hooks";
import { defineConfig, globalIgnores } from "eslint/config";
import globals from "globals";

export default defineConfig([
  globalIgnores(["client/dist"]),
  js.configs.recommended,
  {
    files: ["**/*.js"],
    ignores: ["client/src/**"],
    languageOptions: { globals: globals.node },
  },
  {
    files: ["client/src/**/*.{js,jsx}"],
    extends: [reactHooks.configs.flat.recommended],
    languageOptions: {
      globals: globals.browser,
      parserOptions: { ecmaFeatures: { jsx: true } },
    },
    // Rejects common ways to load data in an effect, like calling load().
    rules: { "react-hooks/set-state-in-effect": "off" },
  },
]);
