export const JOB_APPLICATION_TYPES = [
  "Internship",
  "Full-Time",
  "Part-Time",
  "Apprenticeship",
] as const;

export const DEPARTMENTS = [
  "DevOps & Cloud Engineering",
  "Software Development",
  "Frontend Development",
  "Backend Development",
  "Full Stack Development",
  "UI/UX Design",
  "Quality Assurance & Testing",
  "Business Development",
  "Digital Marketing",
  "Human Resources",
  "Other",
] as const;

export const EMPLOYMENT_TYPES = ["Remote", "On-Site", "Hybrid"] as const;

export const EXPERIENCE_LEVELS = [
  "Fresher",
  "Less than 1 year",
  "1–2 years",
  "2–3 years",
  "3–5 years",
  "5+ years",
] as const;

export const EMPLOYMENT_STATUSES = [
  "Student / Fresher",
  "Employed",
  "Unemployed / Actively Looking",
  "Freelancer / Self-Employed",
  "Serving Notice Period",
] as const;

export const HIGHEST_QUALIFICATIONS = [
  "10th",
  "12th",
  "Diploma",
  "Bachelor's Degree",
  "Master's Degree",
  "PhD",
  "Other",
] as const;

export const TOTAL_WORK_EXPERIENCES = [
  "Fresher (0 years)",
  "Less than 1 year",
  "1–2 years",
  "2–3 years",
  "3–5 years",
  "5+ years",
] as const;

export const NOTICE_PERIODS = [
  "Immediate",
  "15 Days",
  "30 Days",
  "45 Days",
  "60 Days",
  "90 Days",
  "Not Applicable",
] as const;

export const APPLICATION_SOURCES = [
  "Website",
  "LinkedIn",
  "Google",
  "Internshala",
  "Employee Referral",
  "Other",
] as const;

export type ApplicationSource = (typeof APPLICATION_SOURCES)[number];

export function normalizeApplicationSource(raw?: string | null): ApplicationSource {
  if (!raw) return "Website";
  const cleaned = raw.trim().toLowerCase();
  if (cleaned === "linkedin") return "LinkedIn";
  if (cleaned === "google") return "Google";
  if (cleaned === "internshala") return "Internshala";
  if (cleaned === "referral" || cleaned === "employee referral" || cleaned === "employee_referral") {
    return "Employee Referral";
  }
  if (cleaned === "website") return "Website";
  if (cleaned === "other") return "Other";
  return "Website";
}

export const COUNTRIES = [
  "India",
  "United States",
  "United Kingdom",
  "Canada",
  "Australia",
  "Germany",
  "Singapore",
  "United Arab Emirates",
  "Other",
] as const;

export const INDIA_STATES = [
  "Andhra Pradesh",
  "Arunachal Pradesh",
  "Assam",
  "Bihar",
  "Chhattisgarh",
  "Delhi (NCT)",
  "Goa",
  "Gujarat",
  "Haryana",
  "Himachal Pradesh",
  "Jammu & Kashmir",
  "Jharkhand",
  "Karnataka",
  "Kerala",
  "Ladakh",
  "Madhya Pradesh",
  "Maharashtra",
  "Manipur",
  "Meghalaya",
  "Mizoram",
  "Nagaland",
  "Odisha",
  "Puducherry",
  "Punjab",
  "Rajasthan",
  "Sikkim",
  "Tamil Nadu",
  "Telangana",
  "Tripura",
  "Uttar Pradesh",
  "Uttarakhand",
  "West Bengal",
  "Other Union Territory",
] as const;

export const INTERNATIONAL_STATE_OPTIONS = [
  "California",
  "New York",
  "Texas",
  "Washington",
  "London / Greater London",
  "Ontario",
  "New South Wales",
  "Dubai",
  "Singapore",
  "Other / Not Applicable",
] as const;

export function getStatesForCountry(country: string): readonly string[] {
  return country === "India" ? INDIA_STATES : INTERNATIONAL_STATE_OPTIONS;
}

export interface JobOpening {
  id: string;
  title: string;
  department: (typeof DEPARTMENTS)[number];
}

export const ACTIVE_JOB_OPENINGS: JobOpening[] = [
  { id: "dev-01", title: "DevOps & Cloud Engineer", department: "DevOps & Cloud Engineering" },
  { id: "dev-02", title: "Cloud Infrastructure Intern", department: "DevOps & Cloud Engineering" },
  { id: "sde-01", title: "Software Development Engineer", department: "Software Development" },
  { id: "sde-02", title: "Junior Software Engineer", department: "Software Development" },
  { id: "fe-01", title: "Frontend Developer (React / Next.js)", department: "Frontend Development" },
  { id: "be-01", title: "Backend Developer (Node.js / Python)", department: "Backend Development" },
  { id: "fs-01", title: "Full Stack Developer", department: "Full Stack Development" },
  { id: "fs-02", title: "Full Stack Engineering Intern", department: "Full Stack Development" },
  { id: "ux-01", title: "UI/UX Designer", department: "UI/UX Design" },
  { id: "qa-01", title: "QA & Automation Engineer", department: "Quality Assurance & Testing" },
  { id: "bd-01", title: "Business Development Executive", department: "Business Development" },
  { id: "dm-01", title: "Digital Marketing Specialist", department: "Digital Marketing" },
  { id: "hr-01", title: "HR & Talent Acquisition Associate", department: "Human Resources" },
];

export const GENERAL_JOB_OPTIONS = [
  "General Application (AI Role Matching)",
  "Other",
] as const;

export function findJobOpeningId(jobTitle: string): string {
  const normalized = jobTitle.trim().toLowerCase();
  const match = ACTIVE_JOB_OPENINGS.find(
    (opening) => opening.title.toLowerCase() === normalized
  );
  if (match) return match.id;
  if (normalized.includes("general")) return "general";
  return "other";
}

export const SUGGESTED_SKILLS = [
  "JavaScript",
  "TypeScript",
  "React",
  "Next.js",
  "Node.js",
  "Python",
  "Java",
  "AWS",
  "Docker",
  "Kubernetes",
  "CI/CD",
  "SQL",
  "PostgreSQL",
  "MongoDB",
  "Git",
  "Figma",
  "Selenium / Playwright",
  "REST APIs",
] as const;

export function getPassingYearOptions(): number[] {
  const currentYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = currentYear + 4; y >= 1985; y -= 1) {
    years.push(y);
  }
  return years;
}

export const DECLARATION_TEXT =
  "I confirm that the information provided in this application is accurate and complete. I authorize NexaPrime Pvt. Ltd. to process my application information and resume for recruitment and candidate evaluation purposes in accordance with the Privacy Policy.";
