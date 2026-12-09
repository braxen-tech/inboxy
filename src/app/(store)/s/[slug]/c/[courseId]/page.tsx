import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStoreCourse, getStorefront } from "@/application/services/storefront";
import { SalesPage } from "@/components/store/site/sales-page";
import { SectionTitle } from "@/components/store/site/sections";
import { PreviewPlayer } from "@/components/store/site/preview-player";
import { createMuxSignedToken } from "@/infrastructure/adapters/mux";
import { formatDuration } from "@/lib/store-offers";

export const revalidate = 60;

interface Props {
  params: Promise<{ slug: string; courseId: string }>;
}

const UUID_RE = /^[0-9a-f-]{36}$/i;

async function load(slug: string, courseId: string) {
  if (!UUID_RE.test(courseId)) return null;
  const db = getAdminClient();
  const store = await getStorefront(db, slug);
  if (!store) return null;
  const course = await getStoreCourse(db, store.org.id, courseId);
  return course ? { store, course } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug, courseId } = await params;
  const data = await load(slug, courseId);
  if (!data) return { title: "Curso não encontrado" };
  const title = `${data.course.title} | ${data.store.displayName}`;
  const description = data.course.description?.slice(0, 160) ?? `Curso de ${data.store.displayName}.`;
  return {
    title,
    description,
    alternates: { canonical: `/s/${slug}/c/${courseId}` },
    openGraph: { title, description, type: "website", ...(data.course.imageUrl ? { images: [data.course.imageUrl] } : {}) },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function CourseSalesPage({ params }: Props) {
  const { slug, courseId } = await params;
  const data = await load(slug, courseId);
  if (!data) notFound();
  const { store, course } = data;

  const preview = course.modules.flatMap((m) => m.lessons).find((l) => l.previewPlaybackId);
  let previewToken: string | null = null;
  if (preview?.previewPlaybackId) {
    try {
      previewToken = await createMuxSignedToken({ playbackId: preview.previewPlaybackId, expirationSeconds: 3600 });
    } catch {
      previewToken = null;
    }
  }
  const duration = formatDuration(course.totalSeconds);

  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "Course",
    name: course.title,
    description: course.description ?? course.title,
    provider: { "@type": "Person", name: store.displayName },
    offers: { "@type": "Offer", price: course.priceBrl.toFixed(2), priceCurrency: "BRL", category: "Paid" },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd).replace(/</g, "\\u003c") }} />
      <SalesPage
        store={store}
        eyebrow="Curso online"
        title={course.title}
        description={course.description}
        imageUrl={preview ? null : course.imageUrl}
        priceBrl={course.priceBrl}
        priceSuffix=""
        target={{ kind: "course", id: course.id }}
        ctaLabel="Quero entrar no curso"
        stats={[
          { value: String(course.modules.length), label: course.modules.length === 1 ? "módulo" : "módulos" },
          { value: String(course.lessonCount), label: course.lessonCount === 1 ? "aula" : "aulas" },
          ...(duration ? [{ value: duration, label: "de conteúdo" }] : []),
        ]}
        includes={[
          `${course.lessonCount} ${course.lessonCount === 1 ? "aula" : "aulas"}${duration ? ` · ${duration}` : ""}`,
          "Vídeos protegidos na área do aluno",
          "Acompanhe o seu progresso",
          "Acesso imediato depois do pagamento",
        ]}
      >
        {preview?.previewPlaybackId && (
          <section className="cs-section" style={{ paddingTop: 0 }}>
            <SectionTitle eyebrow="Aula grátis" title={preview.title} />
            <PreviewPlayer playbackId={preview.previewPlaybackId} token={previewToken} title={preview.title} />
          </section>
        )}
        {course.modules.length > 0 && (
          <section className="cs-section">
            <SectionTitle eyebrow="Conteúdo do curso" title="O que você vai aprender." />
            <div className="cs-curriculum">
              {course.modules.map((m, i) => (
                <details key={m.id} className="cs-module cs-reveal" open={i === 0}>
                  <summary>
                    <span>
                      {String(i + 1).padStart(2, "0")} · {m.title}
                    </span>
                    <small>
                      {m.lessons.length} {m.lessons.length === 1 ? "aula" : "aulas"}
                    </small>
                  </summary>
                  <ol>
                    {m.lessons.map((l) => (
                      <li key={l.id}>
                        <span>
                          {l.title}
                          {l.isPreview && <span className="cs-tag">Grátis</span>}
                          {l.type === "live" && <span className="cs-tag">Ao vivo</span>}
                        </span>
                        <span>{l.durationSeconds ? formatDuration(l.durationSeconds) : ""}</span>
                      </li>
                    ))}
                  </ol>
                </details>
              ))}
            </div>
          </section>
        )}
      </SalesPage>
    </>
  );
}
