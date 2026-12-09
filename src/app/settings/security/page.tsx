import { redirect } from "next/navigation";
import { currentUserId, sessionFamily } from "@/lib/auth";
import { apiAs } from "@/lib/api-bridge";
import { ScreenHeader } from "@/components/ui";
import { DeviceList, type Device, type Login } from "./list";

export const metadata = { title: "الأجهزة وسجل الدخول · آثار مومنتس" };

/** الأجهزة الداخلة الآن وسجلّ الدخول والخروج (القاعدة ٥٤٠) — كشاشة التطبيق. */
export default async function SecurityPage() {
  const id = await currentUserId();
  if (!id) redirect("/login");
  const fam = await sessionFamily();
  const headers: Record<string, string> = fam ? { "x-session-family": fam } : {};

  const [sessions, logins] = await Promise.all([
    apiAs<{ sessions: Device[] }>(id, "/v1/security/sessions", { method: "GET", headers }).catch(() => ({ sessions: [] as Device[] })),
    apiAs<{ logins: Login[] }>(id, "/v1/security/logins", { method: "GET", headers }).catch(() => ({ logins: [] as Login[] })),
  ]);

  return (
    <div className="screen">
      <ScreenHeader title="الأجهزة وسجل الدخول" back="/settings" />
      <main className="scroll-area px-5 pb-12 pt-5">
        <DeviceList sessions={sessions.sessions} logins={logins.logins} />
      </main>
    </div>
  );
}
