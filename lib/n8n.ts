import { findJobOpeningId } from "@/lib/constants";
import {
  ProcessingStatus,
  StoredApplicationRecord,
  appendAuditLog,
  readPrivateDocument,
  updateApplicationRecord,
} from "@/lib/storage";
import {
  ApplicationFieldKey,
  ApplicationFormErrors,
  StructuredValidationError,
  ValidationErrorCode,
  inferValidationErrorCode,
  mapN8nFieldToFormKey,
  toN8nFieldName,
} from "@/lib/validation";

const DEFAULT_N8N_WEBHOOK_URL =
  "https://n8n-n8n-26692d-187-127-139-199.sslip.io/webhook/recruitment/apply";

export interface WebhookUrlValidationResult {
  valid: boolean;
  configured: boolean;
  url: string;
  error?: string;
}

export interface WebhookHealthResult {
  valid: boolean;
  configured: boolean;
  reachable: boolean;
  active: boolean;
  url: string;
  httpStatus?: number;
  message: string;
  checkedAt: string;
}

export interface WebhookDispatchResult {
  status: ProcessingStatus;
  httpStatus?: number;
  error?: string;
  duplicate?: boolean;
  validationErrors?: ApplicationFormErrors;
  structuredErrors?: StructuredValidationError[];
  validationMessages?: string[];
  webhookData?: unknown;
  remoteApplicationId?: string;
  remoteSubmittedAt?: string;
  remoteStatus?: string;
  remoteMessage?: string;
}

export function validateN8nWebhookUrl(): WebhookUrlValidationResult {
  const hasEnvVar = process.env.N8N_WEBHOOK_URL !== undefined;
  const raw = hasEnvVar ? process.env.N8N_WEBHOOK_URL!.trim() : DEFAULT_N8N_WEBHOOK_URL;

  if (!raw) {
    return {
      valid: false,
      configured: false,
      url: "",
      error: "N8N_WEBHOOK_URL is empty. Set a valid n8n webhook URL in .env.local.",
    };
  }

  try {
    const parsed = new URL(raw);
    const isLocalhost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
    if (parsed.protocol !== "https:" && !(parsed.protocol === "http:" && isLocalhost)) {
      return {
        valid: false,
        configured: hasEnvVar,
        url: raw,
        error: "N8N_WEBHOOK_URL must use https:// (http:// is only allowed for localhost).",
      };
    }

    return {
      valid: true,
      configured: true,
      url: parsed.toString(),
    };
  } catch {
    return {
      valid: false,
      configured: hasEnvVar,
      url: raw,
      error: "N8N_WEBHOOK_URL is not a valid URL.",
    };
  }
}

export function getN8nWebhookUrl(): string {
  const validation = validateN8nWebhookUrl();
  if (!validation.valid) {
    throw new Error(validation.error || "Invalid N8N_WEBHOOK_URL.");
  }
  return validation.url;
}

/**
 * Probes the configured n8n webhook without triggering a POST workflow execution.
 */
