import { getWorkspaceContext } from "@/lib/control/workspace";
import { createClient } from "@/lib/supabase/server";
import PipelineBoard, {
  type PipelineContactOption,
  type PipelineDeal,
  type PipelineStage,
} from "./pipeline-board";
import styles from "../ui/ui.module.css";

// Authenticated route: it reads the session and workspace data on every
// request, so it cannot be prerendered. Opt out of instant prerendering
// (Next.js Cache Components) instead of wrapping the data access in Suspense.
export const instant = false;

type PipelineRow = {
  id: string;
  name: string;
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

export default async function ControlPipelinePage() {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const workspaceId = context.workspace.id;

  // Default pipeline first (is_default = true), falling back to the
  // earliest-positioned pipeline in the workspace.
  const { data: pipelineData } = await supabase
    .from("pipelines")
    .select("id, name")
    .eq("workspace_id", workspaceId)
    .order("is_default", { ascending: false })
    .order("position", { ascending: true })
    .limit(1)
    .maybeSingle();

  const pipeline = pipelineData as PipelineRow | null;

  if (!pipeline) {
    return (
      <main className={styles.page}>
        <div className={styles.header}>
          <div>
            <p className={styles.kicker}>Tram Control / Sales Pipeline</p>
            <h1 className={styles.title}>
              Sales <em>Pipeline</em>
            </h1>
          </div>
        </div>
        <div className={styles.empty}>
          <p className={styles.emptyTitle}>Your pipeline is not set up yet</p>
          <p className={styles.emptyText}>
            Once a pipeline is created for this workspace, your deals will
            appear here as a board.
          </p>
        </div>
      </main>
    );
  }

  const { data: stageData } = await supabase
    .from("pipeline_stages")
    .select("id, name, position, probability")
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipeline.id)
    .order("position", { ascending: true });

  const stages: PipelineStage[] = ((stageData ?? []) as StageRow[]).map(
    (stage) => ({
      id: stage.id,
      name: stage.name,
      position: stage.position,
      probability: stage.probability,
    }),
  );

  const { data: dealData } = await supabase
    .from("deals")
    .select(
      "id, stage_id, contact_id, company_id, title, value, currency, status, expected_close_date",
    )
    .eq("workspace_id", workspaceId)
    .eq("pipeline_id", pipeline.id)
    .eq("status", "open")
    .order("created_at", { ascending: false });

  const dealRows = (dealData ?? []) as DealRow[];

  // Resolve contact and company names for the deal cards.
  const contactIds = Array.from(
    new Set(dealRows.map((deal) => deal.contact_id).filter(Boolean)),
  ) as string[];
  const companyIds = Array.from(
    new Set(dealRows.map((deal) => deal.company_id).filter(Boolean)),
  ) as string[];

  const contactNames = new Map<string, string>();
  if (contactIds.length > 0) {
    const { data: contactData } = await supabase
      .from("contacts")
      .select("id, first_name, last_name")
      .eq("workspace_id", workspaceId)
      .in("id", contactIds);

    for (const contact of (contactData ?? []) as ContactRow[]) {
      contactNames.set(contact.id, contactDisplayName(contact));
    }
  }

  const companyNames = new Map<string, string>();
  if (companyIds.length > 0) {
    const { data: companyData } = await supabase
      .from("companies")
      .select("id, name")
      .eq("workspace_id", workspaceId)
      .in("id", companyIds);

    for (const company of (companyData ?? []) as CompanyRow[]) {
      companyNames.set(company.id, company.name);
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
  }));

  // Contact options for the "Add deal" form.
  const { data: allContactData } = await supabase
    .from("contacts")
    .select("id, first_name, last_name")
    .eq("workspace_id", workspaceId)
    .order("first_name", { ascending: true })
    .limit(200);

  const contacts: PipelineContactOption[] = (
    (allContactData ?? []) as ContactRow[]
  ).map((contact) => ({
    id: contact.id,
    name: contactDisplayName(contact),
  }));

  return (
    <PipelineBoard
      pipelineName={pipeline.name}
      workspaceName={context.workspace.name}
      stages={stages}
      deals={deals}
      contacts={contacts}
    />
  );
}
