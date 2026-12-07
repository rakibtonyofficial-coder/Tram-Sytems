import { getWorkspaceContext } from "@/lib/control/workspace";
import { centsToDollars, formatMoney } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import type { Product } from "@/types/control/invoicing";
import {
  createProduct,
  deleteProduct,
  toggleProductActive,
  updateProduct,
} from "./actions";
import ui from "../ui/ui.module.css";

// Authenticated route: reads the session and workspace data on every request.
export const instant = false;

export default async function ProductsPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const context = await getWorkspaceContext();
  const supabase = await createClient();
  const params = await searchParams;

  const { data, error } = await supabase
    .from("products")
    .select("*")
    .eq("workspace_id", context.workspace.id)
    .order("name")
    .limit(200);

  const products = (data ?? []) as Product[];

  return (
    <main className={ui.page}>
      <header className={ui.header}>
        <div>
          <p className={ui.kicker}>Brand You Brain / Billing</p>
          <h1 className={ui.title}>Products</h1>
          <p className={ui.subtitle}>
            {products.length} product{products.length === 1 ? "" : "s"} in {context.workspace.name}
          </p>
        </div>
      </header>

      {error && (
        <div className={ui.notice}>
          The CRM tables are not live on Supabase yet. Run the CRM foundation
          migration (supabase/migrations) in the Supabase SQL Editor, then reload
          this page.
        </div>
      )}
      {params.error && (
        <div className={ui.error}>
          Something went wrong saving that product. Please check the fields and try again.
        </div>
      )}

      {products.length === 0 && !error ? (
        <div className={ui.empty}>
          <p className={ui.emptyTitle}>No products yet</p>
          <p className={ui.emptyText}>
            Add your services below — they become one-click line items on invoices.
          </p>
        </div>
      ) : (
        <div className={ui.tableWrap}>
          <table className={ui.table}>
            <thead>
              <tr>
                <th>Product</th>
                <th style={{ textAlign: "right" }}>Price</th>
                <th>Status</th>
                <th>Edit</th>
                <th></th>
              </tr>
            </thead>
            <tbody>
              {products.map((product) => (
                <tr key={product.id}>
                  <td>
                    <span className={ui.cellStrong}>{product.name}</span>
                    {product.description && (
                      <div className={ui.cellMuted}>{product.description}</div>
                    )}
                  </td>
                  <td className={ui.mono} style={{ textAlign: "right" }}>
                    {formatMoney(product.price_cents, product.currency)}
                  </td>
                  <td>
                    <span className={`${ui.badge} ${product.is_active ? ui.badgeGreen : ""}`}>
                      {product.is_active ? "active" : "inactive"}
                    </span>
                  </td>
                  <td>
                    <form
                      action={updateProduct}
                      style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}
                    >
                      <input type="hidden" name="id" value={product.id} />
                      <input
                        className={ui.input}
                        name="name"
                        defaultValue={product.name}
                        required
                        style={{ width: 150 }}
                      />
                      <input
                        className={ui.input}
                        name="price"
                        type="number"
                        step="0.01"
                        min="0"
                        defaultValue={centsToDollars(product.price_cents)}
                        style={{ width: 100 }}
                      />
                      <input
                        className={ui.input}
                        name="description"
                        defaultValue={product.description ?? ""}
                        placeholder="Description"
                        style={{ width: 160 }}
                      />
                      <button type="submit" className={`${ui.btnGhost} ${ui.btnSmall}`}>
                        Save
                      </button>
                    </form>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <form action={toggleProductActive}>
                        <input type="hidden" name="id" value={product.id} />
                        <button type="submit" className={`${ui.btnGhost} ${ui.btnSmall}`}>
                          {product.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </form>
                      <form action={deleteProduct}>
                        <input type="hidden" name="id" value={product.id} />
                        <button type="submit" className={`${ui.btnDanger} ${ui.btnSmall}`}>
                          Delete
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <section className={ui.panel}>
        <h2 className={ui.panelTitle}>Add a product</h2>
        <p className={ui.panelHint}>
          Services and packages you can drop onto any invoice.
        </p>
        <form action={createProduct} className={ui.form}>
          <div className={ui.formRow}>
            <label className={ui.field}>
              <span className={ui.label}>Name *</span>
              <input className={ui.input} name="name" required />
            </label>
            <label className={ui.field}>
              <span className={ui.label}>Price (USD)</span>
              <input className={ui.input} name="price" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
          </div>
          <label className={ui.field}>
            <span className={ui.label}>Description</span>
            <textarea className={ui.textarea} name="description" />
          </label>
          <div>
            <button type="submit" className={ui.btnPrimary}>
              Add product
            </button>
          </div>
        </form>
      </section>
    </main>
  );
}