export async function checkN8nWebhookHealth(): Promise<WebhookHealthResult> {
  const checkedAt = new Date().toISOString();
  const urlCheck = validateN8nWebhookUrl();

  if (!urlCheck.valid) {
    return {
      valid: false,
      configured: urlCheck.configured,
      reachable: false,
      active: false,
      url: urlCheck.url,
      message: urlCheck.error || "Webhook URL is invalid.",
      checkedAt,
    };
  }

  let displayUrl = urlCheck.url;
  try {
    const u = new URL(urlCheck.url);
    displayUrl = `${u.origin}${u.pathname}`;
  } catch {
    // keep urlCheck.url
  }

  try {
    const response = await fetch(urlCheck.url, {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
      cache: "no-store",
    });

    const text = await response.text().catch(() => "");
    let parsed: Record<string, unknown> | null = null;
    try {
      const json = JSON.parse(text);
      if (json && typeof json === "object" && !Array.isArray(json)) {
        parsed = json as Record<string, unknown>;
      }
    } catch {
      // non-JSON response
    }

    const msg = typeof parsed?.message === "string" ? parsed.message : text;
    const lowerMsg = msg.toLowerCase();

    if (
      response.status === 404 &&
      lowerMsg.includes("not registered for get") &&
      lowerMsg.includes("post request")
    ) {
      return {
        valid: true,
        configured: urlCheck.configured,
        reachable: true,
        active: true,
        url: displayUrl,
        httpStatus: response.status,
        message: "n8n POST webhook is active and verified.",
        checkedAt,
      };
    }

    if (
      response.status === 404 &&
      (lowerMsg.includes("is not registered") || lowerMsg.includes("must be active"))
    ) {
      return {
        valid: false,
        configured: urlCheck.configured,
        reachable: true,
        active: false,
        url: displayUrl,
        httpStatus: response.status,
        message:
          "n8n server is reachable, but the webhook is inactive or not registered. Activate the workflow in n8n.",
        checkedAt,
      };
    }

    if (response.ok || response.status === 405) {
      return {
        valid: true,
        configured: urlCheck.configured,
        reachable: true,
        active: true,
        url: displayUrl,
        httpStatus: response.status,
        message: "Webhook endpoint is reachable and validated.",
        checkedAt,
      };
    }

    return {
      valid: false,
      configured: urlCheck.configured,
      reachable: true,
      active: false,
      url: displayUrl,
      httpStatus: response.status,
      message: `Webhook endpoint returned unexpected status HTTP ${response.status}.`,
      checkedAt,
    };
  } catch (err: unknown) {
    const errMsg = err instanceof Error ? err.message : "Network error";
    return {
      valid: false,
      configured: urlCheck.configured,
      reachable: false,
      active: false,
      url: displayUrl,
      message: `Unable to reach webhook endpoint (${errMsg}).`,
      checkedAt,
    };
  }
}

export interface InMemoryAttachmentBytes {
  resumeBytes?: Uint8Array;
  coverLetterBytes?: Uint8Array;
}

