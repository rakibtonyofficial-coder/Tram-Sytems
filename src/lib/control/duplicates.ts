/**
 * Duplicate-contact detection.
 *
 * Two contacts are "likely duplicates" when they share a normalised
 * email (case-insensitive), a normalised phone (digits only, so
 * formatting differences don't hide a match) or the same full name.
 * Contacts sharing any key are unioned into one group, so A≈B and
 * B≈C surface as a single group of three. Name-only matches are the
 * weakest signal and are labelled as such in the UI.
 */

export type DuplicateCandidate = {
  id: string;
  first_name: string;
  last_name: string | null;
  email: string | null;
  phone: string | null;
};

export type DuplicateGroup<T extends DuplicateCandidate> = {
  members: T[];
  /** Which signals linked this group: "email" | "phone" | "name". */
  matchedOn: string[];
};

export function normalizeEmail(email: string | null): string | null {
  const value = email?.trim().toLowerCase();
  return value ? value : null;
}

/** Digits only; numbers shorter than 7 digits are too weak to match. */
export function normalizePhone(phone: string | null): string | null {
  if (!phone) return null;
  const digits = phone.replace(/\D/g, "");
  return digits.length >= 7 ? digits : null;
}

export function normalizeName(
  firstName: string,
  lastName: string | null
): string | null {
  const value = [firstName, lastName]
    .filter(Boolean)
    .join(" ")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ");
  return value ? value : null;
}

export function findDuplicateGroups<T extends DuplicateCandidate>(
  contacts: T[]
): DuplicateGroup<T>[] {
  const parent = new Map<string, string>();
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root) as string;
    return root;
  };
  const union = (a: string, b: string) => {
    const ra = find(a);
    const rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  for (const contact of contacts) parent.set(contact.id, contact.id);

  const matchedOn = new Map<string, Set<string>>();
  const noteMatch = (id: string, signal: string) => {
    const set = matchedOn.get(id) ?? new Set<string>();
    set.add(signal);
    matchedOn.set(id, set);
  };

  const keyOwners = new Map<string, string>();
  const link = (key: string | null, signal: string, id: string) => {
    if (!key) return;
    const mapKey = `${signal}:${key}`;
    const owner = keyOwners.get(mapKey);
    if (owner) {
      union(owner, id);
      noteMatch(owner, signal);
      noteMatch(id, signal);
    } else {
      keyOwners.set(mapKey, id);
    }
  };

  for (const contact of contacts) {
    link(normalizeEmail(contact.email), "email", contact.id);
    link(normalizePhone(contact.phone), "phone", contact.id);
    link(
      normalizeName(contact.first_name, contact.last_name),
      "name",
      contact.id
    );
  }

  const groups = new Map<string, T[]>();
  for (const contact of contacts) {
    const root = find(contact.id);
    const list = groups.get(root) ?? [];
    list.push(contact);
    groups.set(root, list);
  }

  return [...groups.values()]
    .filter((members) => members.length > 1)
    .map((members) => {
      const signals = new Set<string>();
      for (const member of members) {
        for (const signal of matchedOn.get(member.id) ?? []) {
          signals.add(signal);
        }
      }
      return { members, matchedOn: [...signals] };
    })
    .sort((a, b) => b.members.length - a.members.length);
}
