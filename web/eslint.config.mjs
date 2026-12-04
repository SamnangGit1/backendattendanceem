import nextCoreVitals from 'eslint-config-next/core-web-vitals';
import nextTypescript from 'eslint-config-next/typescript';

const config = [
  ...nextCoreVitals,
  ...nextTypescript,
  { ignores: ['.next/**', 'node_modules/**', 'next-env.d.ts'] },
  { rules: { '@typescript-eslint/no-explicit-any': 'off', 'react-hooks/exhaustive-deps': 'warn', 'react-hooks/set-state-in-effect': 'off' } },
];
export default config;
