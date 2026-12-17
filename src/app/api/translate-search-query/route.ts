import { NextRequest, NextResponse } from 'next/server';
import { backendConfig } from '@/lib/config/backend';
import { normalizeApiType } from '@/lib/llm/streamLlmChat';

const stripTrailingSlash = (url: string): string => url.replace(/\/+$/, '');

// 获取环境变量配置 - 优先使用快速LLM配置（解析端点不可用时的兜底）
const getEnvConfig = () => {
  // 优先使用快速LLM配置，用于搜索查询翻译等快速响应场景
  const apiUrl = stripTrailingSlash(process.env.FAST_LLM_API_URL || process.env.LLM_API_URL || process.env.OPENAI_API_URL || 'https://api.openai.com/v1');
  const apiKey = process.env.FAST_LLM_API_KEY || process.env.LLM_API_KEY || process.env.OPENAI_API_KEY;
  const model = process.env.FAST_LLM_MODEL || process.env.LLM_MODEL || 'gpt-3.5-turbo';
  const apiType = normalizeApiType(process.env.FAST_LLM_API_TYPE || process.env.LLM_API_TYPE);

  if (!apiKey) {
    throw new Error('API key not configured. Please set FAST_LLM_API_KEY, LLM_API_KEY or OPENAI_API_KEY in environment variables.');
  }

  // 判断使用的是哪个配置
  const configType = process.env.FAST_LLM_API_KEY ? 'FAST_LLM' : 
                     process.env.LLM_API_KEY ? 'LLM' : 'OPENAI';

  return { apiUrl, apiKey, model, configType, apiType };
};

// 与 /api/chat 同源：先读后端模型设置解析结果（fast 槽，未配置时回落 chat 槽），
// 这样 SkillRouter router 模式下会用网关 Key，而不是 .env 里已失效的直连 Key；
// api_type 决定走 OpenAI 还是 Anthropic 协议（声明式路径与鉴权头都不同）。
const getConfig = async () => {
  try {
    const res = await fetch(backendConfig.joinPath('/api/model-settings/resolve/fast'), {
      method: 'GET',
      headers: { 'Content-Type': 'application/json' },
    });
    if (res.ok) {
      const data = await res.json();
      if (data.success && data.api_key && data.api_url && data.model_name) {
        const apiType = normalizeApiType(data.api_type);
        return {
          apiUrl: stripTrailingSlash(String(data.api_url)),
          apiKey: String(data.api_key),
          model: String(data.model_name),
          apiType,
          configType: `MODEL_SETTINGS_FAST:${apiType}`,
        };
      }
    }
  } catch (error) {
    console.warn('[Translate Search Query API] Failed to fetch model settings from backend, falling back to env vars');
  }
  return getEnvConfig();
};

// 检测是否为英语查询
const isEnglishQuery = (query: string): boolean => {
  const trimmedQuery = query.trim().toLowerCase();
  
  // 检查是否主要包含ASCII字符
  const asciiRatio = (query.match(/[\x00-\x7F]/g) || []).length / query.length;
  
  // 检查常见英语单词
  const commonEnglishWords = [
    'the', 'and', 'or', 'but', 'in', 'on', 'at', 'to', 'for', 'of', 'with', 'by',
    'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been', 'have', 'has', 'had',
    'do', 'does', 'did', 'will', 'would', 'could', 'should', 'can', 'may', 'might',
    'this', 'that', 'these', 'those', 'here', 'there', 'where', 'when', 'how', 'why',
    'what', 'who', 'which', 'video', 'music', 'song', 'movie', 'film', 'show'
  ];
  
  const words = trimmedQuery.split(/\s+/);
  const englishWordCount = words.filter(word => 
    commonEnglishWords.includes(word.replace(/[^\w]/g, ''))
  ).length;
  
  const englishWordRatio = englishWordCount / words.length;
  
  // 如果ASCII比例高且包含英语单词，认为是英语
  return asciiRatio > 0.8 && (englishWordRatio > 0.3 || words.length <= 2);
};

// 生成翻译提示词
const generateTranslationPrompt = (originalQuery: string) => {
  return `You are a professional translator. Please translate the following search query to English for video search purposes.

Requirements:
1. Translate the query to natural, searchable English keywords
2. Keep the core meaning and intent of the original query
3. Make it suitable for video search engines
4. If the query is already in English, return it as-is
5. Only return the translated query, no explanations or additional text

Original query: "${originalQuery}"

Translated query:`;
};

// 转换消息格式
const formatMessages = (prompt: string) => [
  {
    role: 'user',
    content: prompt
  }
];

// 日志记录函数
const logRequest = (originalQuery: string, isEnglish: boolean, taskId: string, config: any) => {
  console.log(`[Translate Search Query API] ${new Date().toISOString()} - Incoming translation request`);
  console.log(`[Translate Search Query API] Task ID: ${taskId}`);
  console.log(`[Translate Search Query API] LLM Configuration Type: ${config.configType}`);
  console.log(`[Translate Search Query API] API URL: ${config.apiUrl}`);
  console.log(`[Translate Search Query API] Model: ${config.model}`);
  console.log(`[Translate Search Query API] Original query: "${originalQuery}"`);
  console.log(`[Translate Search Query API] Query length: ${originalQuery.length} characters`);
  console.log(`[Translate Search Query API] Detected as English: ${isEnglish}`);
  console.log(`[Translate Search Query API] Translation needed: ${!isEnglish}`);
};

