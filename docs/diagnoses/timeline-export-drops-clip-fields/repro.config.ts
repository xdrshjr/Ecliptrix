import { defineConfig } from 'vitest/config';
import base from '../../../vitest.config';

// 独立诊断入口，不加入默认回归测试集。
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['docs/diagnoses/timeline-export-drops-clip-fields/repro.test.ts'],
    fileParallelism: false,
  },
});
