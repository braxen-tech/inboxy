import { getCachedStorefront } from "@/application/services/storefront-cache";
import { getTranslations } from "next-intl/server";
import { notFound } from "next/navigation";
import type { Metadata } from "next";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getStoreCourse } from "@/application/services/storefront";
import { SalesPage } from "@/components/store/site/sales-page";
import { getCheckoutExtras } from "@/application/services/checkout-extras";
import { billingInterval } from "@/lib/checkout-extras";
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
  const store = await getCachedStorefront(slug);
  if (!store) return null;
  const course = await getStoreCourse(db, store.org.id, courseId);
  return course ? { store, course } : null;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const t = await getTranslations("storeSite");
  const { slug, courseId } = await params;
  const data = await load(slug, courseId);
  if (!data) return { title: t("courseNotFound") };
  const title = `${data.course.title} | ${data.store.displayName}`;
  const description = data.course.description?.slice(0, 160) ?? t("courseMetaDescription", { name: data.store.displayName });
  return {
    title,
    description,
    alternates: { canonical: `${data.store.org.url ?? `/s/${slug}`}/c/${courseId}` },
    openGraph: { title, description, type: "website", url: `${data.store.org.url ?? `/s/${slug}`}/c/${courseId}`, ...(data.course.imageUrl ? { images: [data.course.imageUrl] } : {}) },
    twitter: { card: "summary_large_image", title, description },
  };
}

export default async function CourseSalesPage({ params }: Props) {
  const t = await getTranslations("storeSite");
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
  const extras = await getCheckoutExtras(getAdminClient(), store.org.id, { kind: "course", id: course.id, interval: billingInterval(course.paymentType) });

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
        eyebrow={t("onlineCourse")}
        title={course.title}
        description={course.description}
        imageUrl={preview ? null : course.imageUrl}
        priceBrl={course.priceBrl}
        priceSuffix=""
        target={{ kind: "course", id: course.id }}
        extras={extras}
        ctaLabel={t("joinCourse")}
        stats={[
          { value: String(course.modules.length), label: t("modules", { count: course.modules.length }) },
          { value: String(course.lessonCount), label: t("lessons", { count: course.lessonCount }) },
          ...(duration ? [{ value: duration, label: t("ofContent") }] : []),
        ]}
        includes={[
          `${t("lessonsCount", { count: course.lessonCount })}${duration ? ` · ${duration}` : ""}`,
          t("protectedVideos"),
          t("trackProgress"),
          t("instantAccess"),
        ]}
      >
        {preview?.previewPlaybackId && (
          <section className="cs-section" style={{ paddingTop: 0 }}>
            <SectionTitle eyebrow={t("freeLesson")} title={preview.title} />
            <PreviewPlayer playbackId={preview.previewPlaybackId} token={previewToken} title={preview.title} />
          </section>
        )}
        {course.modules.length > 0 && (
          <section className="cs-section">
            <SectionTitle eyebrow={t("courseContent")} title={t("whatYouLearn")} />
            <div className="cs-curriculum">
              {course.modules.map((m, i) => (
                <details key={m.id} className="cs-module cs-reveal" open={i === 0}>
                  <summary>
                    <span>
                      {String(i + 1).padStart(2, "0")} · {m.title}
                    </span>
                    <small>
                      {t("lessonsCount", { count: m.lessons.length })}
                    </small>
                  </summary>
                  <ol>
                    {m.lessons.map((l) => (
                      <li key={l.id}>
                        <span>
                          {l.title}
                          {l.isPreview && <span className="cs-tag">{t("free")}</span>}
                          {l.type === "live" && <span className="cs-tag">{t("live")}</span>}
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
