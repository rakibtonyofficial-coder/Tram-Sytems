import { getWorkspaceContext } from "@/lib/control/workspace";
import { centsToDollars, formatMoney } from "@/lib/control/invoicing";
import { createClient } from "@/lib/supabase/server";
import type { Product } from "@/types/control/invoicing";
import CrmHeader, { CrmNotReadyNotice } from "../crm/crm-header";
import {
  createProduct,
  deleteProduct,
  toggleProductActive,
  updateProduct,
} from "./actions";
import styles from "../crm/crm.module.css";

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
    <main className={styles.shell}>
      <CrmHeader
        kicker="Tram Control / Billing"
        title="Products"
        subtitle={`${products.length} product${products.length === 1 ? "" : "s"} in ${context.workspace.name}`}
      />

      {error && <CrmNotReadyNotice />}
      {params.error && (
        <div className={styles.notice}>
          Something went wrong saving that product. Please check the fields and try again.
        </div>
      )}

      <section className={styles.panel}>
        {products.length === 0 && !error ? (
          <div className={styles.empty}>
            No products yet. Add your services below — they become one-click line items on invoices.
          </div>
        ) : (
          <div style={{ overflowX: "auto" }}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Product</th>
                  <th>Price</th>
                  <th>Status</th>
                  <th>Edit</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {products.map((product) => (
                  <tr key={product.id}>
                    <td>
                      <strong style={{ color: "#fff" }}>{product.name}</strong>
                      {product.description && (
                        <div className={styles.muted}>{product.description}</div>
                      )}
                    </td>
                    <td>{formatMoney(product.price_cents, product.currency)}</td>
                    <td>
                      <span className={styles.badge}>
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
                          className={styles.input}
                          name="name"
                          defaultValue={product.name}
                          required
                          style={{ width: 150 }}
                        />
                        <input
                          className={styles.input}
                          name="price"
                          type="number"
                          step="0.01"
                          min="0"
                          defaultValue={centsToDollars(product.price_cents)}
                          style={{ width: 100 }}
                        />
                        <input
                          className={styles.input}
                          name="description"
                          defaultValue={product.description ?? ""}
                          placeholder="Description"
                          style={{ width: 160 }}
                        />
                        <button type="submit" className={styles.buttonSecondary}>
                          Save
                        </button>
                      </form>
                    </td>
                    <td>
                      <div style={{ display: "flex", gap: 6 }}>
                        <form action={toggleProductActive}>
                          <input type="hidden" name="id" value={product.id} />
                          <button type="submit" className={styles.buttonSecondary}>
                            {product.is_active ? "Deactivate" : "Activate"}
                          </button>
                        </form>
                        <form action={deleteProduct}>
                          <input type="hidden" name="id" value={product.id} />
                          <button type="submit" className={styles.buttonSecondary}>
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
      </section>

      <section className={styles.panel}>
        <h2 style={{ marginTop: 0 }}>Add a product</h2>
        <form action={createProduct}>
          <div className={styles.formGrid}>
            <label className={styles.field}>
              Name *
              <input className={styles.input} name="name" required />
            </label>
            <label className={styles.field}>
              Price (USD)
              <input className={styles.input} name="price" type="number" step="0.01" min="0" defaultValue="0" />
            </label>
          </div>
          <label className={styles.field} style={{ marginBottom: 12 }}>
            Description
            <textarea className={styles.textarea} name="description" />
          </label>
          <button type="submit" className={styles.button}>
            Add product
          </button>
        </form>
      </section>
    </main>
  );
}
