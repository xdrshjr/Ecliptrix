import React from 'react';
import { act, cleanup, fireEvent, render } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import ProjectThumbnail from '../ProjectThumbnail';
import ProjectCard from '../ProjectCard';
import { LocaleProvider } from '@/contexts/LocaleContext';
import { getTranslations } from '@/lib/i18n';
import { clearThumbnailFailureMemory } from '../thumbnailFailureMemory';

afterEach(() => {
  cleanup();
  clearThumbnailFailureMemory();
  vi.useRealTimers();
});

describe('项目卡片缩略图', () => {
  it('已有封面优先，失败后才尝试项目首片', () => {
    const { container } = render(<ProjectThumbnail projectId="项目/id" updatedAt="时间" coverUrl="/cover.png" />);
    const cover = container.querySelector('img')!;
    expect(cover.getAttribute('src')).toBe('/cover.png');
    fireEvent.error(cover);
    const automatic = container.querySelector('img')!;
    expect(automatic.getAttribute('src')).toBe('/api/video-projects/%E9%A1%B9%E7%9B%AE%2Fid/thumbnail?v=%E6%97%B6%E9%97%B4');
    fireEvent.error(automatic);
    expect(container.querySelector('img')).toBeNull();
  });

  it('自动图 error → 立即占位且不再出现 <img>，推进 30s 仍无重试', () => {
    vi.useFakeTimers();
    const { container } = render(<ProjectThumbnail projectId="p" updatedAt="v" />);
    const first = container.querySelector('img')!;
    fireEvent.error(first);
    expect(container.querySelector('img')).toBeNull();
    act(() => vi.advanceTimersByTime(30000));
    expect(container.querySelector('img')).toBeNull();
    expect(vi.getTimerCount()).toBe(0);
  });

  it('同 (projectId, updatedAt) 重挂载不发 <img>；updatedAt 改变后重新请求一次', () => {
    const first = render(<ProjectThumbnail projectId="p" updatedAt="v" />);
    const image = first.container.querySelector('img')!;
    fireEvent.error(image);
    expect(first.container.querySelector('img')).toBeNull();
    first.unmount();

    const second = render(<ProjectThumbnail projectId="p" updatedAt="v" />);
    expect(second.container.querySelector('img')).toBeNull();
    second.unmount();

    const fresh = render(<ProjectThumbnail projectId="p" updatedAt="v2" />);
    const freshImage = fresh.container.querySelector('img')!;
    expect(freshImage.getAttribute('src')).toBe('/api/video-projects/p/thumbnail?v=v2');
  });

  it('coverUrl 失败仍可尝试自动图一次（未被抑制时）', () => {
    const { container } = render(<ProjectThumbnail projectId="p" updatedAt="v" coverUrl="/cover.png" />);
    fireEvent.error(container.querySelector('img')!);
    const automatic = container.querySelector('img')!;
    expect(automatic.getAttribute('src')).toBe('/api/video-projects/p/thumbnail?v=v');
    expect(automatic.getAttribute('loading')).toBe('lazy');
    expect(automatic.getAttribute('decoding')).toBe('async');
    expect(automatic.getAttribute('alt')).toBe('');
    expect(automatic.getAttribute('aria-hidden')).toBe('true');
  });

  it('卡片图片仍能打开项目，菜单重命名与删除不误触打开', () => {
    localStorage.setItem('ecliptrix-locale', 'zh-CN');
    const t = getTranslations('zh-CN');
    const onOpen = vi.fn(), onRename = vi.fn(), onDelete = vi.fn();
    const project = { id: 'p', name: '测试项目',
      created_at: '2026-11-20', updated_at: '2026-11-20' };
    const view = render(<LocaleProvider><ProjectCard project={project}
      onOpen={onOpen} onRename={onRename} onDelete={onDelete} /></LocaleProvider>);
    fireEvent.click(view.container.querySelector('img')!);
    expect(onOpen).toHaveBeenCalledTimes(1);
    fireEvent.click(view.getByRole('button', { name: t.videoProjects.projectActions }));
    fireEvent.click(view.getByRole('menuitem', { name: t.videoProjects.rename }));
    expect(onRename).toHaveBeenCalledTimes(1);
    fireEvent.click(view.getByRole('button', { name: t.videoProjects.projectActions }));
    fireEvent.click(view.getByRole('menuitem', { name: t.videoProjects.delete }));
    expect(onDelete).toHaveBeenCalledTimes(1);
    expect(onOpen).toHaveBeenCalledTimes(1);
  });
});
