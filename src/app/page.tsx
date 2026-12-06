import { cacheLife } from "next/cache";
import HomeClient from "./home-client";

// The footer year is the only time-dependent value on the homepage.
// Reading the current time during prerender blocks the route under
// Cache Components, so read it inside a cached scope instead: the year
// is recomputed at most once a month, which keeps the page static.
async function getCurrentYear(): Promise<number> {
  "use cache";
  cacheLife({ stale: 2592000, revalidate: 2592000, expire: 31536000 });
  return new Date().getFullYear();
}

export default async function HomePage() {
  const year = await getCurrentYear();

  return <HomeClient year={year} />;
}
