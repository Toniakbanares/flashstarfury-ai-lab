import { describe, expect, it } from "vitest";
import { canAccessAdminHistory, generationFilename, generationTitle } from "@/lib/generationHistory";

describe("Admin generation history", () => {
  it("allows only a signed-in administrator to open all users' history", () => {
    expect(canAccessAdminHistory("admin-id", true)).toBe(true);
    expect(canAccessAdminHistory(null, true)).toBe(false);
    expect(canAccessAdminHistory("user-id", false)).toBe(false);
  });

  it("uses the lyric title when one is present", () => {
    expect(generationTitle({ prompt: "escreva uma canção", result_text: "TÍTULO: Depois da Chuva\n\n[Verso]" })).toBe("Depois da Chuva");
  });

  it("uses the prompt as title for images and videos", () => {
    expect(generationTitle({ prompt: "Cidade flutuante ao amanhecer", result_text: null })).toBe("Cidade flutuante ao amanhecer");
  });

  it("creates a safe text download named after the lyric", () => {
    expect(generationFilename({ prompt: "canção", result_text: "TÍTULO: Ação & Reação", tool_type: "lyrics" })).toBe("Acao-Reacao.txt");
  });

  it("uses the real video format in the download filename", () => {
    expect(generationFilename({ prompt: "Meu vídeo", result_text: null, tool_type: "video" }, "video/mp4")).toBe("Meu-video.mp4");
  });
});
