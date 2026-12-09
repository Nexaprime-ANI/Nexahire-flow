export const MAX_RESUME_SIZE_BYTES = 5 * 1024 * 1024; // 5 MB

export const ACCEPTED_RESUME_EXTENSIONS = [".pdf"] as const;

export const ACCEPTED_RESUME_MIME_TYPES = new Set(["application/pdf"]);

export const RESUME_ACCEPT_ATTR = [
  ...ACCEPTED_RESUME_EXTENSIONS,
  ...ACCEPTED_RESUME_MIME_TYPES,
].join(",");

export const ACCEPTED_COVER_LETTER_EXTENSIONS = [".pdf", ".doc", ".docx", ".txt"] as const;

export const ACCEPTED_COVER_LETTER_MIME_TYPES = new Set([
  "application/pdf",
  "application/msword",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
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

export type ValidationErrorCode =
  | "REQUIRED"
  | "INVALID_FORMAT"
  | "FILE_REQUIRED"
  | "INVALID_FILE_TYPE"
  | "FILE_TOO_LARGE"
  | "CONSENT_REQUIRED";

export interface StructuredValidationError {
  field: string;
  code: ValidationErrorCode;
  message: string;
}

export type ApplicationFormErrors = Partial<Record<ApplicationFieldKey, string>>;

const N8N_FIELD_TO_FORM_KEY: Record<string, ApplicationFieldKey> = {
  full_name: "fullName",
  fullname: "fullName",
  email: "email",
  phone: "mobileNumber",
  mobilenumber: "mobileNumber",
  alternatenumber: "alternateNumber",
  department: "department",
  position: "jobTitle",
  job_title: "jobTitle",
  jobtitle: "jobTitle",
  experience_level: "experienceLevel",
  experiencelevel: "experienceLevel",
  employmenttype: "employmentType",
  employmentstatus: "employmentStatus",
  applicationtype: "applicationType",
  location: "currentLocation",
  currentlocation: "currentLocation",
  state: "state",
  country: "country",
  qualification: "highestQualification",
  highestqualification: "highestQualification",
  degree: "degree",
  college: "college",
  passingyear: "passingYear",
  totalexperience: "totalExperience",
  skills: "skills",
  linkedin: "linkedinUrl",
  linkedinurl: "linkedinUrl",
  portfolio: "portfolioUrl",
  portfoliourl: "portfolioUrl",
  resume: "resume",
  cover_letter: "coverLetter",
  coverletter: "coverLetter",
  consent: "privacyConsent",
  accuracydeclaration: "accuracyDeclaration",
  privacyconsent: "privacyConsent",
  communicationconsent: "communicationConsent",
};

const FORM_KEY_TO_N8N_FIELD: Partial<Record<ApplicationFieldKey, string>> = {
  fullName: "full_name",
  email: "email",
  mobileNumber: "phone",
  alternateNumber: "alternateNumber",
  currentLocation: "location",
  state: "state",
  country: "country",
  linkedinUrl: "linkedin",
  portfolioUrl: "portfolio",
  applicationType: "applicationType",
  department: "department",
  jobTitle: "position",
  employmentType: "employmentType",
  experienceLevel: "experience_level",
  employmentStatus: "employmentStatus",
  highestQualification: "qualification",
  degree: "degree",
  college: "college",
  passingYear: "passingYear",
  percentageOrCgpa: "percentageOrCgpa",
  totalExperience: "totalExperience",
  skills: "skills",
  resume: "resume",
  coverLetter: "cover_letter",
  accuracyDeclaration: "consent",
  privacyConsent: "consent",
  communicationConsent: "consent",
};

export function toN8nFieldName(key: ApplicationFieldKey): string {
  return FORM_KEY_TO_N8N_FIELD[key] ?? key;
}

export function mapN8nFieldToFormKey(rawField: string): ApplicationFieldKey | undefined {
  const normalized = rawField.trim().toLowerCase();
  if (N8N_FIELD_TO_FORM_KEY[normalized]) {
    return N8N_FIELD_TO_FORM_KEY[normalized];
  }
  if (normalized.includes("full_name") || normalized.includes("fullname")) return "fullName";
  if (normalized.includes("email")) return "email";
  if (normalized.includes("phone") || normalized.includes("mobile")) return "mobileNumber";
  if (normalized.includes("department")) return "department";
  if (normalized.includes("position") || normalized.includes("job_title")) return "jobTitle";
  if (normalized.includes("experience_level")) return "experienceLevel";
  if (normalized.includes("location")) return "currentLocation";
  if (normalized.includes("qualification")) return "highestQualification";
  if (normalized.includes("linkedin")) return "linkedinUrl";
  if (normalized.includes("portfolio")) return "portfolioUrl";
  if (normalized.includes("resume")) return "resume";
  if (normalized.includes("consent")) return "privacyConsent";
  return undefined;
}

export function inferValidationErrorCode(field: string, message: string): ValidationErrorCode {
  const lowerMsg = message.toLowerCase();
  const lowerField = field.toLowerCase();

  if (lowerField === "resume" || lowerMsg.includes("resume")) {
    if (lowerMsg.includes("5 mb") || lowerMsg.includes("exceed") || lowerMsg.includes("large")) {
      return "FILE_TOO_LARGE";
    }
    if (
      lowerMsg.includes("pdf") ||
      lowerMsg.includes("format") ||
      lowerMsg.includes("type") ||
      lowerMsg.includes("signature")
    ) {
      return "INVALID_FILE_TYPE";
    }
    return "FILE_REQUIRED";
  }

  if (lowerField.includes("consent") || lowerMsg.includes("consent")) {
    return "CONSENT_REQUIRED";
  }

  if (lowerMsg.includes("required") || lowerMsg.includes("missing")) {
    return "REQUIRED";
  }

  return "INVALID_FORMAT";
}

export function toStructuredValidationErrors(
  errors: ApplicationFormErrors
): StructuredValidationError[] {
  return Object.entries(errors)
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].length > 0)
    .map(([key, message]) => {
      const n8nField = toN8nFieldName(key as ApplicationFieldKey);
      return {
        field: n8nField,
        code: inferValidationErrorCode(n8nField, message),
        message,
      };
    });
}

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
  if (!/^[+\d\s()-]+$/.test(trimmed)) {
    return `${label} contains invalid characters.`;
  }
  const normalized = trimmed.replace(/[\s()-]/g, "");
  if (!/^\+?[0-9]{7,15}$/.test(normalized)) {
    return `Please enter a valid ${label.toLowerCase()} (7–15 digits).`;
  }
  return undefined;
}

const STRICT_URL_REGEX =
  /^https?:\/\/(?:[a-z0-9-]+\.)+[a-z]{2,}(?::\d+)?(?:[/?#][^\s]*)?$/i;

export function validateOptionalUrl(value: string, label: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  if (!STRICT_URL_REGEX.test(trimmed)) {
    return `Please enter a valid ${label} (e.g. https://example.com).`;
  }
  return undefined;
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
    return "Resume must be a PDF file for automated resume screening.";
  }

  if (file.size === 0) {
    return "The selected resume file appears to be empty.";
  }

  if (file.size > MAX_RESUME_SIZE_BYTES) {
    return "Resume file must not exceed 5 MB.";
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
