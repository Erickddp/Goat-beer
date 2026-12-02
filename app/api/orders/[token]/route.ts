import { NextResponse } from "next/server";
import { hasDatabase } from "@/lib/db";
import { getOrderByToken } from "@/lib/orders/repo";
import { publicOrder } from "@/lib/orders/public";

/** GET /api/orders/[token] — estado público de un pedido (sin datos de contacto completos). */
export async function GET(_request: Request, ctx: RouteContext<"/api/orders/[token]">) {
  if (!hasDatabase()) return NextResponse.json({ error: "No disponible." }, { status: 404 });
  const { token } = await ctx.params;
  const order = await getOrderByToken(token);
  if (!order) return NextResponse.json({ error: "Pedido no encontrado." }, { status: 404 });
  return NextResponse.json(publicOrder(order), { headers: { "Cache-Control": "no-store" } });
}
