// OmniRoute image generation provider using public SDK registration contracts.
import type { OpenClawPluginApi } from "openclaw/plugin-sdk/plugin-entry";
import {
  isOmniRouteConfigured,
  isOmniRouteConfiguredAsync,
  resolveOmniRouteApiKey,
} from "./auth.js";
import {
  assertOmniRouteOk,
  OMNIROUTE_JSON_READ_OPTIONS,
  postOmniRouteJson,
  readOmniRouteJson,
  resolveOmniRouteHttpRequestConfig,
} from "./http.js";
import {
  OMNIROUTE_DEFAULT_BASE_URL,
  OMNIROUTE_LABEL,
  OMNIROUTE_PROVIDER_ID,
} from "./models.js";
import { resolveOmniRouteBaseUrl } from "./base-url.js";

type ImageGenerationProvider = Parameters<OpenClawPluginApi["registerImageGenerationProvider"]>[0];
type ImageGenerationRequest = Parameters<ImageGenerationProvider["generateImage"]>[0];
type ImageGenerationResult = Awaited<ReturnType<ImageGenerationProvider["generateImage"]>>;
type GeneratedImageAsset = ImageGenerationResult["images"][number];
type ImageOperation = "generation" | "edit";

const DEFAULT_IMAGE_SIZE = "1024x1024";
const MAX_IMAGE_COUNT = 4;
const MAX_TOTAL_IMAGE_BYTES = 24 * 1024 * 1024;

function requireImageModel(model: string): string {
  const normalized = model.trim();
  if (!normalized) {
    throw new Error(
      "OmniRoute image generation requires an explicit image model. Set the image generation model to a model advertised by OmniRoute's /v1/models endpoint.",
    );
  }
  return normalized;
}

function resolveImageCount(count: number | undefined): number {
  if (typeof count !== "number" || !Number.isFinite(count)) {
    return 1;
  }
  return Math.max(1, Math.min(MAX_IMAGE_COUNT, Math.trunc(count)));
}

function resolveConfiguredBaseUrl(req: ImageGenerationRequest): string {
  return resolveOmniRouteBaseUrl({ config: req.cfg });
}

function requireEditInput(
  inputImages: NonNullable<ImageGenerationRequest["inputImages"]>,
): NonNullable<ImageGenerationRequest["inputImages"]>[number] {
  if (inputImages.length !== 1) {
    throw new Error("OmniRoute image edits require exactly one reference image.");
  }
  const [image] = inputImages;
  if (!image || image.buffer.length === 0) {
    throw new Error("OmniRoute image edits require a non-empty reference image.");
  }
  if (!image.mimeType.toLowerCase().startsWith("image/")) {
    throw new Error("OmniRoute image edits require an image/* reference MIME type.");
  }
  return image;
}

function sniffMimeType(buffer: Buffer): { mimeType: string; extension: string } {
  if (buffer.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]))) {
    return { mimeType: "image/png", extension: "png" };
  }
  if (buffer.subarray(0, 2).equals(Buffer.from([255, 216]))) {
    return { mimeType: "image/jpeg", extension: "jpg" };
  }
  if (buffer.subarray(0, 4).toString("ascii") === "GIF8") {
    return { mimeType: "image/gif", extension: "gif" };
  }
  if (
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  ) {
    return { mimeType: "image/webp", extension: "webp" };
  }
  return { mimeType: "image/png", extension: "png" };
}

