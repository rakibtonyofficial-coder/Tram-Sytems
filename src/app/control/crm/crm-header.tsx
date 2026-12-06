import Link from "next/link";
import styles from "./crm.module.css";
import ui from "../ui/ui.module.css";

export default function CrmHeader({
  kicker,
  title,
  subtitle,
}: {
  kicker: string;
  title: string;
  subtitle: string;
}) {
  return (
    <>
      <div className={styles.header}>
        <div>
          <p className={styles.kicker}>{kicker}</p>
          <h1 className={styles.title}>{title}</h1>
          <p className={styles.subtitle}>{subtitle}</p>
        </div>
      </div>
      <nav className={styles.nav}>
        <Link href="/control/dashboard">Overview</Link>
        <Link href="/control/crm/contacts">Contacts</Link>
        <Link href="/control/crm/companies">Companies</Link>
        <Link href="/control/pipeline">Sales Pipeline</Link>
        <Link href="/control/projects">Projects</Link>
        <Link href="/control/tasks">My Work</Link>
        <Link href="/control/forms">Forms</Link>
        <Link href="/control/invoices">Invoices</Link>
        <Link href="/control/products">Products</Link>
        <Link href="/control/pages">Pages</Link>
        <Link href="/control/funnels">Funnels</Link>
      </nav>
    </>
  );
}

export function CrmNotReadyNotice() {
  return (
    <div className={ui.notice}>
      The CRM tables are not live on Supabase yet. Run the CRM foundation
      migration (supabase/migrations) in the Supabase SQL Editor, then reload
      this page.
    </div>
  );
}
