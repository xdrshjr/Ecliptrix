/**
 * sourcingIntent.ts — S1 意图闸门（纯函数、零 IO、零依赖）。
 *
 * 设计基线：docs/plans/agent-realtime-material-sourcing/spec.md §3.2。
 *
 * 为什么需要它：用户剪辑时说「今天的新闻」「最新热点」「真实照片，不要库存图」，
 * 与「随便配个图」是两种完全不同的需求。前者必须走浏览器取真实素材，后者用
 * 图库即可。靠提示词劝阻是概率性的，所以把判定固化成纯函数，一次运行只算一次，
 * 结果同时喂给工具闸门（S3）与提示词（S1），两侧看到的是同一个结论。
 *
 * 三条纪律：
 *  1. **纯函数**：不读设置、不发网络、不看历史消息（历史会被压缩，扫描结果不稳定）。
 *  2. **判定顺序固定**：否定 → 实时 → 真实素材 → 未表态，命中即累加不短路。
 *  3. **可审计**：`reasons` 原样记录命中的词元，测试与日志都能回放判定依据。
 */

export type SourcingTier = 'realtime' | 'evergreen' | 'unspecified';
export type SourcingNeed = 'news' | 'real_photo' | 'real_video' | 'none';

export interface SourcingIntent {
  /** realtime = 必须实时；evergreen = 库存 OK；unspecified = 未表态。 */
  tier: SourcingTier;
  /** 需要什么类型的真实素材。 */
  need: SourcingNeed;
  /** 命中的词元（含 `negated`），便于审计与测试断言。 */
  reasons: string[];
  /** = tier === 'realtime'。 */
  browserRequired: boolean;
  /** = tier !== 'realtime'。 */
  stockAllowed: boolean;
  /** ISO 时间，写入溯源。 */
  decidedAt: string;
}

/** 实时词元（中文 + 英文双表，spec §3.2 第 1 条）。 */
const REALTIME_LEXICON: readonly string[] = [
  '今日', '今天', '最新', '刚刚', '实时', '目前', '现在', '本周', '本月',
  '热点', '热搜', '头条', '新闻', '资讯', '播报', '股价', '汇率', '天气',
  '台风', '地震', '选举', '比赛结果', '发布会', '刚刚发生',
  'today', 'latest', 'breaking', 'live', 'current', 'this week', 'news',
  'headline', 'just happened', 'update',
];

/**
 * 时间锚点与事件类名：两者**同句共现**也判 `realtime`。
 *
 * 单独一个「新闻」已经进 `REALTIME_LEXICON`；这里补的是「本周」类时间词与
 * 「赛事」类事件名的组合，避免把「赛事集锦」这类明确指向当期事件的表达漏掉。
 */
const TIME_ANCHORS: readonly string[] = [
  '今日', '今天', '本周', '本月', '今年', '今晚', '今晨', '昨夜',
  'today', 'tonight', 'this week', 'this month',
];
const EVENT_NOUNS: readonly string[] = [
  '新闻', '发布会', '赛事', '比赛', '选举', '台风', '地震', '财报', '公告',
  'news', 'launch event', 'match', 'election', 'press conference',
];

/** 真实素材词元（spec §3.2 第 2 条）。 */
const REAL_MATERIAL_LEXICON: readonly string[] = [
  '真实照片', '真实图片', '实拍', '现场', '真实现场', '真实视频', '实景', '纪实',
  '不要库存图', '不要网图', 'AI 图不要', 'AI图不要', 'unsplash 不要', 'unsplash不要',
  'real photo', 'real footage', 'actual', 'on-site', 'not stock', 'no ai image',
];

/**
 * 显式否定实时（spec §3.2 第 4 条）：优先级高于实时/真实素材的裸命中。
 *
 * 「不用实时」「随便配个图」「库存图就行」「素材而已」是把需求明确降级成库存，
 * 模型据此可以放心走图库，不必先开浏览器。
 */
const NEGATION_LEXICON: readonly string[] = [
  '不用实时', '不需要实时', '不要求实时', '随便配个图', '随便找张图', '随便找几张',
  '库存图就行', '图库就行', '素材而已', '过期素材也行', '旧的也行',
  'stock is fine', 'no need for real', 'anything works',
];

/** `reasons` 的上限：判定依据不需要无限长，超出的按命中顺序截断。 */
const MAX_REASONS = 12;

function matchAll(text: string, lexicon: readonly string[]): string[] {
  const lower = text.toLowerCase();
  const hits: string[] = [];
  for (const token of lexicon) {
    if (lower.includes(token.toLowerCase())) hits.push(token);
  }
  return hits;
}

function uniq(tokens: readonly string[]): string[] {
  return Array.from(new Set(tokens)).slice(0, MAX_REASONS);
}

