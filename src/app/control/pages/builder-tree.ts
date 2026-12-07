import {
  columnsLayoutRatios,
  createSectionId,
  propColumns,
  resizeColumns,
  type PageSection,
} from "@/types/control/pages";

/**
 * Tree helpers for the page builder. The section tree is two levels
 * deep at most: top-level blocks, and child blocks inside a
 * "columns" block's props.columns cells. Every helper is pure —
 * it returns a new sections array and never mutates its input.
 */

export type Selection = {
  id: string;
  /** The columns block that owns the selected block, or null when
   *  the selected block is top-level. */
  parentId: string | null;
};

export const ROOT_CONTAINER = "root";

export function columnContainerId(sectionId: string, columnIndex: number) {
  return `col:${sectionId}:${columnIndex}`;
}

export function parseColumnContainer(
  containerId: string
): { sectionId: string; columnIndex: number } | null {
  if (!containerId.startsWith("col:")) return null;
  const rest = containerId.slice(4);
  const splitAt = rest.lastIndexOf(":");
  if (splitAt < 0) return null;
  const columnIndex = Number(rest.slice(splitAt + 1));
  if (!Number.isInteger(columnIndex) || columnIndex < 0) return null;
  return { sectionId: rest.slice(0, splitAt), columnIndex };
}

export type LocatedBlock = {
  section: PageSection;
  /** The owning columns block when the block is a child. */
  parent: PageSection | null;
  columnIndex: number | null;
  /** Index within its container list. */
  index: number;
  containerId: string;
};

/** Find any block (top-level or column child) by id. */
export function locateBlock(
  sections: PageSection[],
  id: string
): LocatedBlock | null {
  for (const section of sections) {
    if (section.id === id) {
      return {
        section,
        parent: null,
        columnIndex: null,
        index: sections.indexOf(section),
        containerId: ROOT_CONTAINER,
      };
    }
    if (section.type === "columns") {
      const columns = propColumns(section.props);
      for (let columnIndex = 0; columnIndex < columns.length; columnIndex += 1) {
        const index = columns[columnIndex].findIndex((child) => child.id === id);
        if (index >= 0) {
          return {
            section: columns[columnIndex][index],
            parent: section,
            columnIndex,
            index,
            containerId: columnContainerId(section.id, columnIndex),
          };
        }
      }
    }
  }
  return null;
}

/**
 * Flatten the tree into drag containers: the root list plus one
 * container per column cell. Values are the live block objects.
 */
export function listContainers(
  sections: PageSection[]
): Map<string, PageSection[]> {
  const containers = new Map<string, PageSection[]>();
  containers.set(ROOT_CONTAINER, [...sections]);
  for (const section of sections) {
    if (section.type !== "columns") continue;
    const columns = propColumns(section.props);
    columns.forEach((children, columnIndex) => {
      containers.set(columnContainerId(section.id, columnIndex), [...children]);
    });
  }
  return containers;
}

/** Rebuild the sections tree from a containers map (inverse of
 *  listContainers). Column cells not present in the map keep their
 *  stored children. */
export function withContainers(
  sections: PageSection[],
  containers: Map<string, PageSection[]>
): PageSection[] {
  const root = containers.get(ROOT_CONTAINER) ?? sections;
  return root.map((section) => {
    if (section.type !== "columns") return section;
    const count = columnsLayoutRatios(section.props.layout).length;
    const columns = propColumns(section.props, count).map((children, i) => {
      const fromMap = containers.get(columnContainerId(section.id, i));
      return fromMap ?? children;
    });
    return { ...section, props: { ...section.props, columns } };
  });
}

function mapBlock(
  sections: PageSection[],
  id: string,
  fn: (section: PageSection) => PageSection
): PageSection[] {
  return sections.map((section) => {
    if (section.id === id) return fn(section);
    if (section.type === "columns") {
      const columns = propColumns(section.props);
      let changed = false;
      const nextColumns = columns.map((children) =>
        children.map((child) => {
          if (child.id !== id) return child;
          changed = true;
          return fn(child);
        })
      );
      if (changed) {
        return { ...section, props: { ...section.props, columns: nextColumns } };
      }
    }
    return section;
  });
}

/** Patch a block's props anywhere in the tree. Changing a columns
 *  block's layout also resizes its columns array to match. */
export function patchBlockProps(
  sections: PageSection[],
  id: string,
  patch: Record<string, unknown>
): PageSection[] {
  return mapBlock(sections, id, (section) => {
    const props = { ...section.props, ...patch };
    if (section.type === "columns" && "layout" in patch) {
      const count = columnsLayoutRatios(patch.layout).length;
      props.columns = resizeColumns(propColumns(section.props), count);
    }
    return { ...section, props };
  });
}

export function patchBlockItems(
  sections: PageSection[],
  id: string,
  items: Record<string, string>[]
): PageSection[] {
  return mapBlock(sections, id, (section) => ({
    ...section,
    props: { ...section.props, items },
  }));
}

export function removeBlock(
  sections: PageSection[],
  id: string
): PageSection[] {
  const located = locateBlock(sections, id);
  if (!located) return sections;
  const containers = listContainers(sections);
  const list = containers.get(located.containerId);
  if (!list) return sections;
  containers.set(
    located.containerId,
    list.filter((entry) => entry.id !== id)
  );
  return withContainers(sections, containers);
}

/** Move a block up/down within its own container. */
export function moveBlock(
  sections: PageSection[],
  id: string,
  direction: -1 | 1
): PageSection[] {
  const located = locateBlock(sections, id);
  if (!located) return sections;
  const containers = listContainers(sections);
  const list = containers.get(located.containerId);
  if (!list) return sections;
  const target = located.index + direction;
  if (target < 0 || target >= list.length) return sections;
  const next = [...list];
  const [moved] = next.splice(located.index, 1);
  next.splice(target, 0, moved);
  containers.set(located.containerId, next);
  return withContainers(sections, containers);
}

/** Insert a block into a container at an index (clamped). */
export function insertBlock(
  sections: PageSection[],
  containerId: string,
  block: PageSection,
  index?: number
): PageSection[] {
  if (block.type === "columns" && containerId !== ROOT_CONTAINER) {
    return sections; // columns never nest
  }
  const containers = listContainers(sections);
  const list = containers.get(containerId);
  if (!list) return sections;
  const next = [...list];
  const at =
    index === undefined
      ? next.length
      : Math.max(0, Math.min(index, next.length));
  next.splice(at, 0, block);
  containers.set(containerId, next);
  return withContainers(sections, containers);
}

/** Deep-clone a block with fresh ids (children included). */
export function cloneBlock(section: PageSection): PageSection {
  const clone: PageSection = {
    ...section,
    id: createSectionId(),
    props: { ...section.props },
  };
  if (section.type === "columns") {
    clone.props = {
      ...clone.props,
      columns: propColumns(section.props).map((children) =>
        children.map((child) => cloneBlock(child))
      ),
    };
  } else if (Array.isArray(section.props.items)) {
    clone.props = {
      ...clone.props,
      items: (section.props.items as Record<string, unknown>[]).map(
        (item) => ({ ...item })
      ),
    };
  }
  return clone;
}

/** Duplicate a block in place (right after the original, same
 *  container). Returns the new tree and the clone, or null. */
export function duplicateBlock(
  sections: PageSection[],
  id: string
): { sections: PageSection[]; clone: PageSection } | null {
  const located = locateBlock(sections, id);
  if (!located) return null;
  const clone = cloneBlock(located.section);
  return {
    sections: insertBlock(sections, located.containerId, clone, located.index + 1),
    clone,
  };
}
