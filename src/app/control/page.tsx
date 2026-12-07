import { redirect } from "next/navigation";

// /control has no page of its own — the dashboard is the home of the
// signed-in app. (Before this existed, visiting /control was a 404.)
export default function ControlIndexPage() {
  redirect("/control/dashboard");
}