export async function buildN8nFormData(
  record: StoredApplicationRecord,
  requestOrigin?: string,
  inMemory?: InMemoryAttachmentBytes
): Promise<FormData> {
  const origin = (requestOrigin || "http://localhost:3000").replace(/\/+$/, "");
  const resumeUrl = `${origin}${record.resume.accessPath}?token=${encodeURIComponent(
    record.resume.downloadToken
  )}`;

  const formData = new FormData();
  const normalizedPhone = record.personal.mobileNumber.replace(/[\s()-]/g, "");
  const fullLocation = `${record.personal.currentLocation}, ${record.personal.state}, ${record.personal.country}`;
  const qualificationLabel = `${record.education.highestQualification} — ${record.education.degree}`;
  const jobId = findJobOpeningId(record.application.jobTitle);
  const coverLetterValue =
    record.coverLetter?.kind === "text"
      ? (record.coverLetter.text ?? "")
      : (record.coverLetter?.originalName ?? "");
  const allConsentsAccepted =
    record.consents.accuracyDeclaration &&
    record.consents.privacyConsent &&
    record.consents.communicationConsent;

  // Application metadata
  formData.append("applicationId", record.applicationId);
  formData.append("submittedAt", record.submittedAt);
  formData.append("source", record.source === "Website" ? "website" : record.source);

  // Snake-case fields expected directly by n8n workflow validation
  formData.append("full_name", record.personal.fullName);
  formData.append("email", record.personal.email.toLowerCase());
  formData.append("phone", normalizedPhone);
  formData.append("department", record.application.department);
  formData.append("position", record.application.jobTitle);
  formData.append("experience_level", record.application.experienceLevel);
  formData.append("location", fullLocation);
  formData.append("qualification", qualificationLabel);
  formData.append("linkedin", record.personal.linkedinUrl ?? "");
  formData.append("portfolio", record.personal.portfolioUrl ?? "");
  formData.append("cover_letter", coverLetterValue);
  formData.append("job_id", jobId);
  formData.append("job_title", record.application.jobTitle);
  formData.append("consent", String(allConsentsAccepted));

  // Section A – Personal Information (camelCase spec fields)
  formData.append("fullName", record.personal.fullName);
  formData.append("mobileNumber", record.personal.mobileNumber);
  formData.append("alternateNumber", record.personal.alternateNumber ?? "");
  formData.append("currentLocation", record.personal.currentLocation);
  formData.append("state", record.personal.state);
  formData.append("country", record.personal.country);
  formData.append("linkedinUrl", record.personal.linkedinUrl ?? "");
  formData.append("portfolioUrl", record.personal.portfolioUrl ?? "");

  // Section B – Application Information
  formData.append("applicationType", record.application.applicationType);
  formData.append("jobTitle", record.application.jobTitle);
  formData.append("employmentType", record.application.employmentType);
  formData.append("experienceLevel", record.application.experienceLevel);
  formData.append("employmentStatus", record.application.employmentStatus);
  formData.append("expectedJoiningDate", record.application.expectedJoiningDate ?? "");

  // Section C – Educational Information
  formData.append("highestQualification", record.education.highestQualification);
  formData.append("degree", record.education.degree);
  formData.append("specialization", record.education.specialization ?? "");
  formData.append("college", record.education.college);
  formData.append("passingYear", String(record.education.passingYear));
  formData.append("percentageOrCgpa", record.education.percentageOrCgpa ?? "");

  // Section D – Professional Information
  formData.append("totalExperience", record.professional.totalExperience);
  formData.append("previousCompany", record.professional.previousCompany ?? "");
  formData.append("currentJobTitle", record.professional.currentJobTitle ?? "");
  formData.append("skills", JSON.stringify(record.professional.skills));
  formData.append("skillsText", record.professional.skills.join(", "));
  formData.append("projectExperience", record.professional.projectExperience ?? "");
  formData.append("noticePeriod", record.professional.noticePeriod ?? "");

  // Section E – Resume & Cover Letter
  formData.append("resumeStorageRef", record.resume.storageRef);
  formData.append("resumeOriginalName", record.resume.originalName);
  formData.append("resumeMimeType", record.resume.mimeType);
  formData.append("resumeSize", String(record.resume.size));
  formData.append("resumeUrl", resumeUrl);

  const resumeBytes =
    inMemory?.resumeBytes ?? (await readPrivateDocument(record.resume.storageRef));
  const resumeBlob = new Blob([new Uint8Array(resumeBytes)], {
    type: record.resume.mimeType || "application/octet-stream",
  });
  formData.append("resume", resumeBlob, record.resume.originalName);

  if (record.coverLetter?.kind === "file" && record.coverLetter.storageRef) {
    const coverBytes =
      inMemory?.coverLetterBytes ??
      (await readPrivateDocument(record.coverLetter.storageRef));
    const coverBlob = new Blob([new Uint8Array(coverBytes)], {
      type: record.coverLetter.mimeType || "application/octet-stream",
    });
    formData.append(
      "coverLetter",
      coverBlob,
      record.coverLetter.originalName || "cover-letter"
    );
  } else {
    formData.append("coverLetter", record.coverLetter?.text ?? "");
  }

  // Section F – Declaration & Consent
  formData.append("accuracyDeclaration", String(record.consents.accuracyDeclaration));
  formData.append("privacyConsent", String(record.consents.privacyConsent));
  formData.append("communicationConsent", String(record.consents.communicationConsent));

  return formData;
}

function parseWebhookResponseBody(rawText: string): unknown {
  const trimmed = rawText.trim();
  if (!trimmed) return null;
  try {
    return JSON.parse(trimmed);
  } catch {
    return trimmed;
  }
}

function unwrapWebhookObject(parsedBody: unknown): Record<string, unknown> | null {
  if (!parsedBody || typeof parsedBody !== "object") return null;
  if (Array.isArray(parsedBody)) {
    const first = parsedBody[0];
    return first && typeof first === "object" && !Array.isArray(first)
      ? (first as Record<string, unknown>)
      : null;
  }
  return parsedBody as Record<string, unknown>;
}

interface ParsedWebhookErrors {
  fieldErrors?: ApplicationFormErrors;
  structuredErrors?: StructuredValidationError[];
  messages?: string[];
}

