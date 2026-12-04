import { NextResponse } from "next/server";
import { adminGuard } from "@/lib/admin";
import { listReviews, reviewCounts, type ReviewStatus } from "@/lib/reviews/repo";

/** GET /api/admin/reviews?status=pending|published|rejected|all — reseñas para moderar, con conteos. */
export async function GET(request: Request) {
  const denied = await adminGuard(request);
  if (denied) return denied;
  const raw = new URL(request.url).searchParams.get("status") ?? "pending";
  const status = (["pending", "published", "rejected", "all"] as const).includes(raw as ReviewStatus | "all")
    ? (raw as ReviewStatus | "all")
    : "pending";
  const [reviews, counts] = await Promise.all([listReviews(status), reviewCounts()]);
  return NextResponse.json({ reviews, counts }, { headers: { "Cache-Control": "no-store" } });
}
