import { useCallback, useRef, useState } from "react";

import type {
  CanonicalProjectCommand,
  LayoutName,
  PageBackground,
  PictureWidget,
  ProjectDocument,
  ResolvedPage
} from "@steadymag/document-model";

import { api, messageFor } from "./client-api.js";
import type { AssetTrayIntent } from "./studio-chrome.js";
import { makePictureWidget, nextWidgetZIndex } from "./widget-factory.js";

type ProjectPage = ProjectDocument["pages"][number];

export interface ImageAsset {
  assetVersionId: string;
  height: number;
  kind: "image";
  variants: { height: number; width: number }[];
  width: number;
}

export interface VideoAsset {
  assetVersionId: string;
  kind: "video";
  mimeType: "video/mp4";
}

export interface MediaControllerOptions {
  assetTrayIntent: AssetTrayIntent | null;
  busy: boolean;
  getCurrentPageId: () => string | null;
  getProjectId: () => string | null;
  layout: LayoutName;
  onBeginUpload: () => void;
  onBackgroundTabChange: (tab: PageBackground["type"] | null) => void;
  onCloseAssetTray: () => void;
  onEndUpload: () => void;
  onNotice: (notice: string) => void;
  onOpenAssetTray: (intent: AssetTrayIntent) => void;
  onPictureCreated: (picture: PictureWidget) => void;
  page: ProjectPage | null;
  projectId: string | null;
  resolvedPage: ResolvedPage | null;
  save: (command: CanonicalProjectCommand) => Promise<boolean>;
}

