import NexaHireForm from "@/components/NexaHireForm";

interface HomePageProps {
  searchParams: Promise<{ source?: string }>;
}

export default async function HomePage({ searchParams }: HomePageProps) {
  const resolvedParams = await searchParams;

  return (
    <main className="relative min-h-screen overflow-hidden px-4 py-10 sm:px-6 lg:py-14">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-100/70 via-slate-50 to-slate-100"
      />

      <div className="mx-auto w-full max-w-3xl">
        <header className="mb-8 text-center">
          <div className="mb-3 inline-flex items-center gap-2 rounded-full border border-indigo-200/80 bg-white/90 px-3.5 py-1 text-xs font-semibold tracking-wide text-indigo-700 shadow-xs">
            <span className="h-2 w-2 rounded-full bg-indigo-600" />
            NexaPrime Pvt. Ltd. · Careers
          </div>
          <h1 className="text-3xl font-extrabold tracking-tight text-slate-900 sm:text-4xl">
            NexaHire
          </h1>
          <p className="mx-auto mt-2 max-w-xl text-sm text-slate-600">
            Candidate Application Form — complete your profile and upload your resume to apply
            for openings at NexaPrime Pvt. Ltd.
          </p>
        </header>

        <NexaHireForm initialSource={resolvedParams.source} />
      </div>
    </main>
  );
}
