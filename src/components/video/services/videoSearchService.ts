import { MaterialItem, MaterialType } from '@/types';
import { reportCredentialMissing } from '@/lib/credentialMissing';
import { VideoEditingLogger } from '../utils';
import { SearchOrientation } from '../types';
import { http, ApiError } from '@/lib/api/http-client';
import { normalizeStorageKey, relativeStorageKey } from '@/lib/video-editing-agent/tools/storageKey';

/**
 * Video Search Service Interface
 * 处理视频搜索相关的API调用和处理
 */
export interface VideoSearchService {
  searchVideos(params: {
    query: string;
    maxVideos: number;
    orientation: SearchOrientation;
  }): Promise<VideoSearchResponse>;
  
  validateSearchQuery(query: string): boolean;
  convertToMaterials(videos: VideoSearchResult[]): MaterialItem[];
  materializeVideo(material: MaterialItem, signal: AbortSignal): Promise<MaterialItem>;
}

/**
 * 视频搜索结果接口
 */
export interface VideoSearchResult {
  id: number;
  title: string;
  author: string;
  width: number;
  height: number;
  duration?: number;
  thumbnail?: string;
  video_url?: string;
  candidate_ref?: string;
  download_mode?: 'manual' | 'router';
  config_revision?: string;
}

/**
 * 视频搜索响应接口
 */
export interface VideoSearchResponse {
  success: boolean;
  videos?: VideoSearchResult[];
  total_found?: number;
  message?: string;
  error?: string;
}

/**
 * Video Search Service Implementation
 * 实现视频搜索服务的具体逻辑
 */
export class VideoSearchServiceImpl implements VideoSearchService {
  private logger: VideoEditingLogger;
  private taskId: string;

  constructor(taskId: string) {
    this.taskId = taskId;
    this.logger = new VideoEditingLogger({
      taskId,
      component: 'VideoSearchService'
    });
  }

