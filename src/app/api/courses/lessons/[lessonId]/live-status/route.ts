import { NextResponse } from "next/server";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { hasActiveEnrollment, lessonScope } from "@/application/services/course-access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
) {
  const { lessonId } = await params;

  const db = getAdminClient();
  const { data: lesson } = await db
    .from("course_lessons")
    .select("live_stream_status, mux_upload_status, is_preview")
    .eq("id", lessonId)
    .eq("lesson_type", "live")
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  // Only students of the course (or anyone, for a preview lesson) may poll the live status.
  if (!lesson.is_preview) {
    const supabase = await getServerClientFromCookies();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    const scope = user ? await lessonScope(db, lessonId) : null;
    const enrolled = user && scope ? await hasActiveEnrollment(db, user.id, scope.courseId) : null;
    if (!enrolled) return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  return NextResponse.json({
    liveStreamStatus: lesson.live_stream_status,
    muxUploadStatus: lesson.mux_upload_status,
  });
}
