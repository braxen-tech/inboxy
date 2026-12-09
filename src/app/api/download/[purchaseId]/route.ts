import { NextResponse } from "next/server";
import { getAdminClient, getServerClientFromCookies } from "@/infrastructure/repositories/supabase-clients";
import { canDownloadPurchase } from "@/application/services/course-access";
import { logger } from "@/lib/logger";

const BUCKET = "digital-products";
const SIGNED_URL_TTL_SECONDS = 60 * 60; // 1 hour
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ purchaseId: string }> },
) {
  const { purchaseId } = await params;
  if (!UUID_RE.test(purchaseId)) {
    return NextResponse.json({ error: "Compra não encontrada." }, { status: 404 });
  }
  const db = getAdminClient();

  const { data: purchase } = await db
    .from("digital_product_purchases")
    .select("id, status, product_id, download_count, last_downloaded_at, end_user_id, buyer_email")
    .eq("id", purchaseId)
    .maybeSingle();

  if (!purchase) {
    return NextResponse.json({ error: "Compra não encontrada." }, { status: 404 });
  }

  // Only the buyer may download: a purchase id alone is not a credential.
  const supabase = await getServerClientFromCookies();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Entre na sua conta para baixar." }, { status: 401 });
  if (!canDownloadPurchase(purchase, user)) {
    return NextResponse.json({ error: "Compra não encontrada." }, { status: 404 });
  }

  if (purchase.status !== "active") {
    return NextResponse.json({ error: "Acesso não ativo para esta compra." }, { status: 403 });
  }

  const { data: product } = await db
    .from("digital_products")
    .select("file_path, file_name")
    .eq("id", purchase.product_id)
    .maybeSingle();

  // Access comes from the purchase: an archived or paused product still delivers to its buyers.
  if (!product) {
    return NextResponse.json({ error: "Produto não disponível." }, { status: 404 });
  }

  const { data: signedData, error: signError } = await db.storage
    .from(BUCKET)
    .createSignedUrl(product.file_path, SIGNED_URL_TTL_SECONDS, {
      download: product.file_name,
    });

  if (signError || !signedData?.signedUrl) {
    logger.error("Download: failed to create signed URL", {
      purchaseId,
      filePath: product.file_path,
      error: signError?.message,
    });
    return NextResponse.json({ error: "Erro ao gerar link de download." }, { status: 500 });
  }

  await db
    .from("digital_product_purchases")
    .update({
      download_count: (purchase.download_count ?? 0) + 1,
      last_downloaded_at: new Date().toISOString(),
    })
    .eq("id", purchaseId);

  logger.info("Digital product download served", {
    purchaseId,
    productId: purchase.product_id,
  });

  return NextResponse.redirect(signedData.signedUrl);
}
