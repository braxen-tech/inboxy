import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";
import Stack from "@mui/material/Stack";
import Typography from "@mui/material/Typography";
import { requireOrgAdminWithFeature } from "@/lib/authz-server";
import { getAdminClient } from "@/infrastructure/repositories/supabase-clients";
import { getCalendarConnection } from "@/application/services/scheduling";
import { buildHubItems, countBy, normalizeProductTab, type ProductKind } from "@/lib/product-hub";
import { ProductsHub, type DigitalDetails } from "./products-hub";

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations("pageTitles");
  return { title: `${t("t_products")} · Inboxy` };
}

interface Props {
  params: Promise<{ orgSlug: string }>;
  searchParams: Promise<{ tab?: string }>;
}

/** Everything the company sells, by type: courses, mentoring, digital products and services. */
export default async function ProductsPage({ params, searchParams }: Props) {
  const { orgSlug } = await params;
  const { tab } = await searchParams;
  const t = await getTranslations("productHub");
  const auth = await requireOrgAdminWithFeature(orgSlug);
  if (!auth.ok) notFound();
  const org = auth.org;
  const features = org.features as readonly string[];

  const kinds: ProductKind[] = [
    ...(features.includes("courses") ? (["curso"] as const) : []),
    ...(features.includes("mentoring") ? (["mentoria"] as const) : []),
    ...(features.includes("digital_products") ? (["digital"] as const) : []),
    "servico",
  ];

  const db = getAdminClient();
  const sellsCourses = kinds.includes("curso") || kinds.includes("mentoria");
  const [coursesRes, digitalRes, servicesRes, extrasRes, calendar] = await Promise.all([
    sellsCourses
      ? db
          .from("courses")
          .select("id, title, price_brl, active, created_at")
          .eq("organization_id", org.id)
          .is("archived_at", null)
      : Promise.resolve({ data: [] }),
    kinds.includes("digital")
      ? db
          .from("digital_products")
          .select("id, title, description, thumbnail_url, file_name, price_brl, payment_type, active, created_at")
          .eq("organization_id", org.id)
          .is("archived_at", null)
      : Promise.resolve({ data: [] }),
    db
      .from("services")
      .select("id, name, description, price_cents, duration_minutes, capacity, active, created_at")
      .eq("organization_id", org.id)
      .eq("active", true),
    db.from("checkout_extras").select("source_id").eq("organization_id", org.id).eq("source_kind", "product"),
    kinds.includes("mentoria") ? getCalendarConnection(db, org.id) : Promise.resolve(null),
  ]);

  const courses = (coursesRes.data ?? []) as { id: string; title: string; price_brl: number | null; active: boolean; created_at: string }[];
  const digital = (digitalRes.data ?? []) as (DigitalDetails & { created_at: string })[];
  const services = (servicesRes.data ?? []) as {
    id: string;
    name: string;
    description: string | null;
    price_cents: number;
    duration_minutes: number | null;
    capacity: number | null;
    active: boolean;
    created_at: string;
  }[];

  // A course with at least one mentoring lesson is sold as mentoring.
  const { data: modules } = courses.length
    ? await db.from("course_modules").select("id, course_id").in("course_id", courses.map((c) => c.id))
    : { data: [] };
  const moduleCourse = new Map(((modules ?? []) as { id: string; course_id: string }[]).map((m) => [m.id, m.course_id]));
  const { data: mentoringLessons } = moduleCourse.size
    ? await db.from("course_lessons").select("module_id").in("module_id", [...moduleCourse.keys()]).eq("lesson_type", "mentoring")
    : { data: [] };
  const mentoringCourseIds = new Set(
    ((mentoringLessons ?? []) as { module_id: string }[]).map((l) => moduleCourse.get(l.module_id)).filter((id): id is string => Boolean(id)),
  );

  // Paid buyers only: enrollments and purchases that are active (or past due, still a customer).
  const [enrollRes, purchaseRes] = await Promise.all([
    courses.length
      ? db.from("course_enrollments").select("course_id").in("course_id", courses.map((c) => c.id)).eq("status", "active")
      : Promise.resolve({ data: [] }),
    digital.length
      ? db
          .from("digital_product_purchases")
          .select("product_id")
          .in("product_id", digital.map((p) => p.id))
          .in("status", ["active", "past_due"])
      : Promise.resolve({ data: [] }),
  ]);

  const items = buildHubItems({
    courses: courses.filter((c) => (mentoringCourseIds.has(c.id) ? kinds.includes("mentoria") : kinds.includes("curso"))),
    mentoringCourseIds,
    digital,
    services,
    courseSales: countBy((enrollRes.data ?? []) as { course_id: string }[], (r) => r.course_id),
    digitalSales: countBy((purchaseRes.data ?? []) as { product_id: string }[], (r) => r.product_id),
  });
  const extrasCount = countBy((extrasRes.data ?? []) as { source_id: string }[], (r) => r.source_id);

  return (
    <Stack spacing={3}>
      <div>
        <Typography variant="h5" component="h1">
          {t("title")}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ mt: 0.5 }}>
          {t("subtitle")}
        </Typography>
      </div>
      <ProductsHub
        orgSlug={orgSlug}
        kinds={kinds}
        initialTab={normalizeProductTab(tab, kinds)}
        items={items}
        digital={Object.fromEntries(digital.map((p) => [p.id, p]))}
        services={Object.fromEntries(services.map((s) => [s.id, s]))}
        extrasCount={Object.fromEntries(extrasCount)}
        calendarConnected={Boolean(calendar)}
      />
    </Stack>
  );
}
