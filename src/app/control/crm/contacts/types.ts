import type { Contact } from "@/types/control/crm";

// CRM Depth (spec Module 02) fields. The base Contact type lives in the
// shared @/types/control/crm module; the depth columns from migration
// 20261207001000_crm_depth.sql are layered on locally here so the shared
// types file stays untouched. Until that migration is live the extra
// fields are simply absent at runtime — code reads them defensively
// (?? null / ?.) and writes fall back to the legacy payload.

export type SocialProfiles = {
  linkedin?: string;
  facebook?: string;
  instagram?: string;
  [key: string]: string | undefined;
};

export type LeadStatus =
  | "new"
  | "contacted"
  | "qualified"
  | "unqualified"
  | "nurturing"
  | "converted"
  | "lost";

export type ContactDepth = Contact & {
  secondary_phone: string | null;
  address: string | null;
  city: string | null;
  country: string | null;
  website: string | null;
  social_profiles: SocialProfiles | null;
  department: string | null;
  lead_status: LeadStatus | null;
  lead_score: number | null;
  budget: number | null;
  requirements: string | null;
  expected_timeline: string | null;
  archived_at: string | null;
  last_contacted_at: string | null;
};

export type TagColor = "purple" | "green" | "amber" | "red" | "neutral";

export type Tag = {
  id: string;
  workspace_id: string;
  name: string;
  color: TagColor;
  created_at: string;
};

export const TAG_COLORS: TagColor[] = [
  "purple",
  "green",
  "amber",
  "red",
  "neutral",
];

export function socialValue(
  contact: Pick<ContactDepth, "social_profiles">,
  key: "linkedin" | "facebook" | "instagram"
): string {
  return contact.social_profiles?.[key] ?? "";
}
