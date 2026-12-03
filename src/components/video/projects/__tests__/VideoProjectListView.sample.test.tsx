/**
 * @vitest-environment node
 *
 * WP-D（AC-D1 / AC-D3）：示例项目的名字不得复用按钮文案。
 *
 * 缺陷：`handleStartFromSample` 原来写 `name: t.videoProjects.startFromSample`，
 * 而这个键的值是按钮文案（「从示例项目开始」/「Start from an example」），
 * 于是项目列表里出现一个名叫「从示例项目开始」的项目，和用户自己的项目无法区分。
 *
 * 采用**源码结构断言**，与同目录 `VideoProjectListView.delete.test.tsx` 一致：
 * 该组件挂载需要真实的 API、路由与通知上下文，而本文件要钉的是
 * **请求体的取值来源**——这是一条可以直接读出来的结构性事实，不是运行时行为。
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const VIEW = resolve(__dirname, '..', 'VideoProjectListView.tsx');
const I18N = resolve(__dirname, '../../../../lib/i18n.ts');

const src = readFileSync(VIEW, 'utf-8');
const i18nSrc = readFileSync(I18N, 'utf-8');

/** `handleStartFromSample` 的函数体。 */
const sampleHandler = src
  .split('const handleStartFromSample = async () => {')[1]
  .split('const handleRenameProject')[0];

/** `fetchAllProjectNames` 的定义体。 */
const probe = src
  .split('const fetchAllProjectNames = useCallback(')[1]
  .split('}, [projects]);')[0];

describe('WP-D · 示例项目命名（AC-D1）', () => {
  it('创建请求体的 name 取自 sampleProjectName，不再取按钮文案', () => {
    expect(sampleHandler).toMatch(/name:\s*uniquifyName\(/);
    expect(sampleHandler).toContain('t.videoProjects.sampleProjectName');
    // 原始 bug 的判据：这一行绝不能再出现。
    expect(sampleHandler).not.toContain('t.videoProjects.startFromSample');
  });

  it('i18n 里 sampleProjectName 与 startFromSample 是两个不同的键', () => {
    expect(i18nSrc).toMatch(/sampleProjectName:\s*'Sample project'/);
    expect(i18nSrc).toMatch(/sampleProjectName:\s*'示例项目'/);
    // 按钮文案保持不变（它还渲染在空态按钮上）。
    expect(i18nSrc).toMatch(/startFromSample:\s*'Start from an example'/);
    expect(i18nSrc).toMatch(/startFromSample:\s*'从示例项目开始'/);
  });

  it('示例段落仍带 origin: \'sample\'（第 1 轮已做对的部分不得回退）', () => {
    expect(sampleHandler).toContain("origin: 'sample' as const");
  });
});

describe('WP-D · 重名探测取未过滤的全量列表（AC-D3）', () => {
  it('探测请求不带 search / category 过滤', () => {
    // 若把当前搜索词或分类带进去，被过滤掉的重名项目就看不见，
    // 会造出两个「示例项目」。
    expect(probe).not.toContain('search');
    expect(probe).not.toContain('category_id');
    expect(probe).toContain('listVideoProjects(');
  });

  it('探测使用后端最大页长 200，而不是默认的 100', () => {
    // 后端 list 接口 `limit: int = Query(100, ge=1, le=200)`。
    expect(probe).toContain('limit: 200');
  });

  it('探测失败不阻塞创建：回落到当前已加载的名字，而不是抛出', () => {
    expect(probe).toContain('catch');
    expect(probe).toContain('projects.map((item) => item.name)');
  });

  it('uniquifyName 来自纯函数模块，组件内不自造副本', () => {
    expect(src).toContain("import { uniquifyName } from './projectName';");
    expect(src).not.toMatch(/function uniquifyName/);
  });
});