const logResponse = (success: boolean, taskId: string, originalQuery: string, translatedQuery?: string, error?: string) => {
  if (success) {
    console.log(`[Translate Search Query API] ${new Date().toISOString()} - Translation completed successfully`);
    console.log(`[Translate Search Query API] Task ID: ${taskId}`);
    console.log(`[Translate Search Query API] Original: "${originalQuery}"`);
    console.log(`[Translate Search Query API] Translated: "${translatedQuery}"`);
    console.log(`[Translate Search Query API] Translation changed: ${originalQuery !== translatedQuery}`);
  } else {
    console.error(`[Translate Search Query API] ${new Date().toISOString()} - Translation failed`);
    console.error(`[Translate Search Query API] Task ID: ${taskId}`);
    console.error(`[Translate Search Query API] Original query: "${originalQuery}"`);
    console.error(`[Translate Search Query API] Error: ${error}`);
  }
};

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { query, taskId } = body as { 
      query: string; 
      taskId: string;
    };

    // 验证请求参数
    if (!query || typeof query !== 'string' || query.trim().length === 0) {
      console.error('[Translate Search Query API] Invalid request: query string is required');
      return NextResponse.json(
        { error: 'Search query string is required' },
        { status: 400 }
      );
    }

    if (!taskId || typeof taskId !== 'string') {
      console.error('[Translate Search Query API] Invalid request: taskId is required');
      return NextResponse.json(
        { error: 'Task ID is required' },
        { status: 400 }
      );
    }

    const trimmedQuery = query.trim();
    const isEnglish = isEnglishQuery(trimmedQuery);
    const config = await getConfig();
    
    logRequest(trimmedQuery, isEnglish, taskId, config);

    // 如果已经是英语，直接返回原查询
    if (isEnglish) {
      console.log(`[Translate Search Query API] Query detected as English, returning original query for task: ${taskId}`);
      logResponse(true, taskId, trimmedQuery, trimmedQuery);
      
      return NextResponse.json({
        success: true,
        originalQuery: trimmedQuery,
        translatedQuery: trimmedQuery,
        isEnglish: true,
        translationNeeded: false
      });
    }

    // 需要翻译，调用LLM
    console.log(`[Translate Search Query API] Non-English query detected, calling ${config.configType} for translation. Task: ${taskId}`);
    
    const prompt = generateTranslationPrompt(trimmedQuery);
    const requestData = {
      model: config.model,
      messages: formatMessages(prompt),
      stream: false,
      temperature: 0.3,
      max_tokens: 200,
    };

    console.log(`[Translate Search Query API] Request model: ${config.model}, temperature: 0.3, max_tokens: 200`);

    // 调用LLM API：按 api_type 选择端点与鉴权（Anthropic 协议是 /v1/messages）
    const isAnthropic = config.apiType === 'anthropic';
    const endpoint = isAnthropic ? `${config.apiUrl}/v1/messages` : `${config.apiUrl}/chat/completions`;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(isAnthropic
        ? { 'x-api-key': config.apiKey, 'Authorization': `Bearer ${config.apiKey}`, 'anthropic-version': '2023-06-01' }
        : { 'Authorization': `Bearer ${config.apiKey}` }),
    };
    const requestBody = isAnthropic
      ? { model: config.model, messages: formatMessages(prompt), max_tokens: 200, temperature: 0.3 }
      : requestData;
    console.log(`[Translate Search Query API] Calling ${config.configType} API: ${endpoint} for task: ${taskId}`);

    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[Translate Search Query API] ${config.configType} API error: ${response.status} - ${errorText} for task: ${taskId}`);
      logResponse(false, taskId, trimmedQuery, undefined, `${config.configType} API error: ${response.status}`);
      
      return NextResponse.json(
        { error: `Translation service error: ${response.status}` },
        { status: response.status }
      );
    }

    const data = await response.json();
    const anthropicText = Array.isArray(data.content)
      ? data.content.map((block: { text?: string }) => block?.text ?? '').join('')
      : '';
    const translatedQuery = (isAnthropic ? anthropicText : data.choices?.[0]?.message?.content)?.trim() || trimmedQuery;

    console.log(`[Translate Search Query API] ${config.configType} translation completed for task: ${taskId}`);
    console.log(`[Translate Search Query API] Original: "${trimmedQuery}" -> Translated: "${translatedQuery}"`);
    console.log(`[Translate Search Query API] Translation quality check - Length ratio: ${(translatedQuery.length / trimmedQuery.length).toFixed(2)}`);
    
    logResponse(true, taskId, trimmedQuery, translatedQuery);

    return NextResponse.json({
      success: true,
      originalQuery: trimmedQuery,
      translatedQuery: translatedQuery,
      isEnglish: false,
      translationNeeded: true
    });

  } catch (error) {
    console.error('[Translate Search Query API] Request processing error:', error);
    const taskId = 'unknown';
    const query = 'unknown';
    logResponse(false, taskId, query, undefined, String(error));
    
    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
} 