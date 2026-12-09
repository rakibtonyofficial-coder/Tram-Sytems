import { NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * Portal file download. The file id is resolved to a storage
 * path ONLY through the get_portal_file_path RPC, which
 * returns a path when the file's project belongs to the
 * signed-in client's portal access (NULL otherwise). The
 * signed URL is then minted with the client's own session —
 * the portal storage SELECT policy scopes it to the same
 * projects — and is valid for two minutes. Storage paths
 * are never rendered into portal pages or links.
 */
export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  const fallback = new URL("/portal/projects", request.url);

  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.redirect(new URL("/portal/login", request.url));
  }

  const { data: storagePath, error } = await supabase.rpc(
    "get_portal_file_path",
    { p_file_id: id }
  );

  if (error || !storagePath) {
    return NextResponse.redirect(fallback);
  }

  const { data: signed } = await supabase.storage
    .from("project-files")
    .createSignedUrl(storagePath as string, 120);

  if (!signed?.signedUrl) {
    return NextResponse.redirect(fallback);
  }

  return NextResponse.redirect(signed.signedUrl);
}
