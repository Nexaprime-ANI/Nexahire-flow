import { NextResponse } from "next/server";
import { checkN8nWebhookHealth } from "@/lib/n8n";

export const dynamic = "force-dynamic";

export async function GET() {
  const health = await checkN8nWebhookHealth();
  return NextResponse.json(health, {
    status: 200,
    headers: {
      "Cache-Control": "no-store",
    },
  });
}
