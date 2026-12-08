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
import { CircleDot, Package, Wallet } from "lucide-react";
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
      <header className={ui.pageHead}>
        <div className={ui.pageHeadMain}>
          <span className={ui.pageHeadIcon}>
            <Package size={19} strokeWidth={1.8} />
          </span>
          <h1 className={ui.pageHeadTitle}>Products</h1>
        </div>
        <a href="#add-product" className={ui.btnPrimary}>
          Add product
        </a>
      </header>

      <p className={ui.summaryLine}>
        <strong>{products.length}</strong> product
        {products.length === 1 ? "" : "s"} in {context.workspace.name}
      </p>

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
        <div className={ui.emptyPlain}>
          <p className={ui.emptyPlainTitle}>No products yet</p>
          <p className={ui.emptyPlainText}>
            Add your services below — they become one-click line items on invoices.
          </p>
        </div>
      ) : (
        <div className={ui.dbWrap}>
          <table className={ui.dbTable}>
            <colgroup>
              <col style={{ minWidth: 220 }} />
              <col style={{ minWidth: 110 }} />
              <col style={{ minWidth: 100 }} />
              <col style={{ minWidth: 430 }} />
              <col style={{ minWidth: 170 }} />
            </colgroup>
            <thead>
              <tr>
                <th>
                  <span className={ui.dbTh}>
                    <Package size={13} /> Product
                  </span>
                </th>
                <th style={{ textAlign: "right" }}>
                  <span className={ui.dbTh}>
                    <Wallet size={13} /> Price
                  </span>
                </th>
                <th>
                  <span className={ui.dbTh}>
                    <CircleDot size={13} /> Status
                  </span>
                </th>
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
                      <button type="submit" className={ui.btnQuiet}>
                        Save
                      </button>
                    </form>
                  </td>
                  <td>
                    <div style={{ display: "flex", gap: 6 }}>
                      <form action={toggleProductActive}>
                        <input type="hidden" name="id" value={product.id} />
                        <button type="submit" className={ui.btnQuiet}>
                          {product.is_active ? "Deactivate" : "Activate"}
                        </button>
                      </form>
                      <form action={deleteProduct}>
                        <input type="hidden" name="id" value={product.id} />
                        <button type="submit" className={ui.btnQuietDanger}>
                          Delete
                        </button>
                      </form>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr>
                <td colSpan={5} style={{ padding: 0, borderBottom: "none" }}>
                  <a href="#add-product" className={ui.ghostRow}>
                    + New product
                  </a>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}

      <section
        className={ui.plainSection}
        id="add-product"
        style={{ scrollMarginTop: 90 }}
      >
        <h2 className={ui.plainSectionTitle}>Add a product</h2>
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
