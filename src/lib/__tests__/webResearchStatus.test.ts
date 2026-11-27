import { describe, expect, it } from 'vitest';
import { resolveResearchStatus } from '../webResearchStatus';

describe('网络研究稳定状态', () => {
  it.each([
    ['provider_rejected', 'credentialsRejected'],
    ['provider_rate_limited', 'searchRateLimited'],
    ['provider_quota_exceeded', 'searchQuotaExceeded'],
    ['provider_response_invalid', 'searchResponseInvalid'],
    ['provider_response_too_large', 'searchResponseInvalid'],
    ['provider_request_invalid', 'searchResponseInvalid'],
    ['upstream_timeout', 'searchTimeout'],
    ['upstream_error', 'searchConnectionFailed'],
    ['research_busy', 'connectionBusy'],
  ])('精确码 %s 优先于通用分类', (code, key) => {
    expect(resolveResearchStatus({ error_code: code,
      failure_class: 'configuration', status: 'error' }))
      .toMatchObject({ key, role: 'alert' });
  });
  // §7.6：`upstream_timeout` 同时由搜索/抓取域发出，故只能按调用来源分域。
  it('浏览器域超时不再冒充「搜索服务超时」，搜索域仍用原文案', () => {
    expect(resolveResearchStatus({ error_code: 'upstream_timeout', source: 'browser' }))
      .toMatchObject({ key: 'browserTimeout', role: 'alert' });
    // 反向闸：同一个码在搜索域不得被反噬。
    expect(resolveResearchStatus({ error_code: 'upstream_timeout', source: 'search' }))
      .toMatchObject({ key: 'searchTimeout' });
    // 无来源时保持旧行为（旧调用点逐字不变）。
    expect(resolveResearchStatus({ error_code: 'upstream_timeout' }))
      .toMatchObject({ key: 'searchTimeout' });
  });
  it('重复调用保护不再被说成「网站拒绝」', () => {
    expect(resolveResearchStatus({ error_code: 'blocked_repeat',
      failure_class: 'policy', source: 'browser' }))
      .toMatchObject({ key: 'blockedRepeat', role: 'alert' });
  });
  it('取消优先；未知错误不显示原文', () => {
    expect(resolveResearchStatus({ status: 'cancelled',
      error_code: 'provider_quota_exceeded' })?.key).toBe('stopped');
    expect(resolveResearchStatus({ error_code: 'secret?key=private' })?.key)
      .toBe('error');
    expect(resolveResearchStatus({ status: 'completed' })).toBeNull();
  });
});
