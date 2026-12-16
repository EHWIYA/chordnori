import tseslint from 'typescript-eslint';

export default [
  {
    ignores: [
      '**/dist/**',
      '**/dev-dist/**',
      '**/node_modules/**',
      '**/.expo/**',
      'apps/mobile/android/**',
      'apps/mobile/ios/**',
      'apps/api/src/generated/**',
    ],
  },
  ...tseslint.configs.recommended,
  {
    rules: {
      // 객체에서 몇 필드를 빼는 구조 분해({ version: _v, ...rest })는 _로 표시해 허용한다
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_', ignoreRestSiblings: true },
      ],
    },
  },
];
