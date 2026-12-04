export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ACCEPTED_RESUME_EXTENSIONS = [".pdf", ".doc", ".docx"] as const;

export const ACCEPTED_RESUME_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export const RESUME_ACCEPT_ATTR = [
  ...ACCEPTED_RESUME_EXTENSIONS,
  ...ACCEPTED_RESUME_MIME_TYPES,
].join(",");

export const ACCEPTED_COVER_LETTER_EXTENSIONS = [".pdf", ".doc", ".docx", ".txt"] as const;

export const ACCEPTED_COVER_LETTER_MIME_TYPES = new Set([
  ...ACCEPTED_RESUME_MIME_TYPES,
  "text/plain",
]);

export const COVER_LETTER_ACCEPT_ATTR = [
  ...ACCEPTED_COVER_LETTER_EXTENSIONS,
  ...ACCEPTED_COVER_LETTER_MIME_TYPES,
].join(",");

export type ApplicationFieldKey =
  | "fullName"
  | "email"
  | "mobileNumber"
  | "alternateNumber"
  | "currentLocation"
  | "state"
  | "country"
  | "linkedinUrl"
  | "portfolioUrl"
  | "applicationType"
  | "department"
  | "jobTitle"
  | "employmentType"
  | "experienceLevel"
  | "employmentStatus"
  | "expectedJoiningDate"
  | "highestQualification"
  | "degree"
  | "specialization"
  | "college"
  | "passingYear"
  | "percentageOrCgpa"
  | "totalExperience"
  | "previousCompany"
  | "currentJobTitle"
  | "skills"
  | "projectExperience"
  | "noticePeriod"
  | "resume"
  | "coverLetter"
  | "accuracyDeclaration"
  | "privacyConsent"
  | "communicationConsent";

export type ApplicationFormErrors = Partial<Record<ApplicationFieldKey, string>>;

export function sanitizeText(value: unknown, maxLength = 500): string {
  if (typeof value !== "string") return "";
  // Strip null bytes and ASCII control characters except newline/tab
  const cleaned = value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, "").trim();
  return cleaned.slice(0, maxLength);
}

export function validateRequiredText(
  value: string,
  label: string,
  minLength = 2
): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return `${label} is required.`;
  }
  if (trimmed.length < minLength) {
    return `${label} must be at least ${minLength} characters.`;
  }
  return undefined;
}

export function validateEmail(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Email address is required.";
  }
  const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  if (!emailPattern.test(trimmed)) {
    return "Please enter a valid email address.";
  }
  return undefined;
}

export function validatePhone(value: string, required: boolean, label: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return required ? `${label} is required.` : undefined;
  }
  const digitsOnly = trimmed.replace(/\D/g, "");
  if (digitsOnly.length < 7 || digitsOnly.length > 15) {
    return `Please enter a valid ${label.toLowerCase()} (7–15 digits).`;
  }
  if (!/^[+\d\s().-]+$/.test(trimmed)) {
    return `${label} contains invalid characters.`;
  }
  return undefined;
}

export function validateOptionalUrl(value: string, label: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return `${label} must start with http:// or https://.`;
    }
    return undefined;
  } catch {
    return `Please enter a valid ${label} (including https://).`;
  }
}

export function validatePassingYear(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return "Passing year is required.";
  }
  const num = Number(trimmed);
  const maxYear = new Date().getFullYear() + 5;
  if (!Number.isInteger(num) || num < 1970 || num > maxYear) {
    return `Passing year must be between 1970 and ${maxYear}.`;
  }
  return undefined;
}

export function validateOptionalScore(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const num = Number(trimmed);
  if (Number.isNaN(num) || num < 0 || num > 100) {
    return "Percentage/CGPA must be a number between 0 and 100.";
  }
  return undefined;
}

export function validateSkillsList(skills: string[]): string | undefined {
  if (!Array.isArray(skills) || skills.length === 0) {
    return "Please add at least one key technical skill.";
  }
  return undefined;
}

export function validateResumeMeta(file: {
  name: string;
  size: number;
  type: string;
}): string | undefined {
  if (!file || !file.name) {
    return "Please upload your resume.";
  }

  const lowerName = file.name.toLowerCase();
  const hasValidExtension = ACCEPTED_RESUME_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  const hasValidMime = file.type ? ACCEPTED_RESUME_MIME_TYPES.has(file.type) : false;

  if (!hasValidExtension && !hasValidMime) {
    return "Unsupported resume format. Only PDF, DOC, and DOCX files are allowed.";
  }

  if (file.size === 0) {
    return "The selected resume file appears to be empty.";
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    return "Resume file size exceeds the 5 MB limit.";
  }

  return undefined;
}

export function validateCoverLetterFileMeta(file: {
  name: string;
  size: number;
  type: string;
}): string | undefined {
  if (!file || !file.name) return undefined;

  const lowerName = file.name.toLowerCase();
  const hasValidExtension = ACCEPTED_COVER_LETTER_EXTENSIONS.some((ext) =>
    lowerName.endsWith(ext)
  );
  const hasValidMime = file.type ? ACCEPTED_COVER_LETTER_MIME_TYPES.has(file.type) : false;

  if (!hasValidExtension && !hasValidMime) {
    return "Unsupported cover letter format. Upload PDF, DOC, DOCX, or TXT.";
  }

  if (file.size === 0) {
    return "The cover letter file appears to be empty.";
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    return "Cover letter file exceeds the 5 MB limit.";
  }

  return undefined;
}

/**
 * Verifies file magic bytes on the server to prevent spoofed file extensions.
 */
export function verifyDocumentSignature(bytes: Uint8Array, filename: string): boolean {
  const lower = filename.toLowerCase();
  if (bytes.length < 4) return false;

  if (lower.endsWith(".pdf")) {
    // %PDF
    return bytes[0] === 0x25 && bytes[1] === 0x50 && bytes[2] === 0x44 && bytes[3] === 0x46;
  }

  if (lower.endsWith(".docx")) {
    // ZIP container: PK\x03\x04
    return bytes[0] === 0x50 && bytes[1] === 0x4b && bytes[2] === 0x03 && bytes[3] === 0x04;
  }

  if (lower.endsWith(".doc")) {
    // OLE2 Compound Document: D0 CF 11 E0 A1 B1 1A E1
    return (
      bytes.length >= 8 &&
      bytes[0] === 0xd0 &&
      bytes[1] === 0xcf &&
      bytes[2] === 0x11 &&
      bytes[3] === 0xe0 &&
      bytes[4] === 0xa1 &&
      bytes[5] === 0xb1 &&
      bytes[6] === 0x1a &&
      bytes[7] === 0xe1
    );
  }

  if (lower.endsWith(".txt")) {
    // Ensure no null bytes in plain text
    return !bytes.subarray(0, Math.min(bytes.length, 512)).includes(0);
  }

  return false;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) {
    return `${bytes} B`;
  }
  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}
