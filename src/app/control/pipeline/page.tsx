import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import PipelineBoard, {
  type PipelineContactOption,
  type PipelineDeal,
  type PipelineStage,
} from "./pipeline-board";
import { SquareKanban } from "lucide-react";
import styles from "../ui/ui.module.css";

// Authenticated route: it reads the session and workspace data on every
// request, so it cannot be prerendered. Opt out of instant prerendering
// (Next.js Cache Components) instead of wrapping the data access in Suspense.
export const instant = false;

type PipelineRow = {
  id: string;
  name: string;
  is_default?: boolean;
  archived_at?: string | null;
};

type StageRow = {
  id: string;
  name: string;
  position: number;
  probability: number;
};

type DealRow = {
  id: string;
  stage_id: string;
  contact_id: string | null;
  company_id: string | null;
  title: string;
  value: number | string | null;
  currency: string | null;
  status: string;
  expected_close_date: string | null;
  assigned_to: string | null;
};

type ContactRow = {
  id: string;
  first_name: string;
  last_name: string | null;
};

type CompanyRow = {
  id: string;
  name: string;
};

function contactDisplayName(contact: ContactRow): string {
  return [contact.first_name, contact.last_name]
    .filter((part) => part && part.trim().length > 0)
    .join(" ")
    .trim();
}

export default async function ControlPipelinePage({
  searchParams,
}: {
  searchParams: Promise<{ contact?: string; pipeline?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;
  const params = await searchParams;

  // All live pipelines for the switcher. select("*") so the page keeps
  // working before the Sales migration adds pipelines.archived_at —
  // the field is simply absent (treated as not archived) until then.
  // Ordering puts the default pipeline first, then by position.
  const { data: pipelineData } = await supabase
    .from("pipelines")
    .select("*")
    .eq("workspace_id", workspaceId)
    .order("is_default", { ascending: false })
    .order("position", { ascending: true })
    .order("created_at", { ascending: true });

  const allPipelines = ((pipelineData ?? []) as PipelineRow[]).filter(
    (row) => !row.archived_at,
  );

  // ?pipeline=<id> wins when it names a live pipeline in this
  // workspace; otherwise the default pipeline (first after the
  // ordering above) is the initial selection.
  const pipeline =
    allPipelines.find((row) => row.id === params.pipeline) ??
    allPipelines[0] ??
    null;

  if (!pipeline) {
    return (
      <main className={styles.page}>
        <div className={styles.pageHead}>
          <div className={styles.pageHeadMain}>
            <span className={styles.pageHeadIcon}>
              <SquareKanban size={19} strokeWidth={1.8} />
            </span>
            <h1 className={styles.pageHeadTitle}>Pipeline</h1>
          </div>
        </div>
        <div className={styles.emptyPlain}>
          <p className={styles.emptyPlainTitle}>
            Your pipeline is not set up yet
          </p>
          <p className={styles.emptyPlainText}>
            Once a pipeline is created for this workspace, your deals will
            appear here as a board.
          </p>
        </div>
      </main>
    );
  }

  // Stages, deals and the "Add deal" contact options are independent
  // once the pipeline is known — fetch them together.
  const [{ data: stageData }, { data: dealData }, { data: allContactData }] =
    await Promise.all([
      supabase
        .from("pipeline_stages")
        .select("id, name, position, probability")
        .eq("workspace_id", workspaceId)
        .eq("pipeline_id", pipeline.id)
        .order("position", { ascending: true }),
      supabase
        .from("deals")
        .select(
          "id, stage_id, contact_id, company_id, title, value, currency, status, expected_close_date, assigned_to",
        )
        .eq("workspace_id", workspaceId)
        .eq("pipeline_id", pipeline.id)
        .eq("status", "open")
        .order("created_at", { ascending: false }),
      // Contact options for the "Add deal" form.
      supabase
        .from("contacts")
        .select("id, first_name, last_name")
        .eq("workspace_id", workspaceId)
        .order("first_name", { ascending: true })
        .limit(200),
    ]);

  const stages: PipelineStage[] = ((stageData ?? []) as StageRow[]).map(
    (stage) => ({
      id: stage.id,
      name: stage.name,
      position: stage.position,
      probability: stage.probability,
    }),
  );

  const dealRows = (dealData ?? []) as DealRow[];

  // Resolve contact and company names for the deal cards.
  const contactIds = Array.from(
    new Set(dealRows.map((deal) => deal.contact_id).filter(Boolean)),
  ) as string[];
  const companyIds = Array.from(
    new Set(dealRows.map((deal) => deal.company_id).filter(Boolean)),
  ) as string[];

  // Contact and company name lookups are independent of each other.
  const [{ data: contactData }, { data: companyData }] = await Promise.all([
    contactIds.length > 0
      ? supabase
          .from("contacts")
          .select("id, first_name, last_name")
          .eq("workspace_id", workspaceId)
          .in("id", contactIds)
      : Promise.resolve({ data: null }),
    companyIds.length > 0
      ? supabase
          .from("companies")
          .select("id, name")
          .eq("workspace_id", workspaceId)
          .in("id", companyIds)
      : Promise.resolve({ data: null }),
  ]);

  const contactNames = new Map<string, string>();
  for (const contact of (contactData ?? []) as ContactRow[]) {
    contactNames.set(contact.id, contactDisplayName(contact));
  }

  const companyNames = new Map<string, string>();
  for (const company of (companyData ?? []) as CompanyRow[]) {
    companyNames.set(company.id, company.name);
  }

  // Owner names for the deal quick-view drawer (profiles lookup).
  const ownerIds = Array.from(
    new Set(
      dealRows
        .map((deal) => deal.assigned_to)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const ownerNames = new Map<string, string>();
  if (ownerIds.length > 0) {
    const { data: profileRows } = await supabase
      .from("profiles")
      .select("id, full_name")
      .in("id", ownerIds);
    for (const profile of (profileRows ?? []) as {
      id: string;
      full_name: string | null;
    }[]) {
      ownerNames.set(profile.id, profile.full_name?.trim() || "Team member");
    }
  }

  const deals: PipelineDeal[] = dealRows.map((deal) => ({
    id: deal.id,
    stageId: deal.stage_id,
    title: deal.title,
    value: Number(deal.value ?? 0),
    currency: deal.currency ?? "BDT",
    status: deal.status,
    expectedCloseDate: deal.expected_close_date,
    contactName: deal.contact_id
      ? (contactNames.get(deal.contact_id) ?? null)
      : null,
    companyName: deal.company_id
      ? (companyNames.get(deal.company_id) ?? null)
      : null,
    ownerName: deal.assigned_to
      ? (ownerNames.get(deal.assigned_to) ?? "Team member")
      : null,
  }));

  const contacts: PipelineContactOption[] = (
    (allContactData ?? []) as ContactRow[]
  ).map((contact) => ({
    id: contact.id,
    name: contactDisplayName(contact),
  }));

  // ?contact=<id> preselects that contact in the "Add a deal" form
  // (used by the contact quick-view drawer's "New deal" action). An id
  // that is not among the loaded options is ignored.
  const defaultContactId =
    params.contact && contacts.some((contact) => contact.id === params.contact)
      ? params.contact
      : null;

  return (
    <PipelineBoard
      pipelineName={pipeline.name}
      pipelineId={pipeline.id}
      pipelines={allPipelines.map((row) => ({ id: row.id, name: row.name }))}
      workspaceName={context.workspace.name}
      stages={stages}
      deals={deals}
      contacts={contacts}
      defaultContactId={defaultContactId}
    />
  );
}
