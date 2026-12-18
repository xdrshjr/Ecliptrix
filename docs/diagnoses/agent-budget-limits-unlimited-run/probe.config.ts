import { defineConfig } from 'vitest/config';
import base from '../../../vitest.config';

export default defineConfig({
  ...base,
  test: { ...base.test, include: ['docs/diagnoses/agent-budget-limits-unlimited-run/probe.test.ts'] },
});
