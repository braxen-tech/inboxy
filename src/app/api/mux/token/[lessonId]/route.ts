import { NextResponse } from "next/server";
import { getServerClientFromCookies, getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { createMuxSignedToken } from "@/infrastructure/adapters/mux";
import { logger } from "@/lib/logger";
import { hasActiveEnrollment, lessonScope } from "@/application/services/course-access";

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lessonId: string }> },
) {
  const { lessonId } = await params;

  const db = getAdminClient();

  const { data: lesson } = await db
    .from("course_lessons")
    .select("id, mux_playback_id, is_preview, published")
    .eq("id", lessonId)
    .maybeSingle();

  if (!lesson || !lesson.published || !lesson.mux_playback_id) {
    return NextResponse.json({ error: "Aula não encontrada." }, { status: 404 });
  }

  // Preview lessons are accessible without authentication
  if (!lesson.is_preview) {
    const supabase = await getServerClientFromCookies();
    const { data: { user } } = await supabase.auth.getUser();

    if (!user) {
      return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
    }

    const scope = await lessonScope(db, lessonId);
    const enrollment = scope ? await hasActiveEnrollment(db, user.id, scope.courseId) : null;

    if (!enrollment) {
      return NextResponse.json({ error: "Sem acesso a este curso." }, { status: 403 });
    }
  }

  try {
    const token = await createMuxSignedToken({ playbackId: lesson.mux_playback_id, expirationSeconds: 3600 });
    return NextResponse.json({ token });
  } catch (error) {
    logger.error("MUX token: failed to sign", { lessonId, error: String(error) });
    return NextResponse.json({ error: "Erro ao gerar token de vídeo." }, { status: 500 });
  }
}
