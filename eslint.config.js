import js from '@eslint/js';
import tseslint from 'typescript-eslint';

export default tseslint.config(
  { ignores: ['**/dist'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    // TypeScript checks the names in every other file. This one is plain JavaScript.
    files: ['web/src/sw.js'],
    languageOptions: {
      globals: Object.fromEntries(
        ['self', 'caches', 'clients', 'fetch', 'Response', 'URL', '__PAGE__', '__FILES__', '__VERSION__']
          .map((name) => [name, 'readonly']),
      ),
    },
  },
);