function parseN8nValidationErrors(obj: Record<string, unknown> | null): ParsedWebhookErrors {
  if (!obj) return {};

  const fieldErrors: Partial<Record<ApplicationFieldKey, string>> = {};
  const structuredErrors: StructuredValidationError[] = [];
  const messages: string[] = [];

  const pushStringMessage = (rawMsg: string) => {
    const msg = rawMsg.trim();
    if (!msg) return;
    messages.push(msg);
    const mappedKey = mapN8nFieldToFormKey(msg);
    if (mappedKey && !fieldErrors[mappedKey]) {
      fieldErrors[mappedKey] = msg;
    }
    const fieldName = mappedKey ? toN8nFieldName(mappedKey) : "general";
    structuredErrors.push({
      field: fieldName,
      code: inferValidationErrorCode(fieldName, msg),
      message: msg,
    });
  };

  // Format 1: errors as Array<{ field, code, message }> OR string[] (n8n Respond node)
  if (Array.isArray(obj.errors)) {
    for (const item of obj.errors) {
      if (typeof item === "string") {
        pushStringMessage(item);
      } else if (item && typeof item === "object") {
        const entry = item as Record<string, unknown>;
        const rawField = typeof entry.field === "string" ? entry.field.trim() : "";
        const msg = typeof entry.message === "string" ? entry.message.trim() : "";
        const code =
          typeof entry.code === "string" && entry.code.trim()
            ? (entry.code.trim() as ValidationErrorCode)
            : inferValidationErrorCode(rawField, msg);

        if (msg) {
          messages.push(msg);
          const mappedKey = mapN8nFieldToFormKey(rawField || msg);
          if (mappedKey && !fieldErrors[mappedKey]) {
            fieldErrors[mappedKey] = msg;
          }
          structuredErrors.push({
            field: rawField || (mappedKey ? toN8nFieldName(mappedKey) : "general"),
            code,
            message: msg,
          });
        }
      }
    }
  } else if (obj.errors && typeof obj.errors === "object") {
    // Format 2: errors as { [field]: message }
    for (const [k, v] of Object.entries(obj.errors as Record<string, unknown>)) {
      if (typeof v !== "string" || !v.trim()) continue;
      const msg = v.trim();
      messages.push(msg);
      const mappedKey = mapN8nFieldToFormKey(k) ?? (k as ApplicationFieldKey);
      if (mappedKey && !fieldErrors[mappedKey]) {
        fieldErrors[mappedKey] = msg;
      }
      structuredErrors.push({
        field: k,
        code: inferValidationErrorCode(k, msg),
        message: msg,
      });
    }
  }

  // Format 3: validation_errors as string[] (from Code node output)
  if (Array.isArray(obj.validation_errors)) {
    for (const item of obj.validation_errors) {
      if (typeof item === "string" && item.trim() && !messages.includes(item.trim())) {
        pushStringMessage(item);
      }
    }
  }

  return {
    fieldErrors: Object.keys(fieldErrors).length > 0 ? fieldErrors : undefined,
    structuredErrors: structuredErrors.length > 0 ? structuredErrors : undefined,
    messages: messages.length > 0 ? messages : undefined,
  };
}

