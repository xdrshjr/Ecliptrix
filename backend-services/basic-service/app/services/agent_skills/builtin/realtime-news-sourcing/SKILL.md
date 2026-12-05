---
id: realtime-news-sourcing
name: 实时热点素材
description: 抓取今天的热点新闻画面与真实图片，做成视频素材
version: 1
tools: [browser_open, browser_read, browser_save_video, browser_save_image, web_search, web_fetch, download_web_media]
requires: [web, browser]
---
目标：用户要「今天/最新/热点」的真实画面时，从真实页面把图片与视频抓回素材库，再交给剪辑。判断与顺序是硬要求，不是建议。

## 1. 定窗口
先用 `web_search` 或 `web_fetch` 确认事件与来源（至少 2 个独立来源），记下**事件时间**。区分「发布时间」和「检索时间」，不要拿检索当天冒充事件发生日。

## 2. 开原页（首选通道）
对每个来源页 `browser_open` → `browser_read {images:true, media:true}`：
- 视频候选是 `m1…mN`，图片是 `i1…iN`，都只是**闭集 id**。
- 保存用 `browser_save_video {video_id}` / `browser_save_image {image_id}`；**绝不传 URL**。
- 候选带 `unsupported_reason`（HLS/DASH/DRM）表示本轮存不下来：改用该页真实图片，别硬试。
- 登录墙/验证码：互动模式 `browser_request_user` 交给用户；YOLO 直接说明拿不到，不要反复重开同一页。

## 3. 兜底（必须申报）
只有浏览器整段不可用、被挡住、或原页确实没有素材时，才用 `download_web_media` / `fetch_web_image`，并给 `fallback_reason`（`browser_unavailable` / `browser_blocked` / `not_found_after_browser` / `user_approved_stock`）。没有理由会被直接拒绝，且必须先真的开过浏览器。

## 4. 核对与上轨
- `list_materials` 核对入库；`size = 0` 按失败上报。
- 图片先用 `use_skill('still-to-clip')` 转成镜头，再 `add_to_track`。
- `build_credits` 生成来源清单；授权 `unknown` 必须向用户披露，不要替用户判断可否商用。

## 5. 披露
最终消息里说清：哪几条来自原页、抓取时间是什么、哪几条是库存替代及原因。**禁止静默替代**——用了库存就必须说。
