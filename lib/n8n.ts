import {
  ProcessingStatus,
  StoredApplicationRecord,
  appendAuditLog,
  updateApplicationRecord,
} from "@/lib/storage";

export interface WebhookDispatchResult {
  status: ProcessingStatus;
  httpStatus?: number;
  error?: string;
}

function resolveAppBaseUrl(requestOrigin?: string): string {
  const configured = process.env.APP_BASE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (requestOrigin) return requestOrigin.replace(/\/+$/, "");
  return "http://localhost:3000";
}

export function buildN8nPayload(
  record: StoredApplicationRecord,
  requestOrigin?: string
): Record<string, unknown> {
  const baseUrl = resolveAppBaseUrl(requestOrigin);

  return {
    applicationId: record.applicationId,
    submittedAt: record.submittedAt,
    source: record.source,
    candidate: {
      fullName: record.personal.fullName,
      email: record.personal.email,
      mobileNumber: record.personal.mobileNumber,
      alternateNumber: record.personal.alternateNumber ?? null,
      currentLocation: record.personal.currentLocation,
      state: record.personal.state,
      country: record.personal.country,
      linkedinUrl: record.personal.linkedinUrl ?? null,
      portfolioUrl: record.personal.portfolioUrl ?? null,
    },
    application: {
      applicationType: record.application.applicationType,
      selectedDepartment: record.application.department,
      selectedJobTitle: record.application.jobTitle,
      employmentType: record.application.employmentType,
      experienceLevel: record.application.experienceLevel,
      employmentStatus: record.application.employmentStatus,
      expectedJoiningDate: record.application.expectedJoiningDate ?? null,
    },
    education: {
      highestQualification: record.education.highestQualification,
      degree: record.education.degree,
      specialization: record.education.specialization ?? null,
      college: record.education.college,
      passingYear: record.education.passingYear,
      percentageOrCgpa: record.education.percentageOrCgpa ?? null,
    },
    professional: {
      totalExperience: record.professional.totalExperience,
      previousCompany: record.professional.previousCompany ?? null,
      currentJobTitle: record.professional.currentJobTitle ?? null,
      skills: record.professional.skills,
      projectExperience: record.professional.projectExperience ?? null,
      noticePeriod: record.professional.noticePeriod ?? null,
    },
    resume: {
      originalName: record.resume.originalName,
      mimeType: record.resume.mimeType,
      size: record.resume.size,
      storageRef: record.resume.storageRef,
      resumeUrl: `${baseUrl}${record.resume.accessPath}`,
    },
    coverLetter: record.coverLetter
      ? record.coverLetter.kind === "text"
        ? { kind: "text", text: record.coverLetter.text }
        : {
            kind: "file",
            originalName: record.coverLetter.originalName,
            mimeType: record.coverLetter.mimeType,
            size: record.coverLetter.size,
            storageRef: record.coverLetter.storageRef,
          }
      : null,
    consents: record.consents,
  };
}

export async function dispatchN8nWebhook(
  record: StoredApplicationRecord,
  requestOrigin?: string
): Promise<WebhookDispatchResult> {
  const webhookUrl = process.env.N8N_WEBHOOK_URL?.trim();
  const webhookSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
  const attemptTime = new Date().toISOString();
  const nextAttempts = (record.webhookAttempts ?? 0) + 1;

  if (!webhookUrl) {
    await updateApplicationRecord(record.applicationId, {
      processingStatus: "webhook_not_configured",
      webhookAttempts: nextAttempts,
      lastWebhookAttemptAt: attemptTime,
    });
    await appendAuditLog("webhook_skipped_unconfigured", {
      applicationId: record.applicationId,
    });
    return { status: "webhook_not_configured" };
  }

  const payload = buildN8nPayload(record, requestOrigin);
  const headers: Record<string, string> = {
    "Content-Type": "application/json",
    "X-NexaHire-Application-Id": record.applicationId,
  };

  if (webhookSecret) {
    headers["X-NexaHire-Secret"] = webhookSecret;
    headers["Authorization"] = `Bearer ${webhookSecret}`;
  }

  try {
    const response = await fetch(webhookUrl, {
      method: "POST",
      headers,
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(10_000),
    });

    if (!response.ok) {
      const errorText = (await response.text().catch(() => "")).slice(0, 300);
      const errMsg = `n8n webhook responded with HTTP ${response.status}${errorText ? `: ${errorText}` : ""}`;
      await updateApplicationRecord(record.applicationId, {
        processingStatus: "webhook_failed",
        webhookAttempts: nextAttempts,
        lastWebhookAttemptAt: attemptTime,
        lastWebhookError: errMsg,
      });
      await appendAuditLog("webhook_failed", {
        applicationId: record.applicationId,
        httpStatus: response.status,
        error: errMsg,
      });
      return { status: "webhook_failed", httpStatus: response.status, error: errMsg };
    }

    await updateApplicationRecord(record.applicationId, {
      processingStatus: "webhook_delivered",
      webhookAttempts: nextAttempts,
      lastWebhookAttemptAt: attemptTime,
      lastWebhookError: undefined,
    });
    await appendAuditLog("webhook_delivered", {
      applicationId: record.applicationId,
      httpStatus: response.status,
      attempts: nextAttempts,
    });
    return { status: "webhook_delivered", httpStatus: response.status };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "Unknown webhook error";
    await updateApplicationRecord(record.applicationId, {
      processingStatus: "webhook_failed",
      webhookAttempts: nextAttempts,
      lastWebhookAttemptAt: attemptTime,
      lastWebhookError: errMsg,
    });
    await appendAuditLog("webhook_failed", {
      applicationId: record.applicationId,
      error: errMsg,
    });
    return { status: "webhook_failed", error: errMsg };
  }
}

export function isAuthorizedAutomationRequest(request: Request): boolean {
  const configuredSecret = process.env.N8N_WEBHOOK_SECRET?.trim();
  if (!configuredSecret) {
    return false;
  }

  const headerSecret = request.headers.get("x-nexahire-secret")?.trim();
  const authHeader = request.headers.get("authorization")?.trim();
  const bearerToken = authHeader?.toLowerCase().startsWith("bearer ")
    ? authHeader.slice(7).trim()
    : undefined;

  return headerSecret === configuredSecret || bearerToken === configuredSecret;
}
