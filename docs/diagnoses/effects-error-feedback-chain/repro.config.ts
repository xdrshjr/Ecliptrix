import { defineConfig } from 'vitest/config';
import base from '../../../vitest.config';

// 独立诊断入口，不加入默认回归测试集。
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    environment: 'node',
    include: ['docs/diagnoses/effects-error-feedback-chain/repro.test.ts'],
    fileParallelism: false,
  },
});
