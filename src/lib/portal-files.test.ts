import { describe, expect, it } from "vitest";
import {
  PORTAL_MAX_FILE_BYTES,
  portalFileDisplayName,
  portalFileSizeProblem,
  portalStoragePath,
  sanitizePortalFilename,
} from "./portal-files";

describe("sanitizePortalFilename", () => {
  it("keeps a plain file name untouched", () => {
    expect(sanitizePortalFilename("Homepage-banner_v2.png")).toBe(
      "Homepage-banner_v2.png"
    );
  });

  it("strips directory components (both separators)", () => {
    expect(sanitizePortalFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizePortalFilename("C:\\Users\\x\\brief.docx")).toBe(
      "brief.docx"
    );
  });

  it("replaces unsafe characters and collapses dashes", () => {
    expect(sanitizePortalFilename("my file (final)!!.pdf")).toBe(
      "my-file-final-.pdf"
    );
  });

  it("never returns an empty or dot-leading name", () => {
    expect(sanitizePortalFilename("...")).toBe("file");
    expect(sanitizePortalFilename("")).toBe("file");
    expect(sanitizePortalFilename("---")).toBe("file");
  });
});

describe("portalFileDisplayName", () => {
  it("uses the base name and falls back for blanks", () => {
    expect(portalFileDisplayName("a/b/Logo Final.png")).toBe("Logo Final.png");
    expect(portalFileDisplayName("   ")).toBe("Untitled file");
  });
});

describe("portalFileSizeProblem", () => {
  it("accepts sizes within the cap", () => {
    expect(portalFileSizeProblem(1)).toBeNull();
    expect(portalFileSizeProblem(PORTAL_MAX_FILE_BYTES)).toBeNull();
  });

  it("rejects empty and oversized files", () => {
    expect(portalFileSizeProblem(0)).toBe("empty");
    expect(portalFileSizeProblem(-5)).toBe("empty");
    expect(portalFileSizeProblem(PORTAL_MAX_FILE_BYTES + 1)).toBe("too_large");
  });
});

describe("portalStoragePath", () => {
  it("builds the <workspace>/<project>/<ts>-<name> shape", () => {
    expect(
      portalStoragePath("ws-1", "pr-2", "My Brief.pdf", 1700000000000)
    ).toBe("ws-1/pr-2/1700000000000-My-Brief.pdf");
  });
});
