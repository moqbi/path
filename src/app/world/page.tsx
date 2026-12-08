import { redirect } from "next/navigation";
import { currentUser } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { worldState } from "@/app/world-actions";
import { WorldView } from "./world-view";

export const metadata = { title: "اكتشف العالم · آثار مومنتس" };

/** «اكتشف العالم» في الويب (القاعدة ٥٠١) — الحالُ من الخادم نفسه، والشاشةُ تقولها. */
export default async function WorldPage() {
  const user = await currentUser();
  if (!user) redirect("/login");
  const [state, row] = await Promise.all([
    worldState(),
    prisma.user.findUnique({ where: { id: user.id }, select: { interests: true } }),
  ]);
  return <WorldView initial={"error" in state ? null : state} mine={row?.interests ?? []} />;
}
