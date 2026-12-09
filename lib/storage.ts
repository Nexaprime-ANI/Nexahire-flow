import crypto from "crypto";
import fs from "fs/promises";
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

const DATA_ROOT = path.resolve(process.cwd(), ".data");
const APPLICATIONS_FILE = path.join(DATA_ROOT, "applications.json");
const LOGS_DIR = path.join(DATA_ROOT, "logs");
const SUBMISSIONS_LOG_FILE = path.join(LOGS_DIR, "submissions.log");

function getResumeStorageDir(): string {
  return path.join(DATA_ROOT, "resumes");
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

async function ensureDirectories(): Promise<void> {
  await fs.mkdir(DATA_ROOT, { recursive: true });
  await fs.mkdir(getResumeStorageDir(), { recursive: true });
  await fs.mkdir(LOGS_DIR, { recursive: true });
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
  await ensureDirectories();
  const storageDir = getResumeStorageDir();
  const safeBase = sanitizeStorageFilename(originalName);
  const uniqueToken = crypto.randomBytes(4).toString("hex");
  const storageRef = `${applicationId}-${kind}-${uniqueToken}-${safeBase}`;
  const targetPath = path.resolve(storageDir, storageRef);

  if (!targetPath.startsWith(storageDir + path.sep)) {
    throw new Error("Invalid storage path resolved.");
  }

  await fs.writeFile(targetPath, bytes);
  return storageRef;
}

export async function readPrivateDocument(storageRef: string): Promise<Buffer> {
  const storageDir = getResumeStorageDir();
  const safeRef = path.basename(storageRef);
  const targetPath = path.resolve(storageDir, safeRef);

  if (!targetPath.startsWith(storageDir + path.sep)) {
    throw new Error("Invalid storage reference.");
  }

  return fs.readFile(targetPath);
}

export async function readAllApplications(): Promise<StoredApplicationRecord[]> {
  await ensureDirectories();
  try {
    const raw = await fs.readFile(APPLICATIONS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as StoredApplicationRecord[]) : [];
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code === "ENOENT") {
      return [];
    }
    throw err;
  }
}

async function writeAllApplications(records: StoredApplicationRecord[]): Promise<void> {
  await ensureDirectories();
  const tempPath = `${APPLICATIONS_FILE}.${crypto.randomBytes(4).toString("hex")}.tmp`;
  await fs.writeFile(tempPath, JSON.stringify(records, null, 2), "utf8");
  await fs.rename(tempPath, APPLICATIONS_FILE);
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
    await ensureDirectories();
    const line = JSON.stringify({
      timestamp: new Date().toISOString(),
      event,
      ...details,
    });
    await fs.appendFile(SUBMISSIONS_LOG_FILE, `${line}\n`, "utf8");
  } catch {
    // Logging should never break request flow
  }
}
