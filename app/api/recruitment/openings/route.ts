import { NextResponse } from "next/server";
import { ACTIVE_JOB_OPENINGS, GENERAL_JOB_OPTIONS } from "@/lib/constants";

export async function GET() {
  return NextResponse.json(
    {
      openings: ACTIVE_JOB_OPENINGS,
      generalOptions: GENERAL_JOB_OPTIONS,
    },
    { status: 200 }
  );
}