export async function dispatchN8nWebhook(
  record: StoredApplicationRecord,
  requestOrigin?: string,
  inMemory?: InMemoryAttachmentBytes
): Promise<WebhookDispatchResult> {
  const attemptTime = new Date().toISOString();
  const nextAttempts = (record.webhookAttempts ?? 0) + 1;

  const urlCheck = validateN8nWebhookUrl();
  if (!urlCheck.valid) {
    const errMsg = urlCheck.error || "Invalid N8N_WEBHOOK_URL.";
    await updateApplicationRecord(record.applicationId, {
      processingStatus: "webhook_failed",
      webhookAttempts: nextAttempts,
      lastWebhookAttemptAt: attemptTime,
      lastWebhookError: errMsg,
    });
    await appendAuditLog("webhook_invalid_url", {
      applicationId: record.applicationId,
      error: errMsg,
    });
    return { status: "webhook_failed", error: errMsg };
  }

  try {
    const formData = await buildN8nFormData(record, requestOrigin, inMemory);
    const response = await fetch(urlCheck.url, {
      method: "POST",
      headers: {
        "X-NexaHire-Application-Id": record.applicationId,
        Accept: "application/json, text/plain;q=0.9, */*;q=0.8",
      },
      body: formData,
      signal: AbortSignal.timeout(15_000),
    });

    const rawText = await response.text().catch(() => "");
    const parsedBody = parseWebhookResponseBody(rawText);
    const bodyObj = unwrapWebhookObject(parsedBody);

    const parsedErrors = parseN8nValidationErrors(bodyObj);

    const bodyMessage =
      (typeof bodyObj?.message === "string" && bodyObj.message.trim()) ||
      (typeof bodyObj?.error === "string" && bodyObj.error.trim()) ||
      (parsedErrors.messages ? parsedErrors.messages.join("; ") : undefined);

    const statusText =
      typeof bodyObj?.status === "string" ? bodyObj.status.trim().toLowerCase() : "";

    const isDuplicate =
      response.status === 409 ||
      bodyObj?.duplicate === true ||
      statusText === "duplicate";

    const isValidationRejection =
      response.status === 400 ||
      response.status === 422 ||
      isDuplicate ||
      bodyObj?.is_valid === false ||
      bodyObj?.resume_received === false ||
      bodyObj?.success === false ||
      bodyObj?.valid === false ||
      statusText === "validation_failed" ||
      statusText === "invalid" ||
      statusText === "rejected" ||
      statusText === "error" ||
      Boolean(parsedErrors.structuredErrors) ||
      Boolean(parsedErrors.fieldErrors);

    if (isValidationRejection) {
      const errMsg =
        bodyMessage ||
        (bodyObj?.resume_received === false
          ? "Webhook reported that the resume file was not received."
          : `n8n webhook validation rejected the submission (HTTP ${response.status}).`);

      await updateApplicationRecord(record.applicationId, {
        processingStatus: "webhook_rejected",
        webhookAttempts: nextAttempts,
        lastWebhookAttemptAt: attemptTime,
        lastWebhookError: errMsg,
        webhookResponse: parsedBody ?? undefined,
      });
      await appendAuditLog("webhook_rejected", {
        applicationId: record.applicationId,
        httpStatus: response.status,
        duplicate: isDuplicate,
        validationMessages: parsedErrors.messages,
        error: errMsg,
      });

      return {
        status: "webhook_rejected",
        httpStatus: response.status,
        error: errMsg,
        duplicate: isDuplicate,
        validationErrors: parsedErrors.fieldErrors,
        structuredErrors: parsedErrors.structuredErrors,
        validationMessages: parsedErrors.messages,
        webhookData: parsedBody,
      };
    }

    if (!response.ok) {
      const snippet = typeof parsedBody === "string" ? parsedBody.slice(0, 300) : bodyMessage;
      const errMsg = `n8n webhook responded with HTTP ${response.status}${snippet ? `: ${snippet}` : ""}`;
      await updateApplicationRecord(record.applicationId, {
        processingStatus: "webhook_failed",
        webhookAttempts: nextAttempts,
        lastWebhookAttemptAt: attemptTime,
        lastWebhookError: errMsg,
        webhookResponse: parsedBody ?? undefined,
      });
      await appendAuditLog("webhook_failed", {
        applicationId: record.applicationId,
        httpStatus: response.status,
        error: errMsg,
      });
      return {
        status: "webhook_failed",
        httpStatus: response.status,
        error: errMsg,
        webhookData: parsedBody,
      };
    }

    const remoteApplicationId =
      (typeof bodyObj?.application_id === "string" && bodyObj.application_id.trim()) ||
      (typeof bodyObj?.applicationId === "string" && bodyObj.applicationId.trim()) ||
      undefined;

    const remoteSubmittedAt =
      (typeof bodyObj?.submitted_at === "string" && bodyObj.submitted_at.trim()) ||
      (typeof bodyObj?.submittedAt === "string" && bodyObj.submittedAt.trim()) ||
      undefined;

    await updateApplicationRecord(record.applicationId, {
      processingStatus: "webhook_delivered",
      webhookAttempts: nextAttempts,
      lastWebhookAttemptAt: attemptTime,
      lastWebhookError: undefined,
      webhookResponse: parsedBody ?? undefined,
    });
    await appendAuditLog("webhook_delivered", {
      applicationId: record.applicationId,
      httpStatus: response.status,
      attempts: nextAttempts,
      remoteApplicationId,
      remoteStatus: statusText || "received",
    });

    return {
      status: "webhook_delivered",
      httpStatus: response.status,
      webhookData: parsedBody,
      remoteApplicationId,
      remoteSubmittedAt,
      remoteStatus: statusText || "received",
      remoteMessage: bodyMessage,
    };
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
