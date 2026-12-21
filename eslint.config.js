import js from '@eslint/js'
import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import reactRefresh from 'eslint-plugin-react-refresh'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    // ESLint liest die .gitignore nicht - Build-Artefakte deshalb hier
    // ausschliessen. supabase/functions ist das alte Deno-Backend und wird
    // nicht mehr gebaut.
    ignores: ['dist', 'dist-server', '.next', 'supabase/functions', 'tools/mcp-studio/dist', 'tools/mcp-studio/node_modules', 'stella/dist', 'stella/dist-server', 'stella/mcp/dist', 'stella/mcp/node_modules'],
  },
  {
    // App-Code: laeuft im Browser
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['src/**/*.{ts,tsx}', 'stella/src/**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': [
        'warn',
        { allowConstantExport: true },
      ],
    },
  },
  {
    // API-Server, Skripte und Tool-Configs: laufen in Node
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ['server/**/*.ts', 'shared/**/*.ts', 'scripts/**/*.{ts,mjs}', '*.{js,ts}', 'stella/server/**/*.ts', 'stella/shared/**/*.ts', 'stella/*.{js,ts}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.node,
    },
  },
)