  /**
   * 搜索视频
   * @param params - 搜索参数
   * @returns Promise<VideoSearchResponse> - 搜索结果
   */
  async searchVideos(params: {
    query: string;
    maxVideos: number;
    orientation: SearchOrientation;
  }): Promise<VideoSearchResponse> {
    const { query, maxVideos, orientation } = params;

    // 参数验证
    if (!this.validateSearchQuery(query)) {
      const error = 'Search query is invalid or empty';
      this.logger.error('视频搜索参数验证失败', new Error(error), { 
        query,
        queryLength: query.length,
        reason: 'invalid_query'
      });
      return {
        success: false,
        error
      };
    }

    if (maxVideos <= 0 || maxVideos > 100) {
      const error = 'Max videos must be between 1 and 100';
      this.logger.error('视频搜索参数验证失败', new Error(error), { 
        maxVideos,
        reason: 'invalid_max_videos'
      });
      return {
        success: false,
        error
      };
    }

    const startTime = performance.now();
    const originalQuery = query.trim();
    
    // 声明变量以便在catch块中使用
    let finalQuery = originalQuery;
    let translationInfo = {
      translationNeeded: false,
      isEnglish: true,
      originalQuery,
      translatedQuery: originalQuery
    };
    
    this.logger.apiCall('开始视频搜索流程', '/api/video-search', {
      originalQuery,
      maxVideos,
      orientation,
      queryLength: originalQuery.length
    });

    try {
      // 第一步：查询翻译（如果需要）

      this.logger.info('开始查询翻译检查', {
        originalQuery,
        taskId: this.taskId
      });

      const translationStartTime = performance.now();

      try {
        const translationData = await http.post<{
          success: boolean;
          translatedQuery: string;
          translationNeeded: boolean;
          isEnglish: boolean;
          originalQuery: string;
          error?: string;
        }>('/api/translate-search-query', {
          query: originalQuery,
          taskId: this.taskId,
        });

        const translationEndTime = performance.now();

        if (translationData.success) {
          finalQuery = translationData.translatedQuery;
          translationInfo = {
            translationNeeded: translationData.translationNeeded,
            isEnglish: translationData.isEnglish,
            originalQuery: translationData.originalQuery,
            translatedQuery: translationData.translatedQuery
          };

          this.logger.info('查询翻译完成', {
            ...translationInfo,
            translationTime: translationEndTime - translationStartTime,
            queryChanged: originalQuery !== finalQuery
          });
        } else {
          this.logger.warn('查询翻译失败，使用原查询', {
            originalQuery,
            error: translationData.error
          });
        }
      } catch (translationError) {
        this.logger.warn('翻译服务异常，使用原查询', {
          originalQuery,
          error: (translationError as Error).message
        });
      }

      // 第二步：执行视频搜索
      this.logger.info('开始执行视频搜索', {
        finalQuery,
        originalQuery,
        translationUsed: translationInfo.translationNeeded,
        maxVideos,
        orientation
      });

      const searchStartTime = performance.now();
      let data: any;
      try {
        data = await http.post<any>('/api/video-search', {
          query: finalQuery,
          max_videos: maxVideos,
          orientation: orientation,
        });
      } catch (httpError) {
        reportCredentialMissing(httpError);
        const errorMessage = httpError instanceof ApiError
          ? (httpError.message || `HTTP error! status: ${httpError.status}`)
          : (httpError instanceof Error ? httpError.message : String(httpError));

        this.logger.apiError('视频搜索请求', '/api/video-search', httpError as Error, {
          responseTime: performance.now() - startTime,
          status: httpError instanceof ApiError ? httpError.status : undefined,
          query: query.trim()
        });

        return {
          success: false,
          error: errorMessage
        };
      }
      const searchEndTime = performance.now();

      // 验证响应格式
      if (typeof data.success !== 'boolean') {
        const error = 'Invalid response format: missing success field';
        this.logger.error('视频搜索响应格式错误', new Error(error), {
          responseData: data,
          expectedFields: ['success', 'videos', 'total_found']
        });

        return {
          success: false,
          error
        };
      }

      const totalTime = performance.now() - startTime;
      const searchTime = searchEndTime - searchStartTime;

      this.logger.apiComplete('视频搜索', '/api/video-search', data.success, searchTime, {
        totalFound: data.total_found || 0,
        videosCount: data.videos?.length || 0,
        originalQuery,
        finalQuery,
        translationUsed: translationInfo.translationNeeded,
        orientation
      });

      if (data.success && data.videos) {
        // 验证视频数据
        const validatedVideos = this.validateVideoResults(data.videos);
        
        this.logger.info('视频搜索成功', {
          totalFound: data.total_found || 0,
          validVideos: validatedVideos.length,
          invalidVideos: (data.videos.length - validatedVideos.length),
          averageResponseTime: validatedVideos.length > 0 ? totalTime / validatedVideos.length : 0,
          totalTime,
          searchTime,
          originalQuery,
          finalQuery,
          translationUsed: translationInfo.translationNeeded
        });

        return {
          success: true,
          videos: validatedVideos,
          total_found: data.total_found,
          message: data.message
        };
      } else {
        this.logger.warn('视频搜索无结果', {
          originalQuery,
          finalQuery,
          translationUsed: translationInfo.translationNeeded,
          message: data.message,
          totalTime,
          searchTime
        });

        return {
          success: false,
          error: data.message || '搜索失败，请稍后重试',
          total_found: 0
        };
      }

    } catch (error) {
      const errorTime = performance.now();
      this.logger.apiError('视频搜索请求', '/api/video-search', error as Error, {
        responseTime: errorTime - startTime,
        originalQuery,
        finalQuery: finalQuery || originalQuery,
        translationUsed: translationInfo?.translationNeeded || false,
        maxVideos,
        orientation
      });

      return {
        success: false,
        error: error instanceof Error ? error.message : String(error)
      };
    }
  }

