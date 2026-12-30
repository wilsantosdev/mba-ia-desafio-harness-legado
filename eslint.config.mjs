import js from '@eslint/js'
import tseslint from 'typescript-eslint'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'

export default [
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    files: ['api/src/**/*.ts'],
    languageOptions: {
      globals: {
        ...globals.node,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
    },
  },
  {
    files: ['api/src/**/*.ts'],
    ignores: ['api/src/config/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector: 'MemberExpression[object.name="process"][property.name="env"]',
          message: '[G5] process.env só é permitido em api/src/config/',
        },
        {
          selector: 'MemberExpression[object.name="process"][property.value="env"]',
          message: '[G5] process.env só é permitido em api/src/config/',
        },
        {
          selector: 'MemberExpression[object.property.name="process"][property.name="env"]',
          message: '[G5] process.env só é permitido em api/src/config/',
        },
        {
          selector: 'MemberExpression[object.property.name="process"][property.value="env"]',
          message: '[G5] process.env só é permitido em api/src/config/',
        },
        {
          selector: 'VariableDeclarator[init.name="process"] > ObjectPattern > Property[key.name="env"]',
          message: '[G5] process.env só é permitido em api/src/config/',
        },
        {
          selector: 'ImportDeclaration[source.value=/^(node:)?process$/] ImportSpecifier[imported.name="env"]',
          message: '[G5] process.env só é permitido em api/src/config/',
        },
      ],
    },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    plugins: {
      'react-hooks': reactHooks,
    },
    languageOptions: {
      globals: {
        ...globals.browser,
      },
    },
    rules: {
      'no-unused-vars': 'off',
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        {
          argsIgnorePattern: '^_',
          varsIgnorePattern: '^_',
          caughtErrorsIgnorePattern: '^_',
        },
      ],
      'react-hooks/rules-of-hooks': 'error',
      'react-hooks/exhaustive-deps': 'error',
    },
  },
  {
    files: ['web/src/**/*.{ts,tsx}'],
    ignores: ['web/src/config/**'],
    rules: {
      'no-restricted-syntax': [
        'error',
        {
          selector:
            'MemberExpression[object.type="MetaProperty"][object.meta.name="import"][object.property.name="meta"][property.name="env"]',
          message: '[G5] import.meta.env só é permitido em web/src/config/',
        },
        {
          selector:
            'MemberExpression[object.type="MetaProperty"][object.meta.name="import"][object.property.name="meta"][property.value="env"]',
          message: '[G5] import.meta.env só é permitido em web/src/config/',
        },
        {
          selector:
            'VariableDeclarator[init.type="MetaProperty"][init.meta.name="import"][init.property.name="meta"] > ObjectPattern > Property[key.name="env"]',
          message: '[G5] import.meta.env só é permitido em web/src/config/',
        },
      ],
    },
  },
]
