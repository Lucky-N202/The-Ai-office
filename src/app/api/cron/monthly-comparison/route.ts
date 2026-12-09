import { NextResponse, type NextRequest } from "next/server";
import { runMonthlyComparison } from "@/lib/newsletter/run-comparison";

export const maxDuration = 60;

/**
 * No longer scheduled in vercel.json — the weekly-digest cron runs this on the
 * first Monday of each month, which keeps the project within Vercel Hobby's
 * 2-cron-job limit. Kept so you can still trigger a comparison draft by hand:
 *   curl -H "Authorization: Bearer $CRON_SECRET" https://<site>/api/cron/monthly-comparison
 */
export async function GET(req: NextRequest) {
  const authHeader = req.headers.get("authorization");
  if (process.env.CRON_SECRET && authHeader !== `Bearer ${process.env.CRON_SECRET}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json(await runMonthlyComparison());
}
