import crypto from "crypto";
import { NextResponse } from "next/server";
import { normalizeApplicationSource } from "@/lib/constants";
import { dispatchN8nWebhook } from "@/lib/n8n";
import {
  StoredApplicationRecord,
  appendAuditLog,
  deleteApplicationRecord,
  findDuplicateApplication,
  generateApplicationId,
  generateDownloadToken,
  saveApplicationRecord,
  storePrivateDocument,
} from "@/lib/storage";
import {
  ApplicationFormErrors,
  sanitizeText,
  toStructuredValidationErrors,
  validateCoverLetterFileMeta,
  validateEmail,
  validateOptionalScore,
  validateOptionalUrl,
  validatePassingYear,
  validatePhone,
  validateRequiredText,
  validateResumeMeta,
  validateSkillsList,
  verifyDocumentSignature,
} from "@/lib/validation";

function parseBooleanField(value: FormDataEntryValue | null): boolean {
  if (typeof value !== "string") return false;
  const normalized = value.trim().toLowerCase();
  return normalized === "true" || normalized === "1" || normalized === "on" || normalized === "yes";
}

function parseSkillsField(formData: FormData): string[] {
  const rawEntries = formData.getAll("skills");
  const collected: string[] = [];

  for (const entry of rawEntries) {
    if (typeof entry !== "string") continue;
    const trimmed = entry.trim();
    if (!trimmed) continue;

    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          for (const item of parsed) {
            const clean = sanitizeText(String(item), 60);
            if (clean) collected.push(clean);
          }
          continue;
        }
      } catch {
        // Fallback to comma-separated parsing
      }
    }

    for (const part of trimmed.split(",")) {
      const clean = sanitizeText(part, 60);
      if (clean) collected.push(clean);
    }
  }

  return Array.from(new Set(collected));
}