function parseImageResponse(
  payload: unknown,
  operation: ImageOperation,
  maxCount: number,
): GeneratedImageAsset[] {
  if (!payload || typeof payload !== "object" || !Array.isArray((payload as { data?: unknown }).data)) {
    throw new Error(`OmniRoute image ${operation} response malformed`);
  }
  const data = (payload as { data: unknown[] }).data;
  if (data.length > maxCount) {
    throw new Error(
      `OmniRoute image ${operation} response returned too many images (maximum ${maxCount})`,
    );
  }
  const images: GeneratedImageAsset[] = [];
  let totalBytes = 0;
  for (const [index, entry] of data.entries()) {
    if (!entry || typeof entry !== "object") {
      throw new Error(`OmniRoute image ${operation} response malformed`);
    }
    const item = entry as { b64_json?: unknown; mime_type?: unknown; revised_prompt?: unknown };
    if (typeof item.b64_json !== "string" || !item.b64_json.trim()) {
      throw new Error(`OmniRoute image ${operation} response missing image data`);
    }
    const buffer = Buffer.from(item.b64_json, "base64");
    if (buffer.length === 0) {
      throw new Error(`OmniRoute image ${operation} response missing image data`);
    }
    totalBytes += buffer.length;
    if (totalBytes > MAX_TOTAL_IMAGE_BYTES) {
      throw new Error(
        `OmniRoute image ${operation} response exceeded ${MAX_TOTAL_IMAGE_BYTES} total image bytes`,
      );
    }
    const detected = sniffMimeType(buffer);
    const mimeType = typeof item.mime_type === "string" && item.mime_type.trim()
      ? item.mime_type.trim()
      : detected.mimeType;
    const image: GeneratedImageAsset = {
      buffer,
      mimeType,
      fileName: `omniroute-image-${index + 1}.${detected.extension}`,
    };
    if (typeof item.revised_prompt === "string" && item.revised_prompt.trim()) {
      image.revisedPrompt = item.revised_prompt;
    }
    images.push(image);
  }
  return images;
}

export function buildOmniRouteImageGenerationProvider(): ImageGenerationProvider {
  return {
    id: OMNIROUTE_PROVIDER_ID,
    label: OMNIROUTE_LABEL,
    isConfigured: ({ cfg, agentDir }) => isOmniRouteConfigured({ cfg, agentDir }),
    isConfiguredAsync: isOmniRouteConfiguredAsync,
    capabilities: {
      generate: {
        maxCount: MAX_IMAGE_COUNT,
        supportsSize: true,
        supportsAspectRatio: false,
        supportsResolution: false,
      },
      edit: {
        enabled: true,
        maxCount: 1,
        maxInputImages: 1,
        supportsSize: true,
        supportsAspectRatio: false,
        supportsResolution: false,
      },
    },
    async generateImage(req) {
      const editInput = req.inputImages?.length ? requireEditInput(req.inputImages) : undefined;
      const model = requireImageModel(req.model);
      const apiKey = await resolveOmniRouteApiKey({
        cfg: req.cfg,
        agentDir: req.agentDir,
        store: req.authStore,
      });
      if (!apiKey) {
        throw new Error("OmniRoute API key missing");
      }

      const providerConfig = req.cfg.models?.providers?.[OMNIROUTE_PROVIDER_ID];
      const http = resolveOmniRouteHttpRequestConfig({
        baseUrl: resolveConfiguredBaseUrl(req),
        defaultBaseUrl: OMNIROUTE_DEFAULT_BASE_URL,
        request: providerConfig?.request,
        defaultHeaders: {
          Accept: "application/json",
          Authorization: `Bearer ${apiKey}`,
        },
        ssrfPolicy: req.ssrfPolicy,
      });
      const maxResponseCount = editInput ? 1 : resolveImageCount(req.count);
      const requestBody = editInput
        ? {
            model,
            prompt: req.prompt,
            image: `data:${editInput.mimeType};base64,${editInput.buffer.toString("base64")}`,
            ...(req.size ? { size: req.size } : {}),
            response_format: "b64_json",
          }
        : {
            model,
            prompt: req.prompt,
            n: maxResponseCount,
            size: req.size ?? DEFAULT_IMAGE_SIZE,
            response_format: "b64_json",
          };
      const operation: ImageOperation = editInput ? "edit" : "generation";
      const request = await postOmniRouteJson({
        url: `${http.baseUrl}/images/${editInput ? "edits" : "generations"}`,
        headers: http.headers,
        body: requestBody,
        timeoutMs: req.timeoutMs,
        ssrfPolicy: http.ssrfPolicy,
        dispatcherPolicy: http.dispatcherPolicy,
      });
      try {
        await assertOmniRouteOk(request.response, `OmniRoute image ${operation} failed`);
        const images = parseImageResponse(
          await readOmniRouteJson(
            request.response,
            `omniroute.image-${operation}`,
            {
              ...OMNIROUTE_JSON_READ_OPTIONS.imageGeneration,
              maxDataArrayItems: maxResponseCount,
            },
          ),
          operation,
          maxResponseCount,
        );
        if (images.length === 0) {
          throw new Error(`OmniRoute image ${operation} response missing image data`);
        }
        return { images, model };
      } finally {
        await request.release();
      }
    },
  };
}