/** 真实素材词元决定 `need`；`news` 优先，因为它同时约束配图与配片。 */
function resolveNeed(realtimeHits: readonly string[], realHits: readonly string[]): SourcingNeed {
  const blob = [...realtimeHits, ...realHits].join(' ');
  if (/新闻|资讯|播报|头条|热搜|热点|news|headline|breaking/i.test(blob)) return 'news';
  if (/真实视频|现场|实拍|real footage|actual video/i.test(blob)) return 'real_video';
  if (/真实照片|真实图片|实景|real photo/i.test(blob)) return 'real_photo';
  return 'none';
}

/**
 * 判定一次素材获取的意图层级。
 *
 * 顺序（spec §3.2，命中即累加 reasons，不短路）：
 *  1. 显式否定实时 → `evergreen`（否定优先于 1、2 的裸命中）。
 *  2. 命中实时词元，或「时间锚点 + 事件类名」同句 → `realtime`。
 *  3. 只命中真实素材词元 → `realtime`（用户明确要真实素材）。
 *  4. 其余 → `unspecified`（走默认路径，先用 web_search 探一次）。
 *
 * @param text 用户原话（本轮用户消息，不是整段历史）。
 * @param now  注入的当前时刻；缺省 `new Date()`。只为 `decidedAt` 服务。
 */
export function detectSourcingIntent(text: string, now: Date = new Date()): SourcingIntent {
  const source = String(text ?? '');
  const decidedAt = now.toISOString();
  const denied = matchAll(source, NEGATION_LEXICON);
  if (denied.length > 0) {
    return {
      tier: 'evergreen', need: 'none', reasons: uniq(['negated', ...denied]),
      browserRequired: false, stockAllowed: true, decidedAt,
    };
  }

  const realtimeHits = matchAll(source, REALTIME_LEXICON);
  const realHits = matchAll(source, REAL_MATERIAL_LEXICON);
  // 「时间锚点 + 事件类名」同句：两个表各自命中即成立（同句判定按整句文本近似）。
  const anchored = matchAll(source, TIME_ANCHORS).length > 0
    && matchAll(source, EVENT_NOUNS).length > 0;

  if (realtimeHits.length > 0 || anchored || realHits.length > 0) {
    // 只命中真实素材词元时 reasons 仍要能说清是哪一条（`anchored` 单独标记）。
    const reasons = uniq([...realtimeHits, ...realHits, ...(anchored ? ['time_anchor+event'] : [])]);
    return {
      tier: 'realtime', need: resolveNeed(realtimeHits, realHits), reasons,
      browserRequired: true, stockAllowed: false, decidedAt,
    };
  }

  return {
    tier: 'unspecified', need: 'none', reasons: [],
    browserRequired: false, stockAllowed: true, decidedAt,
  };
}

/** 两位补零。 */
function pad(value: number): string {
  return String(Math.abs(Math.trunc(value))).padStart(2, '0');
}

/**
 * 把时刻渲染成提示词可见的 `{now}`：`2026-11-27 09:59 +09:00`。
 *
 * 时区偏移取**运行环境本地时区**（`Date#getTimezoneOffset`），不硬编码 `+08:00`：
 * 否则非中国时区用户会把「今日」算错一天（spec P2-7）。
 *
 * `getTimezoneOffset()` 返回「UTC − 本地」的分钟数（北京 = -480），故符号取反。
 */
export function formatSourcingNow(now: Date = new Date()): string {
  const offsetMinutes = -now.getTimezoneOffset();
  const sign = offsetMinutes < 0 ? '-' : '+';
  const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} `
    + `${pad(now.getHours())}:${pad(now.getMinutes())}`;
  return `${stamp} ${sign}${pad(offsetMinutes / 60)}:${pad(offsetMinutes % 60)}`;
}

/**
 * 渲染进 L0 `rules` 段的那一行素材顺序（spec §4.1：**不新增第 13 段**）。
 *
 * 文字量由 `systemPrompt.SOURCING_RULE_MAX_CHARS` 断言；这里只负责生成，
 * 不负责预算——预算的作用是让「悄悄写长」在测试里直接变红。
 */
export function sourcingRuleLine(intent: SourcingIntent, now: Date = new Date()): string {
  const head = `- **素材顺序**（${formatSourcingNow(now)}）：`;
  if (intent.tier === 'realtime') {
    return `${head}要实时素材（${intent.need}）先走浏览器原页 → browser_read{media|images} `
      + '→ browser_save_video/image；图库兜底须带 fallback_reason，'
      + '未取到就在终态说明，不得静默替代。';
  }
  if (intent.tier === 'evergreen') {
    return `${head}用户已允许库存 → 直接 search_video / search_image，仍标来源与抓取时间。`;
  }
  return `${head}先 web_search 探一次；要「今天/最新」或候选过期时改走浏览器原页。`;
}
