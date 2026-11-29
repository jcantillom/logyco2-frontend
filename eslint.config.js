// @ts-check
const eslint = require("@eslint/js");
const tseslint = require("typescript-eslint");
const angular = require("angular-eslint");

module.exports = tseslint.config(
  {
    files: ["**/*.ts"],
    extends: [
      eslint.configs.recommended,
      ...tseslint.configs.recommended,
      ...tseslint.configs.stylistic,
      ...angular.configs.tsRecommended,
    ],
    processor: angular.processInlineTemplates,
    rules: {
      // Parámetros obligados por el contrato de repositorio (p. ej. organizationId en los demo).
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_" }],
      "@angular-eslint/directive-selector": [
        "error",
        {
          type: "attribute",
          prefix: "app",
          style: "camelCase",
        },
      ],
      "@angular-eslint/component-selector": [
        "error",
        {
          type: "element",
          prefix: "app",
          style: "kebab-case",
        },
      ],
    },
  },
  // Límites de capa (docs/architecture.md): domain no importa nada; core solo domain; features no toca infrastructure (solo providers.ts la enlaza).
  {
    files: ["src/app/domain/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["@angular/*", "../core/*", "../../core/*", "**/infrastructure/*", "**/features/*", "**/shared/*"], message: "domain no importa nada fuera de domain." }] }],
    },
  },
  {
    files: ["src/app/core/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/infrastructure/*", "**/features/*", "**/shared/*"], message: "core solo importa de domain." }] }],
    },
  },
  {
    files: ["src/app/shared/**/*.ts"],
    ignores: ["**/*.spec.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/features/*", "**/infrastructure/*"], message: "shared no depende de features ni de infrastructure; si necesita algo de una feature, declara un puerto (ver shell-actions.ts) y enlázalo en shell.providers.ts." }] }],
    },
  },
  {
    files: ["src/app/features/**/*.ts"],
    ignores: ["**/*.spec.ts", "**/*.fixtures.ts"],
    rules: {
      "no-restricted-imports": ["error", { patterns: [{ group: ["**/infrastructure/*"], message: "features usa puertos (domain/repositories); infrastructure solo se enlaza en providers.ts." }] }],
    },
  },
  {
    files: ["**/*.html"],
    extends: [
      ...angular.configs.templateRecommended,
      ...angular.configs.templateAccessibility,
    ],
    rules: {},
  }
);