export const useMediaController = ({
  assetTrayIntent,
  busy,
  getCurrentPageId,
  getProjectId,
  layout,
  onBeginUpload,
  onBackgroundTabChange,
  onCloseAssetTray,
  onEndUpload,
  onNotice,
  onOpenAssetTray,
  onPictureCreated,
  page,
  projectId,
  resolvedPage,
  save
}: MediaControllerOptions) => {
  const [assetLibrary, setAssetLibrary] = useState<ImageAsset[]>([]);
  const [videoLibrary, setVideoLibrary] = useState<VideoAsset[]>([]);
  const assetRequestGenerationRef = useRef(0);
  const videoRequestGenerationRef = useRef(0);

  const dismissAssetTray = useCallback((): void => {
    assetRequestGenerationRef.current += 1;
    onCloseAssetTray();
  }, [onCloseAssetTray]);

  const reset = (): void => {
    assetRequestGenerationRef.current += 1;
    videoRequestGenerationRef.current += 1;
    onCloseAssetTray();
    setAssetLibrary([]);
    setVideoLibrary([]);
  };

  const openAssetTray = async (intent: AssetTrayIntent): Promise<void> => {
    if (busy || !projectId) return;
    const requestGeneration = ++assetRequestGenerationRef.current;
    onOpenAssetTray(intent);
    try {
      const result = await api<{ assets: ImageAsset[] }>("/api/assets/images");
      if (assetRequestGenerationRef.current !== requestGeneration || getProjectId() !== projectId) return;
      setAssetLibrary(result.assets);
    } catch (error) {
      if (assetRequestGenerationRef.current !== requestGeneration || getProjectId() !== projectId) return;
      onCloseAssetTray();
      onNotice(messageFor(error));
    }
  };

  const loadVideoLibrary = async (): Promise<void> => {
    if (!projectId) return;
    const requestGeneration = ++videoRequestGenerationRef.current;
    try {
      const result = await api<{ assets: VideoAsset[] }>("/api/assets/videos");
      if (videoRequestGenerationRef.current !== requestGeneration || getProjectId() !== projectId) return;
      setVideoLibrary(result.assets);
    } catch (error) {
      if (videoRequestGenerationRef.current !== requestGeneration || getProjectId() !== projectId) return;
      onNotice(messageFor(error));
    }
  };

  const uploadImage = async (file: File | null): Promise<ImageAsset | null> => {
    if (!file || busy || !projectId) return null;
    const requestGeneration = ++assetRequestGenerationRef.current;
    onBeginUpload();
    onNotice("Uploading and processing image…");
    try {
      const form = new FormData();
      form.set("image", file);
      const result = await api<{ asset: ImageAsset }>("/api/assets/images", { method: "POST", body: form });
      if (assetRequestGenerationRef.current !== requestGeneration || getProjectId() !== projectId) return null;
      setAssetLibrary((current) => [result.asset, ...current.filter((asset) => asset.assetVersionId !== result.asset.assetVersionId)]);
      onNotice("Image ready.");
      return result.asset;
    } catch (error) {
      if (assetRequestGenerationRef.current !== requestGeneration || getProjectId() !== projectId) return null;
      onNotice(messageFor(error));
    } finally {
      onEndUpload();
    }
    return null;
  };

  const uploadBackgroundImage = async (file: File | null, mode: "image" | "slideshow"): Promise<void> => {
    if (!file || busy || !page || !projectId) return;
    const targetPage = page;
    assetRequestGenerationRef.current += 1;
    onBeginUpload();
    onNotice(mode === "image" ? "Uploading background picture…" : "Uploading slideshow picture…");
    try {
      const form = new FormData();
      form.set("image", file);
      const result = await api<{ asset: ImageAsset }>("/api/assets/images", { method: "POST", body: form });
      if (!ownsTarget(projectId, targetPage.id, getProjectId, getCurrentPageId)) return;
      setAssetLibrary((current) => [result.asset, ...current.filter((asset) => asset.assetVersionId !== result.asset.assetVersionId)]);
      const background = backgroundForImageAsset(targetPage, mode, result.asset.assetVersionId);
      if (await save({ kind: "set-page-background", pageId: targetPage.id, background })) {
        onBackgroundTabChange(mode);
        onNotice(mode === "image" ? "Image background saved." : "Image added to the background slideshow.");
      }
    } catch (error) {
      if (ownsTarget(projectId, targetPage.id, getProjectId, getCurrentPageId)) onNotice(messageFor(error));
    } finally {
      onEndUpload();
    }
  };

  const uploadBackgroundVideo = async (file: File | null): Promise<void> => {
    if (!file || busy || !page || !projectId) return;
    const targetPage = page;
    videoRequestGenerationRef.current += 1;
    onBeginUpload();
    onNotice("Uploading MP4 background…");
    try {
      const form = new FormData();
      form.set("video", file);
      const result = await api<{ asset: VideoAsset }>("/api/assets/videos", { method: "POST", body: form });
      if (!ownsTarget(projectId, targetPage.id, getProjectId, getCurrentPageId)) return;
      setVideoLibrary((current) => [result.asset, ...current.filter((asset) => asset.assetVersionId !== result.asset.assetVersionId)]);
      const saved = await save({
        kind: "set-page-background",
        pageId: targetPage.id,
        background: { type: "video", assetVersionId: result.asset.assetVersionId, fit: "cover" }
      });
      if (saved) {
        onNotice("Video background saved.");
        onBackgroundTabChange(null);
      }
    } catch (error) {
      if (ownsTarget(projectId, targetPage.id, getProjectId, getCurrentPageId)) onNotice(messageFor(error));
    } finally {
      onEndUpload();
    }
  };

  const selectImageAsset = async (asset: { assetVersionId: string }): Promise<void> => {
    if (!page || !resolvedPage || !projectId || !assetTrayIntent) return;
    const targetPageId = page.id;
    if (assetTrayIntent.kind === "slideshow") {
      const background = backgroundForImageAsset(page, "slideshow", asset.assetVersionId);
      if (await save({ kind: "set-page-background", pageId: targetPageId, background })
        && ownsTarget(projectId, targetPageId, getProjectId, getCurrentPageId)) {
        dismissAssetTray();
        onBackgroundTabChange(background.type);
        onNotice("Image added to the background slideshow.");
      }
      return;
    }
    if (assetTrayIntent.kind === "replace-picture") {
      if (await save({
        kind: "set-picture-content",
        pageId: targetPageId,
        widgetId: assetTrayIntent.widgetId,
        assetVersionId: asset.assetVersionId
      }) && ownsTarget(projectId, targetPageId, getProjectId, getCurrentPageId)) {
        dismissAssetTray();
        onNotice("Picture source updated.");
      }
      return;
    }

    const picture = makePictureWidget({
      asset,
      baseCanvas: page.canvas,
      layoutCanvas: resolvedPage.canvas,
      layout,
      zIndex: nextWidgetZIndex(page.widgets, resolvedPage.widgets),
      ordinal: page.widgets.filter((candidate) => candidate.type === "picture").length
    });
    if (await save({ kind: "create-widget", pageId: targetPageId, widget: picture })
      && ownsTarget(projectId, targetPageId, getProjectId, getCurrentPageId)) {
      onPictureCreated(picture);
      dismissAssetTray();
      onNotice(`${picture.name} added to the ${layout} layout.`);
    }
  };

  return {
    assetLibrary,
    dismissAssetTray,
    loadVideoLibrary,
    openAssetTray,
    reset,
    selectImageAsset,
    uploadBackgroundImage,
    uploadBackgroundVideo,
    uploadImage,
    videoLibrary
  };
};

export const backgroundForImageAsset = (
  targetPage: ProjectPage,
  mode: "image" | "slideshow",
  assetVersionId: string
): PageBackground => {
  if (mode === "image") {
    const existing = targetPage.background.type === "image" ? targetPage.background : null;
    return {
      type: "image",
      assetVersionId,
      fit: existing?.fit ?? "cover",
      focalPoint: existing?.focalPoint ?? { x: 0.5, y: 0.5 },
      color: pageBackgroundColor(targetPage.background, targetPage.canvas.background),
      opacity: existing?.opacity ?? 1
    };
  }
  return {
    type: "slideshow",
    assetVersionIds: targetPage.background.type === "slideshow"
      ? [...new Set([...targetPage.background.assetVersionIds, assetVersionId])]
      : [assetVersionId],
    fit: "cover",
    focalPoint: { x: 0.5, y: 0.5 },
    intervalMs: targetPage.background.type === "slideshow" ? targetPage.background.intervalMs : 5_000
  };
};

const ownsTarget = (
  projectId: string,
  pageId: string,
  getProjectId: () => string | null,
  getPageId: () => string | null
): boolean => getProjectId() === projectId && getPageId() === pageId;

const pageBackgroundColor = (background: PageBackground, fallback: string): string =>
  background.type === "color" ? background.color : background.type === "image" ? background.color ?? fallback : fallback;
