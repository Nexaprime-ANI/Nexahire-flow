import { NextResponse } from "next/server";
import { dispatchN8nWebhook, isAuthorizedAutomationRequest } from "@/lib/n8n";
import { getApplicationById, getFailedWebhookApplications } from "@/lib/storage";

export async function POST(request: Request) {
  if (process.env.N8N_WEBHOOK_SECRET?.trim() && !isAuthorizedAutomationRequest(request)) {
    return NextResponse.json(
      { success: false, message: "Unauthorized." },
      { status: 401 }
    );
  }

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
      result,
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
