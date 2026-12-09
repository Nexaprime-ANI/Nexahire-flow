"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ACTIVE_JOB_OPENINGS,
  ApplicationSource,
  COUNTRIES,
  DECLARATION_TEXT,
  DEPARTMENTS,
  EMPLOYMENT_STATUSES,
  EMPLOYMENT_TYPES,
  EXPERIENCE_LEVELS,
  GENERAL_JOB_OPTIONS,
  HIGHEST_QUALIFICATIONS,
  JOB_APPLICATION_TYPES,
  JobOpening,
  NOTICE_PERIODS,
  SUGGESTED_SKILLS,
  TOTAL_WORK_EXPERIENCES,
  getPassingYearOptions,
  getStatesForCountry,
  normalizeApplicationSource,
} from "@/lib/constants";
import {
  ApplicationFieldKey,
  ApplicationFormErrors,
  COVER_LETTER_ACCEPT_ATTR,
  RESUME_ACCEPT_ATTR,
  formatFileSize,
  mapN8nFieldToFormKey,
  validateCoverLetterFileMeta,
  validateEmail,
  validateOptionalScore,
  validateOptionalUrl,
  validatePassingYear,
  validatePhone,
  validateRequiredText,
  validateResumeMeta,
  validateSkillsList,
} from "@/lib/validation";
import { FieldWrapper, SectionCard, inputClassName } from "@/components/FormPrimitives";

interface NexaHireFormProps {
  initialSource?: string;
}

interface WebhookHealthState {
  status: "checking" | "valid" | "invalid";
  message: string;
  url?: string;
}

async function queryWebhookValidation(): Promise<WebhookHealthState> {
  try {
    const res = await fetch("/api/recruitment/webhooks/validate", {
      cache: "no-store",
    });
    if (!res.ok) {
      return {
        status: "invalid",
        message: `Webhook validation check failed (HTTP ${res.status}).`,
      };
    }
    const data = await res.json();
    return {
      status: data.valid ? "valid" : "invalid",
      message:
        typeof data.message === "string"
          ? data.message
          : data.valid
            ? "Webhook verified."
            : "Webhook validation failed.",
      url: typeof data.url === "string" ? data.url : undefined,
    };
  } catch {
    return {
      status: "invalid",
      message: "Could not fetch webhook validation status.",
    };
  }
}

interface SubmissionSuccessPayload {
  success: true;
  applicationId: string;
  localApplicationId?: string;
  submittedAt: string;
  source: ApplicationSource;
  processingStatus: string;
  webhookDelivered?: boolean;
  webhookError?: string;
  webhookResponse?: unknown;
  message: string;
  summary: {
    fullName: string;
    email: string;
    mobileNumber: string;
    department: string;
    jobTitle: string;
    resumeName: string;
    resumeSize: number;
  };
}

interface FormState {
  // Section A
  fullName: string;
  email: string;
  mobileNumber: string;
  alternateNumber: string;
  currentLocation: string;
  country: string;
  state: string;
  linkedinUrl: string;
  portfolioUrl: string;
  // Section B
  applicationType: string;
  department: string;
  jobTitle: string;
  employmentType: string;
  experienceLevel: string;
  employmentStatus: string;
  expectedJoiningDate: string;
  // Section C
  highestQualification: string;
  degree: string;
  specialization: string;
  college: string;
  passingYear: string;
  percentageOrCgpa: string;
  // Section D
  totalExperience: string;
  previousCompany: string;
  currentJobTitle: string;
  projectExperience: string;
  noticePeriod: string;
  // Section F
  accuracyDeclaration: boolean;
  privacyConsent: boolean;
  communicationConsent: boolean;
}

const INITIAL_STATE: FormState = {
  fullName: "",
  email: "",
  mobileNumber: "",
  alternateNumber: "",
  currentLocation: "",
  country: "India",
  state: "",
  linkedinUrl: "",
  portfolioUrl: "",
  applicationType: "",
  department: "",
  jobTitle: "",
  employmentType: "",
  experienceLevel: "",
  employmentStatus: "",
  expectedJoiningDate: "",
  highestQualification: "",
  degree: "",
  specialization: "",
  college: "",
  passingYear: "",
  percentageOrCgpa: "",
  totalExperience: "",
  previousCompany: "",
  currentJobTitle: "",
  projectExperience: "",
  noticePeriod: "",
  accuracyDeclaration: false,
  privacyConsent: false,
  communicationConsent: false,
};

