import { describe, expect, it } from "vitest";
import {
  findDuplicateGroups,
  normalizeEmail,
  normalizeName,
  normalizePhone,
  type DuplicateCandidate,
} from "./duplicates";

function contact(
  id: string,
  overrides: Partial<DuplicateCandidate> = {}
): DuplicateCandidate {
  return {
    id,
    first_name: `Person ${id}`,
    last_name: null,
    email: null,
    phone: null,
    ...overrides,
  };
}

describe("normalizers", () => {
  it("lowercases and trims emails; blanks become null", () => {
    expect(normalizeEmail("  A@Example.COM ")).toBe("a@example.com");
    expect(normalizeEmail("")).toBeNull();
    expect(normalizeEmail(null)).toBeNull();
  });

  it("strips phone formatting and rejects short numbers", () => {
    expect(normalizePhone("+880 1700-000 000")).toBe("8801700000000");
    expect(normalizePhone("(020) 7946 0958")).toBe("02079460958");
    expect(normalizePhone("12345")).toBeNull();
    expect(normalizePhone(null)).toBeNull();
  });

  it("normalises names case- and spacing-insensitively", () => {
    expect(normalizeName("  Rakib ", " TONY")).toBe("rakib tony");
    expect(normalizeName("Rakib", null)).toBe("rakib");
  });
});

describe("findDuplicateGroups", () => {
  it("returns nothing when every contact is distinct", () => {
    const groups = findDuplicateGroups([
      contact("1", { email: "a@x.com" }),
      contact("2", { email: "b@x.com" }),
    ]);
    expect(groups).toEqual([]);
  });

  it("groups by shared email regardless of case", () => {
    const groups = findDuplicateGroups([
      contact("1", { email: "A@x.com" }),
      contact("2", { email: "a@X.com" }),
      contact("3", { email: "other@x.com" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].members.map((m) => m.id)).toEqual(["1", "2"]);
    expect(groups[0].matchedOn).toContain("email");
  });

  it("groups by phone despite different formatting", () => {
    const groups = findDuplicateGroups([
      contact("1", { phone: "+880 1700-000000" }),
      contact("2", { phone: "8801700000000" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].matchedOn).toContain("phone");
  });

  it("unions transitively: A≈B by email, B≈C by name → one group", () => {
    const groups = findDuplicateGroups([
      contact("1", { email: "a@x.com", first_name: "Ann", last_name: "Lee" }),
      contact("2", { email: "a@x.com", first_name: "Bob", last_name: "Ray" }),
      contact("3", { first_name: "bob", last_name: "ray" }),
    ]);
    expect(groups).toHaveLength(1);
    expect(groups[0].members).toHaveLength(3);
    expect(groups[0].matchedOn.sort()).toEqual(["email", "name"]);
  });
});
