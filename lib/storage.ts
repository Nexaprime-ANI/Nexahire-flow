import crypto from "crypto";
import fs from "fs/promises";
import os from "os";
import path from "path";
import type { ApplicationSource } from "@/lib/constants";

export type ProcessingStatus =
  | "pending_webhook"
  | "webhook_delivered"
  | "webhook_rejected"
  | "webhook_failed"
  | "webhook_not_configured";

export interface StoredApplicationRecord {
  applicationId: string;
  submittedAt: string;
  source: ApplicationSource;
  processingStatus: ProcessingStatus;
  webhookAttempts: number;
  lastWebhookAttemptAt?: string;
  lastWebhookError?: string;
  webhookResponse?: unknown;
  personal: {
    fullName: string;
    email: string;
    mobileNumber: string;
    alternateNumber?: string;
    currentLocation: string;
    state: string;
    country: string;
    linkedinUrl?: string;
    portfolioUrl?: string;
  };
  application: {
    applicationType: string;
    department: string;
    jobTitle: string;
    employmentType: string;
    experienceLevel: string;
    employmentStatus: string;
    expectedJoiningDate?: string;
  };
  education: {
    highestQualification: string;
    degree: string;
    specialization?: string;
    college: string;
    passingYear: number;
    percentageOrCgpa?: string;
  };
  professional: {
    totalExperience: string;
    previousCompany?: string;
    currentJobTitle?: string;
    skills: string[];
    projectExperience?: string;
    noticePeriod?: string;
  };
  resume: {
    originalName: string;
    mimeType: string;
    size: number;
    storageRef: string;
    accessPath: string;
    downloadToken: string;
  };
  coverLetter?: {
    kind: "text" | "file";
    text?: string;
    originalName?: string;
    mimeType?: string;
    size?: number;
    storageRef?: string;
  };
  consents: {
    accuracyDeclaration: boolean;
    privacyConsent: boolean;
    communicationConsent: boolean;
  };
}

function resolveDataRoot(): string {
  const isServerless =
    process.env.VERCEL === "1" ||
    Boolean(process.env.VERCEL_ENV) ||
    Boolean(process.env.AWS_LAMBDA_FUNCTION_NAME);

  if (isServerless) {
    return path.join(os.tmpdir(), "nexahire-data");
  }
  return path.resolve(process.cwd(), ".data");
}

let cachedDataRoot: string | null = null;

async function getWritableDataRoot(): Promise<string> {
  if (cachedDataRoot) return cachedDataRoot;

  const preferred = resolveDataRoot();
  try {
    await fs.mkdir(preferred, { recursive: true });
    cachedDataRoot = preferred;
    return preferred;
  } catch {
    const fallback = path.join(os.tmpdir(), "nexahire-data");
    await fs.mkdir(fallback, { recursive: true });
    cachedDataRoot = fallback;
    return fallback;
  }
}

async function getPaths() {
  const root = await getWritableDataRoot();
  return {
    dataRoot: root,
    applicationsFile: path.join(root, "applications.json"),
    resumesDir: path.join(root, "resumes"),
    logsDir: path.join(root, "logs"),
    submissionsLogFile: path.join(root, "logs", "submissions.log"),
  };
}

export function generateDownloadToken(): string {
  return crypto.randomBytes(24).toString("hex");
}

