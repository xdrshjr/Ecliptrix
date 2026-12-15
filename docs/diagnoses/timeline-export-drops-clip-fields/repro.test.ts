/**
 * Repro: useTimelineExport drops audioDetached / transitionIn / transitionOut / cameraMotion
 * (and cacheUrl / storageKey / sentenceSegments) before handing items to TimelineRepository.
 *
 * Run: npx vitest run --config docs/diagnoses/timeline-export-drops-clip-fields/repro.config.ts
 *
 * The hook calls URL.createObjectURL(blob); we spy on it to capture the exact blob
 * the browser would have downloaded.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import { renderHook, act } from "@testing-library/react";
import { getTranslations } from "@/lib/i18n";
import type { TimelineState, MaterialItem } from "@/types";

const notify = vi.hoisted(() => ({
  showSuccess: vi.fn(),
  showError: vi.fn(),
  showWarning: vi.fn(),
  showInfo: vi.fn(),
}));
vi.mock("@/contexts/NotificationContext", () => ({ useNotification: () => notify }));
vi.mock("@/contexts/LocaleContext", () => ({
  useLocale: () => ({ locale: "zh-CN", setLocale: () => {}, t: getTranslations("zh-CN") }),
}));

import { useTimelineExport } from "@/components/video/hooks/useTimelineExport";

const CAMERA = {
  version: 1,
  mode: "2d",
  presetId: "push-in",
  intensity: 1,
  easing: "easeInOut",
  start: { scale: 1, x: 0.5, y: 0.5, roll: 0, rotateX: 0, rotateY: 0, dolly: 0 },
  end: { scale: 1.2, x: 0.5, y: 0.5, roll: 0, rotateX: 0, rotateY: 0, dolly: 0 },
};

function buildTimelineState(): TimelineState {
  return {
    currentTime: 0,
    totalDuration: 10,
    zoomLevel: 1,
    selectedItems: [],
    playbackRate: 1,
    isPlaying: false,
    snapToGrid: true,
    gridSize: 1,
    scrollLeft: 0,
    tracks: [
      {
        id: "video-track-1",
        name: "",
        type: "video",
        height: 80,
        isLocked: false,
        isMuted: false,
        isVisible: true,
        volume: 100,
        order: 1,
        items: [
          {
            id: "clip-1",
            name: "clip.mp4",
            type: "video",
            startTime: 0,
            duration: 5,
            trackId: "video-track-1",
            color: "#111",
            materialId: "mat-vid",
            clipStart: 0,
            clipEnd: 5,
            originalDuration: 10,
            audioDetached: true,
            transitionIn: { type: "fade", duration: 0.5 },
            transitionOut: { type: "dissolve", duration: 0.75 },
            cameraMotion: CAMERA as any,
            cacheUrl: "/api/storage/files/cached_materials/v.mp4",
            storageKey: "video/cached/v.mp4",
            sentenceSegments: {
              sentences: [{ text: "hi", startTime: 0, duration: 1 }],
              total_duration: 1,
              segment_id: "seg-1",
            } as any,
          },
        ],
      },
    ],
  } as TimelineState;
}

const MATERIALS: MaterialItem[] = [
  {
    id: "mat-vid",
    name: "clip.mp4",
    type: "video",
    duration: 10,
    url: "/api/storage/files/video/clip.mp4",
    createdAt: new Date(0),
    format: "mp4",
    size: 1,
  } as MaterialItem,
];

describe("useTimelineExport — clip field preservation (repro)", () => {
  let captured: Blob | null = null;

  beforeEach(() => {
    captured = null;
    notify.showSuccess.mockReset();
    notify.showError.mockReset();
    vi.spyOn(URL, "createObjectURL").mockImplementation((obj: any) => {
      captured = obj as Blob;
      return "blob:test";
    });
    vi.spyOn(URL, "revokeObjectURL").mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => {});
  });

  it("exported JSON keeps audioDetached / transitionIn / transitionOut / cameraMotion / cacheUrl / storageKey / sentenceSegments", async () => {
    const { result } = renderHook(() => useTimelineExport("task-repro"));
    await act(async () => {
      await result.current.exportTimelineToJSON(buildTimelineState(), MATERIALS);
    });
    expect(captured).not.toBeNull();
    const text = await captured!.text();
    const json = JSON.parse(text);
    const item = json.tracks[0].items[0];
    console.log("[REPRO item keys]", Object.keys(item).sort().join(","));
    console.log("[REPRO audioDetached]", item.audioDetached);
    console.log("[REPRO transitionIn]", JSON.stringify(item.transitionIn));
    console.log("[REPRO transitionOut]", JSON.stringify(item.transitionOut));
    console.log("[REPRO cameraMotion]", JSON.stringify(item.cameraMotion));
    console.log("[REPRO cacheUrl]", item.cacheUrl);
    console.log("[REPRO storageKey]", item.storageKey);
    console.log("[REPRO sentenceSegments]", JSON.stringify(item.sentenceSegments));
    expect(item.audioDetached).toBe(true);
    expect(item.transitionIn).toEqual({ type: "fade", duration: 0.5 });
    expect(item.transitionOut).toEqual({ type: "dissolve", duration: 0.75 });
    expect(item.cameraMotion).toEqual(CAMERA);
  });
});