export default function NexaHireForm({ initialSource }: NexaHireFormProps) {
  const [form, setForm] = useState<FormState>(INITIAL_STATE);
  const [skills, setSkills] = useState<string[]>([]);
  const [skillInput, setSkillInput] = useState("");

  const [resume, setResume] = useState<File | null>(null);
  const [coverLetterMode, setCoverLetterMode] = useState<"text" | "file">("text");
  const [coverLetterText, setCoverLetterText] = useState("");
  const [coverLetterFile, setCoverLetterFile] = useState<File | null>(null);

  const [openings, setOpenings] = useState<JobOpening[]>(ACTIVE_JOB_OPENINGS);
  const [source, setSource] = useState<ApplicationSource>(() =>
    normalizeApplicationSource(initialSource)
  );

  const [errors, setErrors] = useState<ApplicationFormErrors>({});
  const [submitBanner, setSubmitBanner] = useState<{
    type: "error" | "duplicate";
    message: string;
    details?: string[];
  } | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isRetryingWebhook, setIsRetryingWebhook] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [receipt, setReceipt] = useState<SubmissionSuccessPayload | null>(null);
  const [webhookHealth, setWebhookHealth] = useState<WebhookHealthState>({
    status: "checking",
    message: "Checking n8n webhook...",
  });

  const resumeInputRef = useRef<HTMLInputElement>(null);
  const coverLetterInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);

  const passingYears = useMemo(() => getPassingYearOptions(), []);
  const stateOptions = useMemo(() => getStatesForCountry(form.country), [form.country]);

  const fetchWebhookValidation = async () => {
    setWebhookHealth({
      status: "checking",
      message: "Validating n8n webhook...",
    });
    const nextHealth = await queryWebhookValidation();
    setWebhookHealth(nextHealth);
  };

  // Sync ?source= query param client-side, fetch active openings, & fetch webhook validation
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const paramSource = params.get("source");
    if (paramSource) {
      setSource(normalizeApplicationSource(paramSource));
    }

    let cancelled = false;
    fetch("/api/recruitment/openings")
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data && Array.isArray(data.openings)) {
          setOpenings(data.openings);
        }
      })
      .catch(() => {
        // Retain static fallback openings
      });

    queryWebhookValidation().then((nextHealth) => {
      if (!cancelled) {
        setWebhookHealth(nextHealth);
      }
    });

    return () => {
      cancelled = true;
    };
  }, []);

  const availableJobTitles = useMemo(() => {
    const filtered = form.department
      ? openings.filter((item) => item.department === form.department)
      : openings;
    const titles = filtered.map((item) => item.title);
    for (const general of GENERAL_JOB_OPTIONS) {
      if (!titles.includes(general)) {
        titles.push(general);
      }
    }
    return titles;
  }, [form.department, openings]);

  const clearError = (field: ApplicationFieldKey) => {
    setErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const updateField = <K extends keyof FormState>(field: K, value: FormState[K]) => {
    setForm((prev) => {
      const next = { ...prev, [field]: value };
      if (field === "country") {
        const validStates = getStatesForCountry(String(value));
        if (!validStates.includes(prev.state)) {
          next.state = "";
        }
      }
      if (field === "department") {
        const matchingOpenings = openings
          .filter((o) => o.department === String(value))
          .map((o) => o.title);
        const allowed = [...matchingOpenings, ...GENERAL_JOB_OPTIONS];
        if (prev.jobTitle && !allowed.includes(prev.jobTitle)) {
          next.jobTitle = "";
        }
      }
      return next;
    });
    clearError(field as ApplicationFieldKey);
  };

  const addSkill = (raw: string) => {
    const cleaned = raw.trim();
    if (!cleaned) return;
    setSkills((prev) => {
      if (prev.some((s) => s.toLowerCase() === cleaned.toLowerCase())) {
        return prev;
      }
      return [...prev, cleaned];
    });
    setSkillInput("");
    clearError("skills");
  };

  const removeSkill = (target: string) => {
    setSkills((prev) => prev.filter((s) => s !== target));
  };

  const handleResumeSelection = (file: File | null) => {
    if (!file) return;
    const err = validateResumeMeta({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (err) {
      setResume(null);
      setErrors((prev) => ({ ...prev, resume: err }));
      return;
    }
    setResume(file);
    clearError("resume");
  };

  const handleCoverLetterSelection = (file: File | null) => {
    if (!file) return;
    const err = validateCoverLetterFileMeta({
      name: file.name,
      size: file.size,
      type: file.type,
    });
    if (err) {
      setCoverLetterFile(null);
      setErrors((prev) => ({ ...prev, coverLetter: err }));
      return;
    }
    setCoverLetterFile(file);
    clearError("coverLetter");
  };

  const validateAll = (): ApplicationFormErrors => {
    const next: ApplicationFormErrors = {};

    const fullNameErr = validateRequiredText(form.fullName, "Full Name");
    if (fullNameErr) next.fullName = fullNameErr;

    const emailErr = validateEmail(form.email);
    if (emailErr) next.email = emailErr;

    const mobileErr = validatePhone(form.mobileNumber, true, "Mobile Number");
    if (mobileErr) next.mobileNumber = mobileErr;

    const altErr = validatePhone(form.alternateNumber, false, "Alternate Contact Number");
    if (altErr) next.alternateNumber = altErr;

    const locErr = validateRequiredText(form.currentLocation, "Current Location");
    if (locErr) next.currentLocation = locErr;

    const stateErr = validateRequiredText(form.state, "State", 1);
    if (stateErr) next.state = stateErr;

    const countryErr = validateRequiredText(form.country, "Country", 1);
    if (countryErr) next.country = countryErr;

    const linkedinErr = validateOptionalUrl(form.linkedinUrl, "LinkedIn Profile URL");
    if (linkedinErr) next.linkedinUrl = linkedinErr;

    const portfolioErr = validateOptionalUrl(form.portfolioUrl, "Portfolio/GitHub URL");
    if (portfolioErr) next.portfolioUrl = portfolioErr;

    const appTypeErr = validateRequiredText(form.applicationType, "Job Application Type", 1);
    if (appTypeErr) next.applicationType = appTypeErr;

    const deptErr = validateRequiredText(form.department, "Preferred Department", 1);
    if (deptErr) next.department = deptErr;

    const jobTitleErr = validateRequiredText(form.jobTitle, "Applying For", 1);
    if (jobTitleErr) next.jobTitle = jobTitleErr;

    const empTypeErr = validateRequiredText(form.employmentType, "Employment Type", 1);
    if (empTypeErr) next.employmentType = empTypeErr;

    const expLvlErr = validateRequiredText(form.experienceLevel, "Experience Level", 1);
    if (expLvlErr) next.experienceLevel = expLvlErr;

    const empStatErr = validateRequiredText(form.employmentStatus, "Current Employment Status", 1);
    if (empStatErr) next.employmentStatus = empStatErr;

    const qualErr = validateRequiredText(form.highestQualification, "Highest Qualification", 1);
    if (qualErr) next.highestQualification = qualErr;

    const degreeErr = validateRequiredText(form.degree, "Degree/Course Name");
    if (degreeErr) next.degree = degreeErr;

    const collegeErr = validateRequiredText(form.college, "College/University");
    if (collegeErr) next.college = collegeErr;

    const passingErr = validatePassingYear(form.passingYear);
    if (passingErr) next.passingYear = passingErr;

    const scoreErr = validateOptionalScore(form.percentageOrCgpa);
    if (scoreErr) next.percentageOrCgpa = scoreErr;

    const totalExpErr = validateRequiredText(form.totalExperience, "Total Work Experience", 1);
    if (totalExpErr) next.totalExperience = totalExpErr;

    const skillsErr = validateSkillsList(skills);
    if (skillsErr) next.skills = skillsErr;

    const resumeErr = resume
      ? validateResumeMeta({ name: resume.name, size: resume.size, type: resume.type })
      : "Please upload your resume.";
    if (resumeErr) next.resume = resumeErr;

    if (coverLetterMode === "file" && coverLetterFile) {
      const clErr = validateCoverLetterFileMeta({
        name: coverLetterFile.name,
        size: coverLetterFile.size,
        type: coverLetterFile.type,
      });
      if (clErr) next.coverLetter = clErr;
    }

    if (!form.accuracyDeclaration) {
      next.accuracyDeclaration = "Please confirm the accuracy of your information.";
    }
    if (!form.privacyConsent) {
      next.privacyConsent = "Please consent to the Privacy Policy.";
    }
    if (!form.communicationConsent) {
      next.communicationConsent = "Please consent to recruitment communication.";
    }

    return next;
  };

  const buildSubmissionFormData = (): FormData => {
    const fd = new FormData();
    fd.append("fullName", form.fullName.trim());
    fd.append("email", form.email.trim());
    fd.append("mobileNumber", form.mobileNumber.trim());
    if (form.alternateNumber.trim()) fd.append("alternateNumber", form.alternateNumber.trim());
    fd.append("currentLocation", form.currentLocation.trim());
    fd.append("state", form.state);
    fd.append("country", form.country);
    if (form.linkedinUrl.trim()) fd.append("linkedinUrl", form.linkedinUrl.trim());
    if (form.portfolioUrl.trim()) fd.append("portfolioUrl", form.portfolioUrl.trim());

    fd.append("applicationType", form.applicationType);
    fd.append("department", form.department);
    fd.append("jobTitle", form.jobTitle);
    fd.append("employmentType", form.employmentType);
    fd.append("experienceLevel", form.experienceLevel);
    fd.append("employmentStatus", form.employmentStatus);
    if (form.expectedJoiningDate) fd.append("expectedJoiningDate", form.expectedJoiningDate);

    fd.append("highestQualification", form.highestQualification);
    fd.append("degree", form.degree.trim());
    if (form.specialization.trim()) fd.append("specialization", form.specialization.trim());
    fd.append("college", form.college.trim());
    fd.append("passingYear", form.passingYear);
    if (form.percentageOrCgpa.trim()) fd.append("percentageOrCgpa", form.percentageOrCgpa.trim());

    fd.append("totalExperience", form.totalExperience);
    if (form.previousCompany.trim()) fd.append("previousCompany", form.previousCompany.trim());
    if (form.currentJobTitle.trim()) fd.append("currentJobTitle", form.currentJobTitle.trim());
    fd.append("skills", JSON.stringify(skills));
    if (form.projectExperience.trim()) fd.append("projectExperience", form.projectExperience.trim());
    if (form.noticePeriod) fd.append("noticePeriod", form.noticePeriod);

    if (resume) {
      fd.append("resume", resume);
    }
    if (coverLetterMode === "file" && coverLetterFile) {
      fd.append("coverLetter", coverLetterFile);
    } else if (coverLetterMode === "text" && coverLetterText.trim()) {
      fd.append("coverLetter", coverLetterText.trim());
    }

    fd.append("accuracyDeclaration", String(form.accuracyDeclaration));
    fd.append("privacyConsent", String(form.privacyConsent));
    fd.append("communicationConsent", String(form.communicationConsent));
    fd.append("source", source);

    return fd;
  };

  const focusFirstInvalidField = (fieldErrors: ApplicationFormErrors) => {
    const firstKey = Object.keys(fieldErrors)[0];
    if (!firstKey) return;
    const el = document.getElementById(firstKey);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.focus({ preventScroll: true });
    }
  };

  const submitForm = () => {
    if (isSubmitting) return;
    setSubmitBanner(null);

    const validationErrors = validateAll();
    if (Object.keys(validationErrors).length > 0) {
      setErrors(validationErrors);
      focusFirstInvalidField(validationErrors);
      return;
    }

    setIsSubmitting(true);
    setUploadProgress(0);

    const formData = buildSubmissionFormData();
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/recruitment/applications");

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) {
        const pct = Math.min(95, Math.round((event.loaded / event.total) * 100));
        setUploadProgress(pct);
      }
    };

    xhr.onload = () => {
      setUploadProgress(100);
      setIsSubmitting(false);

      if (xhr.status === 413) {
        setSubmitBanner({
          type: "error",
          message:
            "The uploaded files exceed the hosting server limit (4.5 MB). Please upload a smaller PDF.",
        });
        return;
      }

      try {
        const payload = JSON.parse(xhr.responseText);
        if (
          xhr.status >= 200 &&
          xhr.status < 300 &&
          payload.success &&
          typeof payload.applicationId === "string"
        ) {
          setReceipt(payload as SubmissionSuccessPayload);
          window.scrollTo({ top: 0, behavior: "smooth" });
          return;
        }

        const mappedErrors: ApplicationFormErrors = {};
        const detailMessages: string[] = [];

        if (payload.fieldErrors && typeof payload.fieldErrors === "object") {
          Object.assign(mappedErrors, payload.fieldErrors as ApplicationFormErrors);
        }

        if (Array.isArray(payload.errors)) {
          for (const entry of payload.errors) {
            if (typeof entry === "string" && entry.trim()) {
              detailMessages.push(entry.trim());
              const key = mapN8nFieldToFormKey(entry);
              if (key && !mappedErrors[key]) mappedErrors[key] = entry.trim();
            } else if (entry && typeof entry === "object") {
              const item = entry as { field?: string; message?: string };
              if (typeof item.message === "string" && item.message.trim()) {
                detailMessages.push(item.message.trim());
                const key = mapN8nFieldToFormKey(item.field || item.message);
                if (key && !mappedErrors[key]) mappedErrors[key] = item.message.trim();
              }
            }
          }
        } else if (payload.errors && typeof payload.errors === "object") {
          for (const [k, v] of Object.entries(payload.errors as Record<string, unknown>)) {
            if (typeof v === "string" && v.trim()) {
              detailMessages.push(v.trim());
              const key = mapN8nFieldToFormKey(k) ?? (k as ApplicationFieldKey);
              if (!mappedErrors[key]) mappedErrors[key] = v.trim();
            }
          }
        }

        if (Array.isArray(payload.validationErrors)) {
          for (const msg of payload.validationErrors) {
            if (typeof msg === "string" && msg.trim() && !detailMessages.includes(msg.trim())) {
              detailMessages.push(msg.trim());
            }
          }
        }

        if (Object.keys(mappedErrors).length > 0) {
          setErrors(mappedErrors);
          focusFirstInvalidField(mappedErrors);
        }

        setSubmitBanner({
          type: xhr.status === 409 ? "duplicate" : "error",
          message:
            payload.message || "Submission failed. Please check your details and try again.",
          details: detailMessages.length > 0 ? detailMessages : undefined,
        });
      } catch {
        setSubmitBanner({
          type: "error",
          message: "Unexpected response from server. Please retry your submission.",
        });
      }
    };

    xhr.onerror = () => {
      setIsSubmitting(false);
      setUploadProgress(0);
      setSubmitBanner({
        type: "error",
        message: "Upload failed due to a network error. Your entries are preserved — please retry.",
      });
    };

    xhr.send(formData);
  };

  const handleFormSubmit = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    submitForm();
  };

  const handleReset = () => {
    setForm(INITIAL_STATE);
    setSkills([]);
    setSkillInput("");
    setResume(null);
    setCoverLetterMode("text");
    setCoverLetterText("");
    setCoverLetterFile(null);
    setErrors({});
    setSubmitBanner(null);
    setUploadProgress(0);
    setReceipt(null);
    if (resumeInputRef.current) resumeInputRef.current.value = "";
    if (coverLetterInputRef.current) coverLetterInputRef.current.value = "";
  };

  const handleRetryWebhook = async () => {
    if (!receipt || isRetryingWebhook) return;
    setIsRetryingWebhook(true);
    try {
      const targetId = receipt.localApplicationId ?? receipt.applicationId;
      const res = await fetch("/api/recruitment/webhooks/retry", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ applicationId: targetId }),
      });
      const data = await res.json();
      setReceipt((prev) =>
        prev
          ? {
              ...prev,
              processingStatus: data.processingStatus ?? prev.processingStatus,
              webhookDelivered: Boolean(data.webhookDelivered),
              webhookError: data.webhookDelivered ? undefined : data.error ?? prev.webhookError,
              webhookResponse: data.webhookResponse ?? prev.webhookResponse,
              message: data.webhookDelivered
                ? "Your application has been submitted successfully! Our recruitment team will review your application. You will receive further communication through your registered email address."
                : prev.message,
            }
          : prev
      );
    } catch {
      setReceipt((prev) =>
        prev
          ? {
              ...prev,
              webhookError: "Network error while retrying webhook delivery.",
            }
          : prev
      );
    } finally {
      setIsRetryingWebhook(false);
    }
  };

  const resumeExtension = resume?.name.split(".").pop()?.toUpperCase() || "FILE";

  if (receipt) {
    const isDelivered =
      receipt.webhookDelivered ??
      (receipt.processingStatus === "received" ||
        receipt.processingStatus === "webhook_delivered");
    return (
      <div className="rounded-2xl border border-slate-200/90 bg-white p-8 shadow-xl shadow-slate-200/60">
        <div className="mb-6 flex flex-col items-center text-center">
          <div
            className={`mb-4 flex h-16 w-16 items-center justify-center rounded-full ring-8 ${
              isDelivered
                ? "bg-emerald-50 text-emerald-600 ring-emerald-50/70"
                : "bg-amber-50 text-amber-600 ring-amber-50/70"
            }`}
          >
            <svg
              className="h-8 w-8"
              fill="none"
              viewBox="0 0 24 24"
              strokeWidth={2}
              stroke="currentColor"
              aria-hidden="true"
            >
              {isDelivered ? (
                <path strokeLinecap="round" strokeLinejoin="round" d="M4.5 12.75l6 6 9-13.5" />
              ) : (
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M12 9v3.75m9-.75a9 9 0 11-18 0 9 9 0 0118 0zm-9 3.75h.008v.008H12v-.008z"
                />
              )}
            </svg>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">
            {isDelivered ? "Application Received" : "Application Saved (Webhook Pending)"}
          </h2>
          <p className="mt-2 max-w-md text-sm leading-relaxed text-slate-600">
            {receipt.message}
          </p>
        </div>

        {!isDelivered && receipt.webhookError && (
          <div
            role="alert"
            className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-xs text-amber-900"
          >
            <span>
              <strong>Webhook Error:</strong> {receipt.webhookError}
            </span>
            <button
              type="button"
              disabled={isRetryingWebhook}
              onClick={handleRetryWebhook}
              className="cursor-pointer rounded-lg bg-amber-600 px-3 py-1.5 font-semibold text-white transition hover:bg-amber-700 disabled:opacity-60"
            >
              {isRetryingWebhook ? "Retrying..." : "Retry Webhook"}
            </button>
          </div>
        )}

        <div className="space-y-3 rounded-xl border border-slate-100 bg-slate-50/90 p-5 text-sm">
          <div className="flex items-center justify-between border-b border-slate-200/70 pb-3">
            <span className="text-slate-500">Application ID</span>
            <span className="rounded-md bg-indigo-50 px-2.5 py-1 font-mono text-xs font-semibold text-indigo-700">
              {receipt.applicationId}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Status</span>
            <span
              className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                isDelivered
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : "bg-amber-50 text-amber-700 ring-1 ring-amber-200"
              }`}
            >
              {isDelivered ? "Received · Screening in Background" : receipt.processingStatus}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Candidate</span>
            <span className="text-right font-medium text-slate-900">
              {receipt.summary.fullName}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Email</span>
            <span className="text-right font-medium text-slate-900">{receipt.summary.email}</span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Mobile</span>
            <span className="text-right font-medium text-slate-900">
              {receipt.summary.mobileNumber}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Department</span>
            <span className="text-right font-medium text-slate-900">
              {receipt.summary.department}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Applied Role</span>
            <span className="text-right font-medium text-slate-900">
              {receipt.summary.jobTitle}
            </span>
          </div>
          <div className="flex items-center justify-between gap-4">
            <span className="text-slate-500">Source</span>
            <span className="text-right font-medium text-slate-900">{receipt.source}</span>
          </div>
          <div className="flex items-center justify-between gap-4 border-t border-slate-200/70 pt-3">
            <span className="text-slate-500">Resume</span>
            <span className="max-w-[260px] truncate text-right font-medium text-slate-900">
              {receipt.summary.resumeName} ({formatFileSize(receipt.summary.resumeSize)})
            </span>
          </div>
        </div>

        <button
          type="button"
          onClick={handleReset}
          className="mt-6 w-full cursor-pointer rounded-xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white transition hover:bg-slate-800 focus:outline-none focus:ring-2 focus:ring-slate-900 focus:ring-offset-2"
        >
          Submit Another Application
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={handleFormSubmit} noValidate className="space-y-6">
      {/* Tracking, Webhook Validation & Mandatory Legend Bar */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-slate-200/80 bg-white/85 px-4 py-3 text-xs text-slate-600 shadow-xs backdrop-blur-xs">
          <span>
            Fields marked with <span className="font-semibold text-rose-500">*</span> are mandatory.
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <span
              title={webhookHealth.message}
              className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 font-medium ${
                webhookHealth.status === "valid"
                  ? "bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200"
                  : webhookHealth.status === "invalid"
                    ? "bg-rose-50 text-rose-700 ring-1 ring-rose-200"
                    : "bg-slate-100 text-slate-600"
              }`}
            >
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  webhookHealth.status === "valid"
                    ? "bg-emerald-500"
                    : webhookHealth.status === "invalid"
                      ? "bg-rose-500"
                      : "animate-pulse bg-slate-400"
                }`}
              />
              {webhookHealth.status === "valid"
                ? "Webhook: Verified"
                : webhookHealth.status === "invalid"
                  ? "Webhook: Attention Needed"
                  : "Webhook: Checking..."}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-2.5 py-1 font-medium text-slate-700">
              Source: <strong className="text-indigo-700">{source}</strong>
            </span>
          </div>
        </div>

        {webhookHealth.status === "invalid" && (
          <div
            role="status"
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-200 bg-amber-50 px-4 py-2.5 text-xs text-amber-900"
          >
            <span>{webhookHealth.message}</span>
            <button
              type="button"
              onClick={fetchWebhookValidation}
              className="cursor-pointer rounded-lg bg-amber-600 px-2.5 py-1 font-semibold text-white transition hover:bg-amber-700"
            >
              Re-check Webhook
            </button>
          </div>
        )}
      </div>

      {/* Section A – Personal Information */}
      <SectionCard
        letter="A"
        title="Personal Information"
        subtitle="Provide your primary contact details and location."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FieldWrapper
            id="fullName"
            label="Full Name"
            required
            error={errors.fullName}
            className="sm:col-span-2"
          >
            <input
              id="fullName"
              name="fullName"
              type="text"
              autoComplete="name"
              placeholder="Aarav Sharma"
              value={form.fullName}
              onChange={(e) => updateField("fullName", e.target.value)}
              aria-invalid={Boolean(errors.fullName)}
              className={inputClassName(Boolean(errors.fullName))}
            />
          </FieldWrapper>

          <FieldWrapper id="email" label="Email Address" required error={errors.email}>
            <input
              id="email"
              name="email"
              type="email"
              autoComplete="email"
              placeholder="aarav.sharma@example.com"
              value={form.email}
              onChange={(e) => updateField("email", e.target.value)}
              aria-invalid={Boolean(errors.email)}
              className={inputClassName(Boolean(errors.email))}
            />
          </FieldWrapper>

          <FieldWrapper
            id="mobileNumber"
            label="Mobile Number"
            required
            error={errors.mobileNumber}
          >
            <input
              id="mobileNumber"
              name="mobileNumber"
              type="tel"
              autoComplete="tel"
              placeholder="+91 98765 43210"
              value={form.mobileNumber}
              onChange={(e) => updateField("mobileNumber", e.target.value)}
              aria-invalid={Boolean(errors.mobileNumber)}
              className={inputClassName(Boolean(errors.mobileNumber))}
            />
          </FieldWrapper>

          <FieldWrapper
            id="alternateNumber"
            label="Alternate Contact Number"
            error={errors.alternateNumber}
          >
            <input
              id="alternateNumber"
              name="alternateNumber"
              type="tel"
              placeholder="Optional secondary number"
              value={form.alternateNumber}
              onChange={(e) => updateField("alternateNumber", e.target.value)}
              aria-invalid={Boolean(errors.alternateNumber)}
              className={inputClassName(Boolean(errors.alternateNumber))}
            />
          </FieldWrapper>

          <FieldWrapper
            id="currentLocation"
            label="Current Location (City)"
            required
            error={errors.currentLocation}
          >
            <input
              id="currentLocation"
              name="currentLocation"
              type="text"
              placeholder="Pune"
              value={form.currentLocation}
              onChange={(e) => updateField("currentLocation", e.target.value)}
              aria-invalid={Boolean(errors.currentLocation)}
              className={inputClassName(Boolean(errors.currentLocation))}
            />
          </FieldWrapper>

          <FieldWrapper id="country" label="Country" required error={errors.country}>
            <select
              id="country"
              name="country"
              value={form.country}
              onChange={(e) => updateField("country", e.target.value)}
              aria-invalid={Boolean(errors.country)}
              className={inputClassName(Boolean(errors.country))}
            >
              <option value="">Select country</option>
              {COUNTRIES.map((country) => (
                <option key={country} value={country}>
                  {country}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper id="state" label="State" required error={errors.state}>
            <select
              id="state"
              name="state"
              value={form.state}
              onChange={(e) => updateField("state", e.target.value)}
              aria-invalid={Boolean(errors.state)}
              className={inputClassName(Boolean(errors.state))}
            >
              <option value="">Select state</option>
              {stateOptions.map((st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper id="linkedinUrl" label="LinkedIn Profile URL" error={errors.linkedinUrl}>
            <input
              id="linkedinUrl"
              name="linkedinUrl"
              type="url"
              placeholder="https://linkedin.com/in/username"
              value={form.linkedinUrl}
              onChange={(e) => updateField("linkedinUrl", e.target.value)}
              aria-invalid={Boolean(errors.linkedinUrl)}
              className={inputClassName(Boolean(errors.linkedinUrl))}
            />
          </FieldWrapper>

          <FieldWrapper
            id="portfolioUrl"
            label="Portfolio / GitHub URL"
            error={errors.portfolioUrl}
          >
            <input
              id="portfolioUrl"
              name="portfolioUrl"
              type="url"
              placeholder="https://github.com/username"
              value={form.portfolioUrl}
              onChange={(e) => updateField("portfolioUrl", e.target.value)}
              aria-invalid={Boolean(errors.portfolioUrl)}
              className={inputClassName(Boolean(errors.portfolioUrl))}
            />
          </FieldWrapper>
        </div>
      </SectionCard>

      {/* Section B – Application Information */}
      <SectionCard
        letter="B"
        title="Application Information"
        subtitle="Select the role, department, and work preferences you are applying for."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FieldWrapper
            id="applicationType"
            label="Job Application Type"
            required
            error={errors.applicationType}
          >
            <select
              id="applicationType"
              name="applicationType"
              value={form.applicationType}
              onChange={(e) => updateField("applicationType", e.target.value)}
              aria-invalid={Boolean(errors.applicationType)}
              className={inputClassName(Boolean(errors.applicationType))}
            >
              <option value="">Select application type</option>
              {JOB_APPLICATION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="department"
            label="Preferred Department"
            required
            error={errors.department}
          >
            <select
              id="department"
              name="department"
              value={form.department}
              onChange={(e) => updateField("department", e.target.value)}
              aria-invalid={Boolean(errors.department)}
              className={inputClassName(Boolean(errors.department))}
            >
              <option value="">Select department</option>
              {DEPARTMENTS.map((dept) => (
                <option key={dept} value={dept}>
                  {dept}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="jobTitle"
            label="Applying For"
            required
            error={errors.jobTitle}
            hint="Select an active opening or choose General Application / Other."
            className="sm:col-span-2"
          >
            <select
              id="jobTitle"
              name="jobTitle"
              value={form.jobTitle}
              onChange={(e) => updateField("jobTitle", e.target.value)}
              aria-invalid={Boolean(errors.jobTitle)}
              className={inputClassName(Boolean(errors.jobTitle))}
            >
              <option value="">Select job title</option>
              {availableJobTitles.map((title) => (
                <option key={title} value={title}>
                  {title}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="employmentType"
            label="Employment Type"
            required
            error={errors.employmentType}
          >
            <select
              id="employmentType"
              name="employmentType"
              value={form.employmentType}
              onChange={(e) => updateField("employmentType", e.target.value)}
              aria-invalid={Boolean(errors.employmentType)}
              className={inputClassName(Boolean(errors.employmentType))}
            >
              <option value="">Select employment type</option>
              {EMPLOYMENT_TYPES.map((item) => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="experienceLevel"
            label="Experience Level"
            required
            error={errors.experienceLevel}
          >
            <select
              id="experienceLevel"
              name="experienceLevel"
              value={form.experienceLevel}
              onChange={(e) => updateField("experienceLevel", e.target.value)}
              aria-invalid={Boolean(errors.experienceLevel)}
              className={inputClassName(Boolean(errors.experienceLevel))}
            >
              <option value="">Select experience level</option>
              {EXPERIENCE_LEVELS.map((lvl) => (
                <option key={lvl} value={lvl}>
                  {lvl}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="employmentStatus"
            label="Current Employment Status"
            required
            error={errors.employmentStatus}
          >
            <select
              id="employmentStatus"
              name="employmentStatus"
              value={form.employmentStatus}
              onChange={(e) => updateField("employmentStatus", e.target.value)}
              aria-invalid={Boolean(errors.employmentStatus)}
              className={inputClassName(Boolean(errors.employmentStatus))}
            >
              <option value="">Select current status</option>
              {EMPLOYMENT_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {status}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="expectedJoiningDate"
            label="Expected Joining Date"
            error={errors.expectedJoiningDate}
          >
            <input
              id="expectedJoiningDate"
              name="expectedJoiningDate"
              type="date"
              value={form.expectedJoiningDate}
              onChange={(e) => updateField("expectedJoiningDate", e.target.value)}
              className={inputClassName(Boolean(errors.expectedJoiningDate))}
            />
          </FieldWrapper>
        </div>
      </SectionCard>

      {/* Section C – Educational Information */}
      <SectionCard
        letter="C"
        title="Educational Information"
        subtitle="Share your highest academic qualification and institution details."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FieldWrapper
            id="highestQualification"
            label="Highest Qualification"
            required
            error={errors.highestQualification}
          >
            <select
              id="highestQualification"
              name="highestQualification"
              value={form.highestQualification}
              onChange={(e) => updateField("highestQualification", e.target.value)}
              aria-invalid={Boolean(errors.highestQualification)}
              className={inputClassName(Boolean(errors.highestQualification))}
            >
              <option value="">Select qualification</option>
              {HIGHEST_QUALIFICATIONS.map((qual) => (
                <option key={qual} value={qual}>
                  {qual}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper id="degree" label="Degree / Course Name" required error={errors.degree}>
            <input
              id="degree"
              name="degree"
              type="text"
              placeholder="B.Tech / B.E. / MCA"
              value={form.degree}
              onChange={(e) => updateField("degree", e.target.value)}
              aria-invalid={Boolean(errors.degree)}
              className={inputClassName(Boolean(errors.degree))}
            />
          </FieldWrapper>

          <FieldWrapper
            id="specialization"
            label="Specialization"
            error={errors.specialization}
          >
            <input
              id="specialization"
              name="specialization"
              type="text"
              placeholder="Computer Science & Engineering"
              value={form.specialization}
              onChange={(e) => updateField("specialization", e.target.value)}
              className={inputClassName(Boolean(errors.specialization))}
            />
          </FieldWrapper>

          <FieldWrapper id="college" label="College / University" required error={errors.college}>
            <input
              id="college"
              name="college"
              type="text"
              placeholder="Pune Institute of Computer Technology"
              value={form.college}
              onChange={(e) => updateField("college", e.target.value)}
              aria-invalid={Boolean(errors.college)}
              className={inputClassName(Boolean(errors.college))}
            />
          </FieldWrapper>

          <FieldWrapper id="passingYear" label="Passing Year" required error={errors.passingYear}>
            <select
              id="passingYear"
              name="passingYear"
              value={form.passingYear}
              onChange={(e) => updateField("passingYear", e.target.value)}
              aria-invalid={Boolean(errors.passingYear)}
              className={inputClassName(Boolean(errors.passingYear))}
            >
              <option value="">Select passing year</option>
              {passingYears.map((yr) => (
                <option key={yr} value={String(yr)}>
                  {yr}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="percentageOrCgpa"
            label="Percentage / CGPA"
            error={errors.percentageOrCgpa}
            hint="Optional (0–100 scale, e.g. 8.6 or 84.5)"
          >
            <input
              id="percentageOrCgpa"
              name="percentageOrCgpa"
              type="number"
              step="0.01"
              min="0"
              max="100"
              placeholder="8.60"
              value={form.percentageOrCgpa}
              onChange={(e) => updateField("percentageOrCgpa", e.target.value)}
              aria-invalid={Boolean(errors.percentageOrCgpa)}
              className={inputClassName(Boolean(errors.percentageOrCgpa))}
            />
          </FieldWrapper>
        </div>
      </SectionCard>

      {/* Section D – Professional Information */}
      <SectionCard
        letter="D"
        title="Professional Information"
        subtitle="Freshers can select 'Fresher (0 years)' and leave company fields blank."
      >
        <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
          <FieldWrapper
            id="totalExperience"
            label="Total Work Experience"
            required
            error={errors.totalExperience}
          >
            <select
              id="totalExperience"
              name="totalExperience"
              value={form.totalExperience}
              onChange={(e) => updateField("totalExperience", e.target.value)}
              aria-invalid={Boolean(errors.totalExperience)}
              className={inputClassName(Boolean(errors.totalExperience))}
            >
              <option value="">Select total experience</option>
              {TOTAL_WORK_EXPERIENCES.map((exp) => (
                <option key={exp} value={exp}>
                  {exp}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper id="noticePeriod" label="Notice Period" error={errors.noticePeriod}>
            <select
              id="noticePeriod"
              name="noticePeriod"
              value={form.noticePeriod}
              onChange={(e) => updateField("noticePeriod", e.target.value)}
              className={inputClassName(Boolean(errors.noticePeriod))}
            >
              <option value="">Select notice period (optional)</option>
              {NOTICE_PERIODS.map((np) => (
                <option key={np} value={np}>
                  {np}
                </option>
              ))}
            </select>
          </FieldWrapper>

          <FieldWrapper
            id="previousCompany"
            label="Current / Previous Company"
            error={errors.previousCompany}
          >
            <input
              id="previousCompany"
              name="previousCompany"
              type="text"
              placeholder="Optional for freshers"
              value={form.previousCompany}
              onChange={(e) => updateField("previousCompany", e.target.value)}
              className={inputClassName(Boolean(errors.previousCompany))}
            />
          </FieldWrapper>

          <FieldWrapper
            id="currentJobTitle"
            label="Current Job Title"
            error={errors.currentJobTitle}
          >
            <input
              id="currentJobTitle"
              name="currentJobTitle"
              type="text"
              placeholder="Optional for freshers"
              value={form.currentJobTitle}
              onChange={(e) => updateField("currentJobTitle", e.target.value)}
              className={inputClassName(Boolean(errors.currentJobTitle))}
            />
          </FieldWrapper>

          {/* Key Technical Skills Multi-select / Tag Input */}
          <FieldWrapper
            id="skills"
            label="Key Technical Skills"
            required
            error={errors.skills}
            hint="Type a skill and press Enter, or click suggestions below."
            className="sm:col-span-2"
          >
            <div
              className={`rounded-xl border p-2.5 transition focus-within:ring-2 ${
                errors.skills
                  ? "border-rose-400 bg-rose-50/40 focus-within:border-rose-500 focus-within:ring-rose-200"
                  : "border-slate-200 bg-white focus-within:border-indigo-500 focus-within:ring-indigo-100"
              }`}
            >
              {skills.length > 0 && (
                <div className="mb-2 flex flex-wrap gap-1.5">
                  {skills.map((skill) => (
                    <span
                      key={skill}
                      className="inline-flex items-center gap-1 rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700 ring-1 ring-indigo-200/80"
                    >
                      {skill}
                      <button
                        type="button"
                        onClick={() => removeSkill(skill)}
                        aria-label={`Remove ${skill}`}
                        className="cursor-pointer rounded text-indigo-500 hover:text-indigo-900"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              <div className="flex gap-2">
                <input
                  id="skills"
                  type="text"
                  placeholder="Add a technical skill (e.g., React, Docker, Python)"
                  value={skillInput}
                  onChange={(e) => setSkillInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === ",") {
                      e.preventDefault();
                      addSkill(skillInput);
                    }
                  }}
                  className="w-full bg-transparent px-1 py-1 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
                />
                <button
                  type="button"
                  onClick={() => addSkill(skillInput)}
                  className="shrink-0 cursor-pointer rounded-lg bg-slate-100 px-3 py-1 text-xs font-semibold text-slate-700 transition hover:bg-slate-200"
                >
                  Add
                </button>
              </div>
            </div>

            <div className="mt-2.5 flex flex-wrap gap-1.5">
              {SUGGESTED_SKILLS.filter(
                (s) => !skills.some((selected) => selected.toLowerCase() === s.toLowerCase())
              ).map((suggestion) => (
                <button
                  key={suggestion}
                  type="button"
                  onClick={() => addSkill(suggestion)}
                  className="cursor-pointer rounded-full border border-slate-200 bg-slate-50 px-2.5 py-1 text-xs text-slate-600 transition hover:border-indigo-300 hover:bg-indigo-50 hover:text-indigo-700"
                >
                  + {suggestion}
                </button>
              ))}
            </div>
          </FieldWrapper>

          <FieldWrapper
            id="projectExperience"
            label="Relevant Project Experience"
            error={errors.projectExperience}
            className="sm:col-span-2"
          >
            <textarea
              id="projectExperience"
              name="projectExperience"
              rows={3}
              placeholder="Briefly describe key projects, internships, or production systems you have worked on..."
              value={form.projectExperience}
              onChange={(e) => updateField("projectExperience", e.target.value)}
              className={inputClassName(Boolean(errors.projectExperience))}
            />
          </FieldWrapper>
        </div>
      </SectionCard>

      {/* Section E – Resume Upload */}
      <SectionCard
        letter="E"
        title="Resume Upload"
        subtitle="Attach your primary resume in PDF format (max 5 MB) for automated screening, plus optional cover letter."
      >
        <div className="space-y-6">
          {/* Drag and Drop Resume */}
          <FieldWrapper id="resume" label="Upload Resume" required error={errors.resume}>
            <div
              role="button"
              tabIndex={0}
              aria-label="Upload resume via drag and drop or file picker"
              onClick={() => resumeInputRef.current?.click()}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  resumeInputRef.current?.click();
                }
              }}
              onDragEnter={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepthRef.current += 1;
                setIsDragging(true);
              }}
              onDragOver={(e) => {
                e.preventDefault();
                e.stopPropagation();
                if (!isDragging) setIsDragging(true);
              }}
              onDragLeave={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
                if (dragDepthRef.current === 0) setIsDragging(false);
              }}
              onDrop={(e) => {
                e.preventDefault();
                e.stopPropagation();
                dragDepthRef.current = 0;
                setIsDragging(false);
                handleResumeSelection(e.dataTransfer.files?.[0] ?? null);
              }}
              className={`group relative flex cursor-pointer flex-col items-center justify-center rounded-xl border-2 border-dashed px-4 py-8 text-center transition ${
                isDragging
                  ? "border-indigo-500 bg-indigo-50/80 ring-4 ring-indigo-100"
                  : errors.resume
                    ? "border-rose-300 bg-rose-50/40 hover:border-rose-400"
                    : resume
                      ? "border-emerald-300 bg-emerald-50/40 hover:border-emerald-400"
                      : "border-slate-300 bg-slate-50/60 hover:border-indigo-400 hover:bg-indigo-50/30"
              }`}
            >
              <input
                ref={resumeInputRef}
                id="resume"
                name="resume"
                type="file"
                accept={RESUME_ACCEPT_ATTR}
                onChange={(e) => {
                  handleResumeSelection(e.target.files?.[0] ?? null);
                  e.target.value = "";
                }}
                className="sr-only"
              />

              {resume ? (
                <div className="flex w-full items-center justify-between gap-3 rounded-lg bg-white p-3.5 text-left shadow-sm ring-1 ring-slate-200">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-indigo-50 text-xs font-bold text-indigo-600">
                      {resumeExtension}
                    </div>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-900">{resume.name}</p>
                      <p className="text-xs text-slate-500">
                        {formatFileSize(resume.size)} · Drop a new file or click to replace
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setResume(null);
                      clearError("resume");
                      if (resumeInputRef.current) resumeInputRef.current.value = "";
                    }}
                    className="shrink-0 cursor-pointer rounded-lg px-2.5 py-1.5 text-xs font-medium text-rose-600 transition hover:bg-rose-50"
                  >
                    Remove
                  </button>
                </div>
              ) : (
                <>
                  <div
                    className={`mb-3 flex h-12 w-12 items-center justify-center rounded-full transition ${
                      isDragging
                        ? "scale-110 bg-indigo-600 text-white"
                        : "bg-white text-indigo-600 shadow-sm ring-1 ring-slate-200 group-hover:ring-indigo-200"
                    }`}
                  >
                    <svg
                      className="h-6 w-6"
                      fill="none"
                      viewBox="0 0 24 24"
                      strokeWidth={1.8}
                      stroke="currentColor"
                      aria-hidden="true"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M12 16.5V9.75m0 0l3 3m-3-3l-3 3M6.75 19.5a4.5 4.5 0 01-1.41-8.775 5.25 5.25 0 0110.233-2.33 3 3 0 013.758 3.848A3.752 3.752 0 0118 19.5H6.75z"
                      />
                    </svg>
                  </div>
                  <p className="text-sm font-medium text-slate-700">
                    {isDragging ? (
                      <span className="text-indigo-600">Drop your resume here</span>
                    ) : (
                      <>
                        <span className="text-indigo-600 underline decoration-indigo-300 underline-offset-2">
                          Click to upload
                        </span>{" "}
                        or drag and drop your resume
                      </>
                    )}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    PDF only · Maximum 5 MB · Required for automated resume screening
                  </p>
                </>
              )}
            </div>
          </FieldWrapper>

          {/* Optional Cover Letter (Textarea or File) */}
          <FieldWrapper
            id="coverLetter"
            label="Cover Letter (Optional)"
            error={errors.coverLetter}
          >
            <div className="mb-2.5 flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setCoverLetterMode("text");
                  clearError("coverLetter");
                }}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  coverLetterMode === "text"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Write Text
              </button>
              <button
                type="button"
                onClick={() => {
                  setCoverLetterMode("file");
                  clearError("coverLetter");
                }}
                className={`cursor-pointer rounded-lg px-3 py-1.5 text-xs font-medium transition ${
                  coverLetterMode === "file"
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                Upload File
              </button>
            </div>

            {coverLetterMode === "text" ? (
              <textarea
                id="coverLetter"
                name="coverLetter"
                rows={3}
                placeholder="Write a brief cover note explaining why you are a great fit for NexaPrime Pvt. Ltd..."
                value={coverLetterText}
                onChange={(e) => setCoverLetterText(e.target.value)}
                className={inputClassName(Boolean(errors.coverLetter))}
              />
            ) : (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-slate-50/60 px-4 py-3">
                <input
                  ref={coverLetterInputRef}
                  id="coverLetter"
                  type="file"
                  accept={COVER_LETTER_ACCEPT_ATTR}
                  onChange={(e) => {
                    handleCoverLetterSelection(e.target.files?.[0] ?? null);
                    e.target.value = "";
                  }}
                  className="sr-only"
                />
                <span className="truncate text-sm text-slate-600">
                  {coverLetterFile
                    ? `${coverLetterFile.name} (${formatFileSize(coverLetterFile.size)})`
                    : "PDF, DOC, DOCX, or TXT (max 5 MB)"}
                </span>
                <div className="flex items-center gap-2">
                  {coverLetterFile && (
                    <button
                      type="button"
                      onClick={() => {
                        setCoverLetterFile(null);
                        clearError("coverLetter");
                      }}
                      className="cursor-pointer rounded-lg px-2.5 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50"
                    >
                      Remove
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => coverLetterInputRef.current?.click()}
                    className="cursor-pointer rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-xs ring-1 ring-slate-200 hover:bg-slate-50"
                  >
                    {coverLetterFile ? "Change File" : "Choose File"}
                  </button>
                </div>
              </div>
            )}
          </FieldWrapper>
        </div>
      </SectionCard>

      {/* Section F – Declaration and Consent */}
      <SectionCard
        letter="F"
        title="Declaration and Consent"
        subtitle="Review and accept the declarations required to process your application."
      >
        <div className="mb-5 rounded-xl border border-indigo-100 bg-indigo-50/60 p-4 text-xs leading-relaxed text-slate-700">
          “{DECLARATION_TEXT}”
        </div>

        <div className="space-y-4">
          <div>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                id="accuracyDeclaration"
                type="checkbox"
                checked={form.accuracyDeclaration}
                onChange={(e) => updateField("accuracyDeclaration", e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-sm text-slate-700">
                <strong>Information Accuracy Declaration</strong>{" "}
                <span className="text-rose-500">*</span> — I confirm that all information and
                documents submitted in this application are accurate and complete.
              </span>
            </label>
            {errors.accuracyDeclaration && (
              <p className="mt-1 pl-7 text-xs font-medium text-rose-600">
                {errors.accuracyDeclaration}
              </p>
            )}
          </div>

          <div>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                id="privacyConsent"
                type="checkbox"
                checked={form.privacyConsent}
                onChange={(e) => updateField("privacyConsent", e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-sm text-slate-700">
                <strong>Privacy Policy Consent</strong> <span className="text-rose-500">*</span> —
                I authorize NexaPrime Pvt. Ltd. to store and process my application and resume for
                recruitment evaluation in accordance with the Privacy Policy.
              </span>
            </label>
            {errors.privacyConsent && (
              <p className="mt-1 pl-7 text-xs font-medium text-rose-600">
                {errors.privacyConsent}
              </p>
            )}
          </div>

          <div>
            <label className="flex cursor-pointer items-start gap-3">
              <input
                id="communicationConsent"
                type="checkbox"
                checked={form.communicationConsent}
                onChange={(e) => updateField("communicationConsent", e.target.checked)}
                className="mt-0.5 h-4 w-4 rounded border-slate-300 text-indigo-600 focus:ring-indigo-500"
              />
              <span className="text-sm text-slate-700">
                <strong>Recruitment Communication Consent</strong>{" "}
                <span className="text-rose-500">*</span> — I agree to receive recruitment updates
                and interview notifications via my registered email and phone number.
              </span>
            </label>
            {errors.communicationConsent && (
              <p className="mt-1 pl-7 text-xs font-medium text-rose-600">
                {errors.communicationConsent}
              </p>
            )}
          </div>
        </div>
      </SectionCard>

      {/* Error Banner with Retry Option */}
      {submitBanner && (
        <div
          role="alert"
          className={`flex flex-wrap items-start justify-between gap-3 rounded-xl border px-4 py-3.5 text-sm ${
            submitBanner.type === "duplicate"
              ? "border-amber-200 bg-amber-50 text-amber-900"
              : "border-rose-200 bg-rose-50 text-rose-800"
          }`}
        >
          <div className="space-y-1">
            <p className="font-medium">{submitBanner.message}</p>
            {submitBanner.details && submitBanner.details.length > 0 && (
              <ul className="list-disc pl-5 text-xs">
                {submitBanner.details.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            )}
          </div>
          {submitBanner.type === "error" && (
            <button
              type="button"
              onClick={submitForm}
              className="cursor-pointer rounded-lg bg-rose-600 px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-rose-700"
            >
              Retry Submission
            </button>
          )}
        </div>
      )}

      {/* Upload Progress Indicator */}
      {isSubmitting && (
        <div className="rounded-xl border border-indigo-100 bg-white p-4 shadow-xs">
          <div className="mb-2 flex items-center justify-between text-xs font-medium text-slate-700">
            <span>Uploading resume & submitting application...</span>
            <span>{uploadProgress}%</span>
          </div>
          <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all duration-200"
              style={{ width: `${uploadProgress}%` }}
            />
          </div>
        </div>
      )}

      {/* Submit Button */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p className="text-xs text-slate-500">
          By submitting, your application is securely logged for NexaPrime recruitment review.
        </p>
        <button
          type="submit"
          disabled={isSubmitting}
          className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-indigo-600 px-7 py-3.5 text-sm font-semibold text-white shadow-md shadow-indigo-600/20 transition hover:bg-indigo-700 focus:outline-none focus:ring-2 focus:ring-indigo-600 focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
        >
          {isSubmitting ? (
            <>
              <svg
                className="h-4 w-4 animate-spin"
                viewBox="0 0 24 24"
                fill="none"
                aria-hidden="true"
              >
                <circle
                  className="opacity-25"
                  cx="12"
                  cy="12"
                  r="10"
                  stroke="currentColor"
                  strokeWidth="4"
                />
                <path
                  className="opacity-75"
                  fill="currentColor"
                  d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4z"
                />
              </svg>
              Submitting Application...
            </>
          ) : (
            "Submit Application"
          )}
        </button>
      </div>
    </form>
  );
}
