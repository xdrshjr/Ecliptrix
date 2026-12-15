/**
 * @vitest-environment node
 *
 * 缺陷：项目编辑/重命名选「未分类」无法保存。
 * 原先前端提交 `category_id: categoryId || null` / `values.category_id ?? null`，
 * 后端把显式 null 当「未提供」跳过 → 200 但分类不变。
 *
 * 修复约定：提交空字符串 `''`（后端以 "" 解除分类），不再发送 null。
 * 沿用同目录 `VideoProjectListView.sample.test.tsx` 的源码结构断言风格。
 */

import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const DIALOG = resolve(__dirname, '..', 'ProjectFormDialog.tsx');
const VIEW = resolve(__dirname, '..', 'VideoProjectListView.tsx');

const dialogSrc = readFileSync(DIALOG, 'utf-8');
const viewSrc = readFileSync(VIEW, 'utf-8');

/** `ProjectFormDialog.handleSubmit` 的函数体。 */
const submitBody = dialogSrc
  .split('const handleSubmit = async (e: React.FormEvent) => {')[1]
  .split('return (')[0];

/** `VideoProjectListView.handleRenameProject` 的函数体。 */
const renameBody = viewSrc
  .split('const handleRenameProject = async (')[1]
  .split('const handleDeleteProject')[0];

describe('「未分类」提交值改为空串（不再发 null）', () => {
  it('ProjectFormDialog 提交 category_id 时「未分类」编码为空字符串', () => {
    // 未分类（categoryId 为 ''）必须得到后端认识的解除信号 ''。
    expect(submitBody).toContain("category_id: categoryId || '',");
    // 回归判据：原 bug 的 null 字面量绝不能再出现。
    expect(submitBody).not.toContain('categoryId || null');
  });

  it('VideoProjectListView.handleRenameProject 把 null 兜底成空串', () => {
    expect(renameBody).toContain("category_id: values.category_id ?? '',");
    expect(renameBody).not.toContain('values.category_id ?? null');
  });

  it('新建路径约定不变（undefined 省略字段，由后端按缺省处理）', () => {
    expect(viewSrc).toContain('category_id: values.category_id || undefined,');
  });
});
