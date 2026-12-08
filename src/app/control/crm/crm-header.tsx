import ui from "../ui/ui.module.css";

export function CrmNotReadyNotice() {
  return (
    <div className={ui.notice}>
      The CRM tables are not live on Supabase yet. Run the CRM foundation
      migration (supabase/migrations) in the Supabase SQL Editor, then reload
      this page.
    </div>
  );
}
