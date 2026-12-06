import {
  SECTION_TYPES,
  createSectionId,
  type PageSection,
  type SectionType,
} from "@/types/control/pages";

const VALID_TYPES = new Set<string>(SECTION_TYPES.map((entry) => entry.value));

/**
 * Parse and sanitize the sections_json payload produced by the
 * section editor. Anything malformed is dropped or coerced so a
 * hand-crafted POST can never store a broken section stack.
 */
export function parseSections(raw: string | null): PageSection[] {
  if (!raw) return [];
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const sections: PageSection[] = [];
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue;
    const record = item as Record<string, unknown>;
    if (typeof record.type !== "string" || !VALID_TYPES.has(record.type)) {
      continue;
    }
    const props =
      typeof record.props === "object" &&
      record.props !== null &&
      !Array.isArray(record.props)
        ? (record.props as Record<string, unknown>)
        : {};
    sections.push({
      id:
        typeof record.id === "string" && record.id.length > 0
          ? record.id
          : createSectionId(),
      type: record.type as SectionType,
      props,
    });
  }
  return sections;
}
