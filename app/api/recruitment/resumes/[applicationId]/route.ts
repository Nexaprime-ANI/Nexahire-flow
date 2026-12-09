import { NextResponse } from "next/server";
import {
  getApplicationById,
  isValidDownloadToken,
  readPrivateDocument,
} from "@/lib/storage";

export async function GET(
  request: Request,
  context: { params: Promise<{ applicationId: string }> }
) {
  const { applicationId } = await context.params;
  const record = await getApplicationById(applicationId);

  if (!record) {
    return NextResponse.json(
      { success: false, message: "Application not found." },
      { status: 404 }
    );
  }

  const url = new URL(request.url);
  const providedToken =
    url.searchParams.get("token")?.trim() ??
    request.headers.get("x-resume-token")?.trim() ??
    null;

  if (!isValidDownloadToken(record.resume.downloadToken, providedToken)) {
    return NextResponse.json(
      {
        success: false,
        message: "Unauthorized. Valid resume download token required.",
      },
      { status: 401 }
    );
  }

  try {
    const fileBuffer = await readPrivateDocument(record.resume.storageRef);
    return new NextResponse(new Uint8Array(fileBuffer), {
      status: 200,
      headers: {
        "Content-Type": record.resume.mimeType || "application/octet-stream",
        "Content-Disposition": `attachment; filename="${record.resume.originalName.replace(/"/g, "")}"`,
        "Cache-Control": "no-store",
      },
    });
  } catch {
    return NextResponse.json(
      { success: false, message: "Resume file not found in storage." },
      { status: 404 }
    );
  }
}
