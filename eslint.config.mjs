// @ts-check
// Flat config (ESLint >= 9). Migrated from the former .eslintrc.json files (root + library).
import eslint from '@eslint/js';

import angular from 'angular-eslint';
import prettierRecommended from 'eslint-plugin-prettier/recommended';
import { defineConfig } from 'eslint/config';
import tseslint from 'typescript-eslint';

export default defineConfig(
    {
        ignores: ['dist/**', 'coverage/**', '.angular/**', 'node_modules/**'],
    },
    {
        files: ['**/*.ts'],
        extends: [
            eslint.configs.recommended,
            ...tseslint.configs.recommended,
            ...angular.configs.tsRecommended,
            prettierRecommended,
        ],
        processor: angular.processInlineTemplates,
        rules: {
            '@typescript-eslint/no-non-null-assertion': 'off',
        },
    },
    {
        files: ['**/*.html'],
        extends: [...angular.configs.templateRecommended, prettierRecommended],
    },
    // Library-specific rules (formerly projects/ng-select2-component/.eslintrc.json)
    {
        files: ['projects/ng-select2-component/**/*.ts'],
        rules: {
            '@angular-eslint/component-class-suffix': 'off',
            '@angular-eslint/directive-class-suffix': 'off',
            '@angular-eslint/directive-selector': 'off',
            '@typescript-eslint/consistent-type-definitions': 'error',
            '@typescript-eslint/no-unused-vars': 'error',
            '@typescript-eslint/no-use-before-define': 'error',
            'brace-style': ['error', '1tbs'],
            'id-match': 'off',
            'no-underscore-dangle': 'off',
            // `any` is part of the public API (Select2Option.data, templates…): reported, not blocking
            '@typescript-eslint/no-explicit-any': 'warn',
        },
    },
    // Tests: loose typing for mocks and private access, Eager hosts to drive change detection
    {
        files: ['**/*.vitest.ts', '**/*.spec.ts', '**/test-setup.ts'],
        rules: {
            '@typescript-eslint/no-explicit-any': 'off',
            '@angular-eslint/prefer-on-push-component-change-detection': 'off',
        },
    },
);