export function isValidDownloadToken(expected: string, provided: string | null): boolean {
  if (!expected || !provided) return false;
  const expectedBuf = Buffer.from(expected, "utf8");
  const providedBuf = Buffer.from(provided, "utf8");
  if (expectedBuf.length !== providedBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

async function ensureDirectories() {
  const paths = await getPaths();
  await fs.mkdir(paths.dataRoot, { recursive: true });
  await fs.mkdir(paths.resumesDir, { recursive: true });
  await fs.mkdir(paths.logsDir, { recursive: true });
  return paths;
}

export function generateApplicationId(): string {
  const now = new Date();
  const y = now.getUTCFullYear();
  const m = String(now.getUTCMonth() + 1).padStart(2, "0");
  const d = String(now.getUTCDate()).padStart(2, "0");
  const suffix = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `NHF-${y}${m}${d}-${suffix}`;
}

export function sanitizeStorageFilename(originalName: string): string {
  const base = path.basename(originalName);
  return base.replace(/[^a-zA-Z0-9._-]/g, "_").slice(0, 80) || "document";
}

export async function storePrivateDocument(
  applicationId: string,
  kind: "resume" | "cover-letter",
  originalName: string,
  bytes: Uint8Array
): Promise<string> {
  const safeBase = sanitizeStorageFilename(originalName);
  const uniqueToken = crypto.randomBytes(4).toString("hex");
  const storageRef = `${applicationId}-${kind}-${uniqueToken}-${safeBase}`;

  try {
    const { resumesDir } = await ensureDirectories();
    const targetPath = path.resolve(resumesDir, storageRef);

    if (!targetPath.startsWith(resumesDir + path.sep)) {
      throw new Error("Invalid storage path resolved.");
    }

    await fs.writeFile(targetPath, bytes);
  } catch (err) {
    console.error("[NexaHire storage] storePrivateDocument fallback:", err);
  }

  return storageRef;
}

export async function readPrivateDocument(storageRef: string): Promise<Buffer> {
  const { resumesDir } = await ensureDirectories();
  const safeRef = path.basename(storageRef);
  const targetPath = path.resolve(resumesDir, safeRef);

  if (!targetPath.startsWith(resumesDir + path.sep)) {
    throw new Error("Invalid storage reference.");
  }

  return fs.readFile(targetPath);
}

export async function readAllApplications(): Promise<StoredApplicationRecord[]> {
  try {
    const { applicationsFile } = await ensureDirectories();
    const raw = await fs.readFile(applicationsFile, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredApplicationRecord[]) : [];
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }
    console.error("[NexaHire storage] readAllApplications error:", err);
    return [];
  }
}

async function writeAllApplications(records: StoredApplicationRecord[]): Promise<void> {
  try {
    const { applicationsFile } = await ensureDirectories();
    const tempPath = `${applicationsFile}.${crypto.randomBytes(4).toString("hex")}.tmp`;
    await fs.writeFile(tempPath, JSON.stringify(records, null, 2), "utf8");
    await fs.rename(tempPath, applicationsFile);
  } catch (err) {
    console.error("[NexaHire storage] writeAllApplications error:", err);
  }
}

export async function findDuplicateApplication(
  email: string,
  jobTitle: string
): Promise<StoredApplicationRecord | undefined> {
  const records = await readAllApplications();
  const normalizedEmail = email.trim().toLowerCase();
  const normalizedJob = jobTitle.trim().toLowerCase();

  return records.find(
    (rec) =>
      rec.personal.email.trim().toLowerCase() === normalizedEmail &&
      rec.application.jobTitle.trim().toLowerCase() === normalizedJob
  );
}

export async function saveApplicationRecord(record: StoredApplicationRecord): Promise<void> {
  const records = await readAllApplications();
  records.push(record);
  await writeAllApplications(records);
}

export async function updateApplicationRecord(
  applicationId: string,
  patch: Partial<StoredApplicationRecord>
): Promise<StoredApplicationRecord | null> {
  const records = await readAllApplications();
  const index = records.findIndex((r) => r.applicationId === applicationId);
  if (index === -1) return null;

  const updated = { ...records[index], ...patch };
  records[index] = updated;
  await writeAllApplications(records);
  return updated;
}

export async function getApplicationById(
  applicationId: string
): Promise<StoredApplicationRecord | undefined> {
  const records = await readAllApplications();
  return records.find((r) => r.applicationId === applicationId);
}

export async function deleteApplicationRecord(applicationId: string): Promise<void> {
  const records = await readAllApplications();
  const filtered = records.filter((r) => r.applicationId !== applicationId);
  if (filtered.length !== records.length) {
    await writeAllApplications(filtered);
  }
}

export async function getFailedWebhookApplications(): Promise<StoredApplicationRecord[]> {
  const records = await readAllApplications();
  return records.filter((r) => r.processingStatus === "webhook_failed");
}

export async function appendAuditLog(event: string, details: Record<string, unknown>): Promise<void> {
  try {
    const { submissionsLogFile } = await ensureDirectories();
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      event,
      ...details,
    });
    await fs.appendFile(submissionsLogFile, `${line}\n`, "utf8");
  } catch {
    // Logging should never break request flow
  }
}
