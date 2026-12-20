import { defineConfig } from 'vitest/config';
import base from '../../../vitest.config';

// 独立诊断入口，不改变项目默认测试集。
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: ['docs/diagnoses/narration-abrupt-cut-no-tail-gap/repro.test.ts'],
  },
});
