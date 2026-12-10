import { getTranslations } from "next-intl/server";
import { NextResponse } from "next/server";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { startLiveKitEgress, stopLiveKitEgress } from "@/infrastructure/adapters/livekit";
import { logger } from "@/lib/logger";

/** Translated message for a key; unknown keys (e.g. zod defaults) pass through. */
async function e(key: string, values?: Record<string, string | number>): Promise<string> {
  const t = await getTranslations("apiErrors");
  return t.has(key) ? t(key, values) : key;
}

export async function POST(request: Request) {
  const supabase = await getServerClientFromCookies();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) {
    return NextResponse.json({ error: await e("notSignedIn") }, { status: 401 });
  }

  let lessonId: string;
  let action: "start" | "stop";
  let egressId: string | undefined;
  try {
    const body = await request.json() as { lessonId?: string; action?: string; egressId?: string };
    lessonId = body.lessonId ?? "";
    action = body.action as "start" | "stop";
    egressId = body.egressId;
  } catch {
    return NextResponse.json({ error: await e("invalidJson") }, { status: 400 });
  }

  if (!lessonId || !["start", "stop"].includes(action)) {
    return NextResponse.json({ error: await e("lessonidAndActionStart") }, { status: 400 });
  }

  const db = getAdminClient();

  const { data: lesson } = await db
    .from("course_lessons")
    .select("id, lesson_type, mux_stream_key, module_id, course_modules!inner(course_id, courses!inner(organization_id, organizations!inner(owner_user_id)))")
    .eq("id", lessonId)
    .maybeSingle();

  if (!lesson) {
    return NextResponse.json({ error: await e("lessonNotFound") }, { status: 404 });
  }

  type ModuleShape = { courses: { organization_id: string; organizations: { owner_user_id: string } | null } | null };
  const module_ = (Array.isArray(lesson.course_modules) ? lesson.course_modules[0] : lesson.course_modules) as unknown as ModuleShape | null;
  const org = module_?.courses?.organizations;

  if (!org || org.owner_user_id !== user.id) {
    return NextResponse.json({ error: await e("noPermission") }, { status: 403 });
  }

  if (lesson.lesson_type !== "live") {
    return NextResponse.json({ error: await e("thisLessonIsnT") }, { status: 400 });
  }

  try {
    if (action === "start") {
      if (!lesson.mux_stream_key) {
        return NextResponse.json({ error: await e("streamKeyIsnT") }, { status: 400 });
      }

      const roomName = `live-lesson-${lessonId}`;
      const result = await startLiveKitEgress(roomName, lesson.mux_stream_key);
      logger.info("LiveKit egress started", { lessonId, egressId: result.egressId });
      return NextResponse.json({ egressId: result.egressId });
    }

    if (!egressId) {
      return NextResponse.json({ error: await e("egressidIsRequiredFor") }, { status: 400 });
    }

    await stopLiveKitEgress(egressId);
    logger.info("LiveKit egress stopped", { lessonId, egressId });
    return NextResponse.json({ status: "stopped" });
  } catch (error) {
    logger.error("LiveKit egress: failed", { lessonId, action, error: String(error) });
    return NextResponse.json({ error: await e("couldnTManageThe") }, { status: 500 });
  }
}
