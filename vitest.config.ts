import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    projects: [
      {
        test: {
          name: 'packages',
          environment: 'jsdom',
          include: ['packages/**/*.test.ts'],
          restoreMocks: true,
        },
      },
      {
        test: {
          name: 'web',
          environment: 'node',
          include: ['tests/*.test.ts'],
          restoreMocks: true,
        },
      },
    ],
  },
});
