import { defineConfig } from 'vitest/config';
import base from '../../../vitest.config';

// 独立诊断入口，不加入默认回归测试集。
export default defineConfig({
  ...base,
  test: {
    ...base.test,
    include: [
      'docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.thinking.test.tsx',
      'docs/diagnoses/agent-thinking-markdown-and-vision-thumbnails/repro.vision.test.ts',
    ],
    fileParallelism: false,
  },
});