  /**
   * 验证搜索查询
   * @param query - 搜索查询字符串
   * @returns boolean - 是否有效
   */
  validateSearchQuery(query: string): boolean {
    if (!query || typeof query !== 'string') {
      this.logger.warn('搜索查询验证失败', { query, reason: 'not_string_or_empty' });
      return false;
    }

    const trimmedQuery = query.trim();
    
    if (trimmedQuery.length === 0) {
      this.logger.warn('搜索查询验证失败', { query, reason: 'empty_after_trim' });
      return false;
    }

    if (trimmedQuery.length < 2) {
      this.logger.warn('搜索查询验证失败', { query, reason: 'too_short', length: trimmedQuery.length });
      return false;
    }

    if (trimmedQuery.length > 200) {
      this.logger.warn('搜索查询验证失败', { query, reason: 'too_long', length: trimmedQuery.length });
      return false;
    }

    // 检查是否包含有效字符（至少包含字母或数字）
    const hasValidChars = /[a-zA-Z0-9\u4e00-\u9fff]/.test(trimmedQuery);
    if (!hasValidChars) {
      this.logger.warn('搜索查询验证失败', { query, reason: 'no_valid_chars' });
      return false;
    }

    this.logger.debug('搜索查询验证通过', { 
      query: trimmedQuery, 
      length: trimmedQuery.length 
    });
    
    return true;
  }

  /**
   * 验证视频结果数据
   * @param videos - 原始视频数据
   * @returns VideoSearchResult[] - 验证后的视频数据
   */
  private validateVideoResults(videos: any[]): VideoSearchResult[] {
    if (!Array.isArray(videos)) {
      this.logger.warn('视频结果不是数组', { videos });
      return [];
    }

    const validatedVideos: VideoSearchResult[] = [];

    videos.forEach((video, index) => {
      const errors: string[] = [];

      // 必需字段验证
      if (typeof video.id !== 'number') {
        errors.push('missing or invalid id');
      }
      if (!video.title || typeof video.title !== 'string') {
        errors.push('missing or invalid title');
      }
      if (!video.author || typeof video.author !== 'string') {
        errors.push('missing or invalid author');
      }
      if (typeof video.width !== 'number' || video.width <= 0) {
        errors.push('missing or invalid width');
      }
      if (typeof video.height !== 'number' || video.height <= 0) {
        errors.push('missing or invalid height');
      }

      if (errors.length === 0) {
        validatedVideos.push({
          id: video.id,
          title: video.title,
          author: video.author,
          width: video.width,
          height: video.height,
          duration: typeof video.duration === 'number' ? video.duration : undefined,
          thumbnail: typeof video.thumbnail === 'string' ? video.thumbnail : undefined,
          video_url: typeof video.video_url === 'string' ? video.video_url : undefined,
          candidate_ref: typeof video.candidate_ref === 'string' ? video.candidate_ref : undefined,
          download_mode: video.download_mode === 'manual' || video.download_mode === 'router' ? video.download_mode : undefined,
          config_revision: typeof video.config_revision === 'string' ? video.config_revision : undefined,
        });
      } else {
        this.logger.warn('视频数据验证失败', { 
          index, 
          videoId: video.id, 
          errors 
        });
      }
    });

    this.logger.info('视频结果验证完成', {
      totalVideos: videos.length,
      validVideos: validatedVideos.length,
      invalidVideos: videos.length - validatedVideos.length
    });

    return validatedVideos;
  }