export async function POST(request: Request) {
  const submissionId = `SUB-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const attemptTimestamp = new Date().toISOString();

  try {
    let formData: FormData;
    try {
      formData = await request.formData();
    } catch {
      return NextResponse.json(
        {
          success: false,
          status: "validation_failed",
          submissionId,
          message: "Invalid request payload. Expected multipart/form-data.",
          errors: [],
        },
        { status: 400 }
      );
    }

    // Section A - Personal Information
    const fullName = sanitizeText(formData.get("fullName"), 120);
    const email = sanitizeText(formData.get("email"), 160);
    const mobileNumber = sanitizeText(formData.get("mobileNumber"), 30);
    const alternateNumber = sanitizeText(formData.get("alternateNumber"), 30);
    const currentLocation = sanitizeText(formData.get("currentLocation"), 120);
    const state = sanitizeText(formData.get("state"), 100);
    const country = sanitizeText(formData.get("country"), 100);
    const linkedinUrl = sanitizeText(formData.get("linkedinUrl"), 300);
    const portfolioUrl = sanitizeText(formData.get("portfolioUrl"), 300);

    // Section B - Application Information
    const applicationType = sanitizeText(formData.get("applicationType"), 80);
    const department = sanitizeText(formData.get("department"), 100);
    const jobTitle = sanitizeText(formData.get("jobTitle"), 140);
    const employmentType = sanitizeText(formData.get("employmentType"), 60);
    const experienceLevel = sanitizeText(formData.get("experienceLevel"), 60);
    const employmentStatus = sanitizeText(formData.get("employmentStatus"), 80);
    const expectedJoiningDate = sanitizeText(formData.get("expectedJoiningDate"), 30);

    // Section C - Educational Information
    const highestQualification = sanitizeText(formData.get("highestQualification"), 80);
    const degree = sanitizeText(formData.get("degree"), 140);
    const specialization = sanitizeText(formData.get("specialization"), 140);
    const college = sanitizeText(formData.get("college"), 180);
    const passingYearRaw = sanitizeText(formData.get("passingYear"), 10);
    const percentageOrCgpa = sanitizeText(formData.get("percentageOrCgpa"), 20);

    // Section D - Professional Information
    const totalExperience = sanitizeText(formData.get("totalExperience"), 80);
    const previousCompany = sanitizeText(formData.get("previousCompany"), 140);
    const currentJobTitle = sanitizeText(formData.get("currentJobTitle"), 140);
    const skills = parseSkillsField(formData);
    const projectExperience = sanitizeText(formData.get("projectExperience"), 2000);
    const noticePeriod = sanitizeText(formData.get("noticePeriod"), 60);

    // Section E - Resume & Cover Letter
    const resumeEntry = formData.get("resume");
    const coverLetterEntry = formData.get("coverLetter");

    // Section F - Declarations & Consents
    const accuracyDeclaration = parseBooleanField(formData.get("accuracyDeclaration"));
    const privacyConsent = parseBooleanField(formData.get("privacyConsent"));
    const communicationConsent = parseBooleanField(formData.get("communicationConsent"));

    // Source tracking
    const source = normalizeApplicationSource(sanitizeText(formData.get("source"), 60));

    // Validate fields
    const errors: ApplicationFormErrors = {};

    const fullNameErr = validateRequiredText(fullName, "Full Name");
    if (fullNameErr) errors.fullName = fullNameErr;

    const emailErr = validateEmail(email);
    if (emailErr) errors.email = emailErr;

    const mobileErr = validatePhone(mobileNumber, true, "Mobile Number");
    if (mobileErr) errors.mobileNumber = mobileErr;

    const altErr = validatePhone(alternateNumber, false, "Alternate Contact Number");
    if (altErr) errors.alternateNumber = altErr;

    const locErr = validateRequiredText(currentLocation, "Current Location");
    if (locErr) errors.currentLocation = locErr;

    const stateErr = validateRequiredText(state, "State", 1);
    if (stateErr) errors.state = stateErr;

    const countryErr = validateRequiredText(country, "Country", 1);
    if (countryErr) errors.country = countryErr;

    const linkedinErr = validateOptionalUrl(linkedinUrl, "LinkedIn Profile URL");
    if (linkedinErr) errors.linkedinUrl = linkedinErr;

    const portfolioErr = validateOptionalUrl(portfolioUrl, "Portfolio/GitHub URL");
    if (portfolioErr) errors.portfolioUrl = portfolioErr;

    const appTypeErr = validateRequiredText(applicationType, "Job Application Type", 1);
    if (appTypeErr) errors.applicationType = appTypeErr;

    const deptErr = validateRequiredText(department, "Preferred Department", 1);
    if (deptErr) errors.department = deptErr;

    const jobTitleErr = validateRequiredText(jobTitle, "Applying For", 1);
    if (jobTitleErr) errors.jobTitle = jobTitleErr;

    const empTypeErr = validateRequiredText(employmentType, "Employment Type", 1);
    if (empTypeErr) errors.employmentType = empTypeErr;

    const expLvlErr = validateRequiredText(experienceLevel, "Experience Level", 1);
    if (expLvlErr) errors.experienceLevel = expLvlErr;

    const empStatErr = validateRequiredText(employmentStatus, "Current Employment Status", 1);
    if (empStatErr) errors.employmentStatus = empStatErr;

    const qualErr = validateRequiredText(highestQualification, "Highest Qualification", 1);
    if (qualErr) errors.highestQualification = qualErr;

    const degreeErr = validateRequiredText(degree, "Degree/Course Name");
    if (degreeErr) errors.degree = degreeErr;

    const collegeErr = validateRequiredText(college, "College/University");
    if (collegeErr) errors.college = collegeErr;

    const passingErr = validatePassingYear(passingYearRaw);
    if (passingErr) errors.passingYear = passingErr;

    const scoreErr = validateOptionalScore(percentageOrCgpa);
    if (scoreErr) errors.percentageOrCgpa = scoreErr;

    const totalExpErr = validateRequiredText(totalExperience, "Total Work Experience", 1);
    if (totalExpErr) errors.totalExperience = totalExpErr;

    const skillsErr = validateSkillsList(skills);
    if (skillsErr) errors.skills = skillsErr;

    if (!accuracyDeclaration) {
      errors.accuracyDeclaration = "Please confirm the information accuracy declaration.";
    }
    if (!privacyConsent) {
      errors.privacyConsent = "Please accept the Privacy Policy consent.";
    }
    if (!communicationConsent) {
      errors.communicationConsent = "Please accept recruitment communication consent.";
    }

    let resumeBytes: Uint8Array | null = null;
    if (!(resumeEntry instanceof File)) {
      errors.resume = "Please upload your resume.";
    } else {
      const metaErr = validateResumeMeta({
        name: resumeEntry.name,
        size: resumeEntry.size,
        type: resumeEntry.type,
      });
      if (metaErr) {
        errors.resume = metaErr;
      } else {
        resumeBytes = new Uint8Array(await resumeEntry.arrayBuffer());
        if (!verifyDocumentSignature(resumeBytes, resumeEntry.name)) {
          errors.resume =
            "File signature verification failed. Please upload a genuine PDF, DOC, or DOCX file.";
        }
      }
    }

    let coverLetterFileBytes: Uint8Array | null = null;
    let coverLetterText: string | undefined;
    if (coverLetterEntry instanceof File && coverLetterEntry.size > 0) {
      const clErr = validateCoverLetterFileMeta({
        name: coverLetterEntry.name,
        size: coverLetterEntry.size,
        type: coverLetterEntry.type,
      });
      if (clErr) {
        errors.coverLetter = clErr;
      } else {
        coverLetterFileBytes = new Uint8Array(await coverLetterEntry.arrayBuffer());
        if (!verifyDocumentSignature(coverLetterFileBytes, coverLetterEntry.name)) {
          errors.coverLetter =
            "Cover letter file signature verification failed. Upload a valid PDF, DOC, DOCX, or TXT file.";
        }
      }
    } else if (typeof coverLetterEntry === "string") {
      const cleaned = sanitizeText(coverLetterEntry, 3000);
      if (cleaned) coverLetterText = cleaned;
    }

    if (Object.keys(errors).length > 0) {
      const structuredErrors = toStructuredValidationErrors(errors);
      await appendAuditLog("submission_tracking", {
        submissionId,
        submittedAt: attemptTimestamp,
        candidateEmail: email || null,
        validationStatus: "validation_failed",
        invalidFields: structuredErrors.map((e) => e.field),
        errorDetails: structuredErrors,
        applicationId: null,
        processingStatus: "validation_failed",
      });

      return NextResponse.json(
        {
          success: false,
          status: "validation_failed",
          submissionId,
          message: "Please correct the errors in your application.",
          errors: structuredErrors,
          fieldErrors: errors,
        },
        { status: 400 }
      );
    }

    // Duplicate application check
    const existing = await findDuplicateApplication(email, jobTitle);
    if (existing) {
      await appendAuditLog("submission_tracking", {
        submissionId,
        submittedAt: attemptTimestamp,
        candidateEmail: email,
        validationStatus: "validation_failed",
        invalidFields: ["email", "position"],
        errorDetails: [
          {
            field: "email",
            code: "DUPLICATE",
            message: `Existing application reference: ${existing.applicationId}`,
          },
        ],
        applicationId: null,
        processingStatus: "duplicate",
      });
      return NextResponse.json(
        {
          success: false,
          status: "duplicate",
          code: "DUPLICATE_APPLICATION",
          submissionId,
          message: `An application from ${email} for "${jobTitle}" has already been received.`,
        },
        { status: 409 }
      );
    }

    const applicationId = generateApplicationId();
    const submittedAt = new Date().toISOString();
    const resumeFile = resumeEntry as File;

    // Store resume securely in private server storage
    const resumeStorageRef = await storePrivateDocument(
      applicationId,
      "resume",
      resumeFile.name,
      resumeBytes!
    );

    let coverLetterRecord: StoredApplicationRecord["coverLetter"];
    if (coverLetterEntry instanceof File && coverLetterFileBytes) {
      const clStorageRef = await storePrivateDocument(
        applicationId,
        "cover-letter",
        coverLetterEntry.name,
        coverLetterFileBytes
      );
      coverLetterRecord = {
        kind: "file",
        originalName: coverLetterEntry.name,
        mimeType: coverLetterEntry.type || "application/octet-stream",
        size: coverLetterEntry.size,
        storageRef: clStorageRef,
      };
    } else if (coverLetterText) {
      coverLetterRecord = {
        kind: "text",
        text: coverLetterText,
      };
    }

    const record: StoredApplicationRecord = {
      applicationId,
      submittedAt,
      source,
      processingStatus: "pending_webhook",
      webhookAttempts: 0,
      personal: {
        fullName,
        email,
        mobileNumber,
        ...(alternateNumber ? { alternateNumber } : {}),
        currentLocation,
        state,
        country,
        ...(linkedinUrl ? { linkedinUrl } : {}),
        ...(portfolioUrl ? { portfolioUrl } : {}),
      },
      application: {
        applicationType,
        department,
        jobTitle,
        employmentType,
        experienceLevel,
        employmentStatus,
        ...(expectedJoiningDate ? { expectedJoiningDate } : {}),
      },
      education: {
        highestQualification,
        degree,
        ...(specialization ? { specialization } : {}),
        college,
        passingYear: Number(passingYearRaw),
        ...(percentageOrCgpa ? { percentageOrCgpa } : {}),
      },
      professional: {
        totalExperience,
        ...(previousCompany ? { previousCompany } : {}),
        ...(currentJobTitle ? { currentJobTitle } : {}),
        skills,
        ...(projectExperience ? { projectExperience } : {}),
        ...(noticePeriod ? { noticePeriod } : {}),
      },
      resume: {
        originalName: resumeFile.name,
        mimeType: resumeFile.type || "application/octet-stream",
        size: resumeFile.size,
        storageRef: resumeStorageRef,
        accessPath: `/api/recruitment/resumes/${applicationId}`,
        downloadToken: generateDownloadToken(),
      },
      ...(coverLetterRecord ? { coverLetter: coverLetterRecord } : {}),
      consents: {
        accuracyDeclaration,
        privacyConsent,
        communicationConsent,
      },
    };

    await saveApplicationRecord(record);
    await appendAuditLog("application_stored", {
      applicationId,
      source,
      department,
      jobTitle,
      resumeStorageRef,
    });

    const requestOrigin = new URL(request.url).origin;
    const webhookResult = await dispatchN8nWebhook(record, requestOrigin, {
      resumeBytes: resumeBytes!,
      coverLetterBytes: coverLetterFileBytes ?? undefined,
    });

    if (webhookResult.status === "webhook_rejected") {
      // Rejected attempts must not leave behind local records that block future valid retries
      await deleteApplicationRecord(applicationId);

      await appendAuditLog("submission_tracking", {
        submissionId,
        submittedAt: attemptTimestamp,
        candidateEmail: email,
        validationStatus: "validation_failed",
        invalidFields: webhookResult.structuredErrors?.map((e) => e.field) ?? [],
        errorDetails: webhookResult.structuredErrors ?? [],
        applicationId: null,
        processingStatus: webhookResult.duplicate ? "duplicate" : "validation_failed",
      });

      const preservedStatus =
        webhookResult.duplicate
          ? 409
          : webhookResult.httpStatus === 400 || webhookResult.httpStatus === 422
            ? webhookResult.httpStatus
            : 400;

      return NextResponse.json(
        {
          success: false,
          status: webhookResult.duplicate ? "duplicate" : "validation_failed",
          code: webhookResult.duplicate ? "DUPLICATE_APPLICATION" : "WEBHOOK_VALIDATION_FAILED",
          submissionId,
          processingStatus: "validation_failed",
          message:
            webhookResult.error ||
            "Please correct the errors in your application.",
          errors: webhookResult.structuredErrors ?? [],
          ...(webhookResult.validationErrors ? { fieldErrors: webhookResult.validationErrors } : {}),
          ...(webhookResult.validationMessages
            ? { validationErrors: webhookResult.validationMessages }
            : {}),
          webhookResponse: webhookResult.webhookData ?? null,
        },
        { status: preservedStatus }
      );
    }

    if (webhookResult.status !== "webhook_delivered") {
      await appendAuditLog("submission_tracking", {
        submissionId,
        submittedAt: attemptTimestamp,
        candidateEmail: email,
        validationStatus: "validation_passed",
        invalidFields: [],
        errorDetails: [
          {
            field: "webhook",
            code: "WEBHOOK_UNAVAILABLE",
            message: webhookResult.error || "n8n webhook unavailable",
          },
        ],
        applicationId: null,
        processingStatus: "webhook_failed",
      });

      return NextResponse.json(
        {
          success: false,
          status: "submission_failed",
          submissionId,
          processingStatus: "webhook_failed",
          message:
            "Unable to submit your application to the recruitment system right now. Please try again in a moment.",
          ...(webhookResult.error ? { webhookError: webhookResult.error } : {}),
        },
        { status: 502 }
      );
    }

    const finalApplicationId = webhookResult.remoteApplicationId ?? applicationId;
    const finalSubmittedAt = webhookResult.remoteSubmittedAt ?? submittedAt;

    await appendAuditLog("submission_tracking", {
      submissionId,
      submittedAt: finalSubmittedAt,
      candidateEmail: email,
      validationStatus: "validation_passed",
      invalidFields: [],
      errorDetails: [],
      applicationId: finalApplicationId,
      processingStatus: webhookResult.remoteStatus ?? "received",
    });

    return NextResponse.json(
      {
        success: true,
        status: webhookResult.remoteStatus ?? "received",
        submissionId,
        applicationId: finalApplicationId,
        application_id: finalApplicationId,
        localApplicationId: applicationId,
        submittedAt: finalSubmittedAt,
        submitted_at: finalSubmittedAt,
        source,
        processingStatus: webhookResult.remoteStatus ?? "received",
        webhookDelivered: true,
        webhookResponse: webhookResult.webhookData ?? null,
        message:
          webhookResult.remoteMessage ||
          "Application received successfully. Screening will continue in the background.",
        summary: {
          fullName: record.personal.fullName,
          email: record.personal.email,
          mobileNumber: record.personal.mobileNumber,
          department: record.application.department,
          jobTitle: record.application.jobTitle,
          resumeName: record.resume.originalName,
          resumeSize: record.resume.size,
        },
      },
      { status: 202 }
    );
  } catch (err: unknown) {
    console.error("[NexaHire API] POST /api/recruitment/applications error:", err);
    await appendAuditLog("application_submission_error", {
      submissionId,
      error: err instanceof Error ? err.message : "Unknown error",
    });
    return NextResponse.json(
      {
        success: false,
        status: "submission_failed",
        submissionId,
        message: "Unable to process your application right now. Please try again.",
      },
      { status: 500 }
    );
  }
}
