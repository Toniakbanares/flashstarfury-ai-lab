import { saveAs } from "file-saver";
import { supabase } from "@/integrations/supabase/client";

export type GenerationHistoryItem = {
  id: string;
  user_id: string;
  prompt: string;
  image_url: string | null;
  video_url: string | null;
  result_text: string | null;
  tool_type: string;
  created_at: string;
  author_name: string | null;
};

type RecordGenerationInput = {
  prompt: string;
  toolType: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
  resultText?: string | null;
  isPublic?: boolean;
};

const VIDEO_BUCKET = "generated-videos";

export const canAccessAdminHistory = (userId: string | null, isAdmin: boolean) =>
  Boolean(userId && isAdmin);

export function generationTitle(item: Pick<GenerationHistoryItem, "prompt" | "result_text">): string {
  const lyricTitle = item.result_text?.match(/T[ÍI]TULO:\s*(.+)/i)?.[1]?.trim();
  return lyricTitle || item.prompt.trim() || "Geração sem título";
}

export function generationKind(toolType: string): string {
  const labels: Record<string, string> = {
    image: "Imagem",
    video: "Vídeo",
    "3d": "3D",
    avatar: "Avatar",
    logo: "Logo",
    text: "Texto",
    lyrics: "Letra",
  };
  return labels[toolType] || toolType;
}

function safeFilename(title: string): string {
  return title
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9\s_-]/g, "")
    .trim()
    .replace(/\s+/g, "-")
    .slice(0, 70) || "geracao";
}

export function generationFilename(
  item: Pick<GenerationHistoryItem, "prompt" | "result_text" | "tool_type">,
  mimeType = "",
): string {
  const base = safeFilename(generationTitle(item));
  if (item.tool_type === "lyrics" || item.tool_type === "text") return `${base}.txt`;
  if (item.tool_type === "video") {
    const extension = mimeType.includes("mp4") ? "mp4" : mimeType.includes("quicktime") ? "mov" : "webm";
    return `${base}.${extension}`;
  }
  return `${base}.${mimeType.includes("png") ? "png" : mimeType.includes("webp") ? "webp" : "jpg"}`;
}

async function persistVideo(videoUrl: string, userId: string): Promise<string> {
  try {
    const response = await fetch(videoUrl);
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const blob = await response.blob();
    const mimeType = blob.type || (videoUrl.includes(".mp4") ? "video/mp4" : "video/webm");
    if (!["video/webm", "video/mp4", "video/quicktime"].includes(mimeType)) {
      throw new Error("Formato de vídeo não suportado.");
    }
    const extension = mimeType === "video/mp4" ? "mp4" : mimeType === "video/quicktime" ? "mov" : "webm";
    const path = `${userId}/${crypto.randomUUID()}.${extension}`;
    const { error } = await supabase.storage.from(VIDEO_BUCKET).upload(path, blob, { contentType: mimeType });
    if (error) throw error;
    return path;
  } catch (error) {
    // Remote provider URLs remain usable as a fallback. Local blob URLs do not
    // survive a reload, so those must reach private storage to enter history.
    if (videoUrl.startsWith("blob:")) throw error;
    return videoUrl;
  }
}

export async function recordGeneration(input: RecordGenerationInput): Promise<string | null> {
  const { data: { session } } = await supabase.auth.getSession();
  const userId = session?.user?.id;
  if (!userId) return null;

  const videoUrl = input.videoUrl ? await persistVideo(input.videoUrl, userId) : null;
  const { data, error } = await supabase.from("generations").insert({
    user_id: userId,
    prompt: input.prompt,
    tool_type: input.toolType,
    image_url: input.imageUrl ?? null,
    video_url: videoUrl,
    result_text: input.resultText ?? null,
    is_public: input.isPublic ?? false,
  }).select("id").single();

  if (error) throw error;
  return data.id;
}

async function downloadableUrl(source: string, isVideo: boolean): Promise<string> {
  if (!isVideo || /^(https?:|blob:|data:)/.test(source)) return source;
  const { data, error } = await supabase.storage.from(VIDEO_BUCKET).createSignedUrl(source, 60, {
    download: true,
  });
  if (error || !data?.signedUrl) throw new Error("Não foi possível liberar este vídeo para download.");
  return data.signedUrl;
}

export async function downloadGeneration(item: GenerationHistoryItem): Promise<void> {
  const isText = item.tool_type === "lyrics" || item.tool_type === "text";
  if (isText || (!item.video_url && !item.image_url && item.result_text)) {
    const blob = new Blob([item.result_text || item.prompt], { type: "text/plain;charset=utf-8" });
    saveAs(blob, generationFilename(item));
    return;
  }

  const source = item.video_url || item.image_url;
  if (!source) throw new Error("Esta geração não possui arquivo disponível.");
  const url = await downloadableUrl(source, Boolean(item.video_url));
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 15000);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) throw new Error("O arquivo não está mais disponível para download.");
    const blob = await response.blob();
    saveAs(blob, generationFilename(item, blob.type));
  } catch (error) {
    if (error instanceof DOMException && error.name === "AbortError") {
      throw new Error("O provedor do arquivo demorou demais para responder. Tente novamente.");
    }
    throw error;
  } finally {
    window.clearTimeout(timeout);
  }
}
