import { Dashboard } from "../../../features/dashboard/dashboard";

// Staff data is loaded from the authenticated browser session and never statically cached.
export const dynamic = "force-dynamic";
export default async function DashboardPage({
  params,
}: {
  params: Promise<{ section?: string[] }>;
}) {
  const { section } = await params;
  return (
    <Dashboard
      key={section?.join("/") || "overview"}
      section={section?.join("/") || "overview"}
    />
  );
}
