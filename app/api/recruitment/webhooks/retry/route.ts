import { NextResponse } from "next/server";
import { dispatchN8nWebhook } from "@/lib/n8n";
import { getApplicationById, getFailedWebhookApplications } from "@/lib/storage";

export async function POST(request: Request) {
  let targetId: string | undefined;
  try {
    const body = await request.json();
    if (body && typeof body.applicationId === "string") {
      targetId = body.applicationId.trim();
    }
  } catch {
    // Empty body retries all failed webhooks
  }

  const requestOrigin = new URL(request.url).origin;

  if (targetId) {
    const record = await getApplicationById(targetId);
    if (!record) {
      return NextResponse.json(
        { success: false, message: "Application not found." },
        { status: 404 }
      );
    }
    const result = await dispatchN8nWebhook(record, requestOrigin);
    return NextResponse.json({
      success: result.status === "webhook_delivered",
      applicationId: record.applicationId,
      processingStatus: result.status,
      webhookDelivered: result.status === "webhook_delivered",
      ...(result.error ? { error: result.error } : {}),
      webhookResponse: result.webhookData ?? null,
    });
  }

  const failed = await getFailedWebhookApplications();
  const results = [];
  for (const record of failed) {
    const res = await dispatchN8nWebhook(record, requestOrigin);
    results.push({ applicationId: record.applicationId, ...res });
  }

  return NextResponse.json({
    success: true,
    retriedCount: results.length,
    results,
  });
}