  /**
   * 将搜索结果转换为素材项
   * @param videos - 视频搜索结果
   * @returns MaterialItem[] - 素材项数组
   */
  convertToMaterials(videos: VideoSearchResult[]): MaterialItem[] {
    this.logger.info('开始转换视频为素材项', { 
      videoCount: videos.length,
      videosDetail: videos.map(v => ({
        id: v.id,
        title: v.title,
        hasVideoUrl: !!v.video_url,
        videoUrl: v.video_url
      }))
    });

    const videosWithUrl = videos.filter(video => video.video_url);
    const videosWithoutUrl = videos.filter(video => !video.video_url);

    if (videosWithoutUrl.length > 0) {
      this.logger.warn('发现无视频URL的视频，将被跳过', {
        skippedCount: videosWithoutUrl.length,
        skippedVideos: videosWithoutUrl.map(v => ({
          id: v.id,
          title: v.title
        }))
      });
    }

    const materials: MaterialItem[] = videosWithUrl.map(video => {
      const material = {
        id: `pexels-${video.id}`,
        name: video.title,
        type: 'video' as MaterialType,
        format: 'mp4',
        size: 0, // 在线视频暂时无法获取准确大小
        duration: video.duration || 0,
        width: video.width,
        height: video.height,
        thumbnailUrl: video.thumbnail,
        url: video.video_url!, // 已经通过filter确保存在
        createdAt: new Date(),
        tags: ['PEXELS', '在线素材', video.author],
        description: `来自PEXELS的视频素材，作者：${video.author}`,
        metadata: { source: 'pexels', sourceId: String(video.id), candidate: true, materialized: false,
          candidateRef: video.candidate_ref, downloadMode: video.download_mode, configRevision: video.config_revision },
      };

      this.logger.debug('单个视频转换完成', {
        originalVideo: {
          id: video.id,
          title: video.title,
          videoUrl: video.video_url
        },
        convertedMaterial: {
          id: material.id,
          name: material.name,
          url: material.url
        }
      });

      return material;
    });

    this.logger.info('视频转换为素材项完成', {
      originalCount: videos.length,
      convertedCount: materials.length,
      skippedCount: videos.length - materials.length,
      materials: materials.map(m => ({ 
        id: m.id, 
        name: m.name, 
        author: m.tags?.[2],
        hasUrl: !!m.url 
      }))
    });

    return materials;
  }

  /** Only explicit selection may create a gateway asset; retries stay manual. */
  async materializeVideo(material: MaterialItem, signal: AbortSignal): Promise<MaterialItem> {
    signal.throwIfAborted();
    const receipt = await http.post<{
      success: boolean; material_id: string; source: string; source_id: string;
      local_url: string; storage_key?: string; size: number; format?: string;
      duration: number; width: number; height: number; download_mode?: string;
    }>('/api/material/materialize-video', { material_id: material.id,
      ...(typeof material.metadata?.candidateRef === 'string' ? { candidate_ref: material.metadata.candidateRef } : {}),
    }, {
      signal,
      // Budget = backend ingest (180s) + asset download (120s) + slack (same as the BFF route).
      timeoutMs: 300_000, retries: 0,
    });
    signal.throwIfAborted();
    const storageKey = normalizeStorageKey(receipt.storage_key)
      ?? (receipt.local_url?.startsWith('/api/storage/files/')
        ? normalizeStorageKey(relativeStorageKey(receipt.local_url)) : undefined);
    if (!receipt.success || receipt.material_id !== material.id || receipt.source !== 'pexels'
      || String(receipt.source_id) !== material.id.slice(7) || !storageKey
      || !receipt.local_url?.startsWith('/api/storage/') || !Number.isFinite(receipt.size) || receipt.size <= 0
      || ![receipt.duration, receipt.width, receipt.height].every(value => Number.isFinite(value) && value > 0)) {
      throw new Error('The video library did not return a usable local video.');
    }
    return { ...material, size: receipt.size, format: receipt.format || material.format,
      duration: receipt.duration, width: receipt.width, height: receipt.height,
      cacheUrl: receipt.local_url, storageKey, cacheStatus: 'ready', downloadProgress: 100,
      metadata: { ...material.metadata, candidate: false, materialized: true,
        ...(receipt.download_mode ? { downloadMode: receipt.download_mode } : {}) },
    };
  }
}

/**
 * 创建视频搜索服务实例的工厂函数
 * @param taskId - 任务ID
 * @returns VideoSearchService实例
 */
export const createVideoSearchService = (taskId: string): VideoSearchService => {
  return new VideoSearchServiceImpl(taskId);
};
