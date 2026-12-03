/**
 * WP-D（AC-D2）：`uniquifyName` 纯函数。
 *
 * 背景：示例项目原来直接复用按钮文案当项目名（`startFromSample`），
 * 于是列表里出现一个叫「从示例项目开始」的项目。改成专用名之后，
 * 第二个问题浮出来——连点两次会出现两个同名项目，所以需要序号。
 *
 * 这里只测纯函数：不读 localStorage、不发请求，所以没有任何 mock。
 */

import { describe, expect, it } from 'vitest';
import { uniquifyName } from './projectName';

describe('uniquifyName', () => {
  it('空列表：原名返回', () => {
    expect(uniquifyName([], '示例项目')).toBe('示例项目');
  });

  it('无重名：原名返回', () => {
    expect(uniquifyName(['其它项目', '第三个'], '示例项目')).toBe('示例项目');
  });

  it('重名一次：追加序号 2', () => {
    expect(uniquifyName(['示例项目'], '示例项目')).toBe('示例项目 2');
  });

  it('重名三次：追加序号 3', () => {
    // 序号不跳过已被占用的槽位。
    expect(uniquifyName(['示例项目', '示例项目 2'], '示例项目')).toBe('示例项目 3');
  });

  it('中间有空洞时复用最小的空位', () => {
    expect(uniquifyName(['示例项目', '示例项目 3'], '示例项目')).toBe('示例项目 2');
  });

  it('序号与英文名同样工作', () => {
    expect(uniquifyName(['Sample project'], 'Sample project')).toBe('Sample project 2');
  });

  it('比较前先 trim：带空白的旧名也算重名', () => {
    expect(uniquifyName(['  示例项目  '], '示例项目')).toBe('示例项目 2');
  });

  it('base 自身前后空白被去掉', () => {
    expect(uniquifyName([], '  示例项目  ')).toBe('示例项目');
  });

  it('空串/纯空白 base 原样返回，不造出 " 2" 这种名字', () => {
    expect(uniquifyName(['a', 'b'], '')).toBe('');
    expect(uniquifyName(['a', 'b'], '   ')).toBe('   ');
  });

  it('不修改入参', () => {
    const existing = ['示例项目'];
    uniquifyName(existing, '示例项目');
    expect(existing).toEqual(['示例项目']);
  });

  it('序号用尽后（99）不再探测，返回 100 而不是死循环', () => {
    const existing = ['示例项目'];
    for (let n = 2; n <= 99; n += 1) existing.push(`示例项目 ${n}`);
    expect(uniquifyName(existing, '示例项目')).toBe('示例项目 100');
  });
});
