import type { CalendarProvider, ProductCatalog, PaymentGateway, KnowledgeRetriever, SecretStore } from "@/domain/ports";
import { createPaymentProvider } from "@/infrastructure/adapters/payment-provider-factory";
import { CheckPaymentStatusTool, CreatePaymentLinkTool, ListBillableServicesTool } from "./payments";
import type { SupabaseClient } from "@supabase/supabase-js";
import { InMemoryToolRegistry } from "./registry";
import { CheckCalendarAvailabilityTool } from "./check-calendar-availability";
import { BookCalendarAppointmentTool } from "./book-calendar-appointment";
import { SearchProductsTool } from "./stripe/search-products";
import { GetProductDetailsTool } from "./stripe/get-product-details";
import { AddToCartTool } from "./stripe/add-to-cart";
import { ViewCartTool } from "./stripe/view-cart";
import { RemoveFromCartTool } from "./stripe/remove-from-cart";
import { CreateCheckoutTool } from "./stripe/create-checkout";
import { CheckOrderStatusTool } from "./stripe/check-order-status";
import { ShowProductImagesTool } from "./stripe/show-product-images";
import { TransferToHumanTool } from "./transfer-to-human";
import { LookupKnowledgeTool } from "./lookup-knowledge";
import { ScheduleFollowupTool } from "./schedule-followup";
import { RecordMarketingConsentTool, RegisterLeadTool, SaveContactEmailTool } from "./leads";

interface ToolRegistryDeps {
  calendarProvider: CalendarProvider;
  productCatalog: ProductCatalog;
  paymentGateway: PaymentGateway;
  knowledgeRetriever?: KnowledgeRetriever;
  db: SupabaseClient;
  secretStore?: SecretStore;
}

export function createToolRegistry(deps: ToolRegistryDeps): InMemoryToolRegistry {
  const registry = new InMemoryToolRegistry();

  registry.register(new CheckCalendarAvailabilityTool(deps.calendarProvider, deps.db));
  registry.register(new BookCalendarAppointmentTool(deps.calendarProvider, deps.db));

  registry.register(new SearchProductsTool(deps.productCatalog));
  registry.register(new GetProductDetailsTool(deps.productCatalog));
  registry.register(new AddToCartTool(deps.db, deps.productCatalog));
  registry.register(new ViewCartTool(deps.db));
  registry.register(new RemoveFromCartTool(deps.db));
  registry.register(new CreateCheckoutTool(deps.db, deps.paymentGateway, deps.productCatalog));
  registry.register(new CheckOrderStatusTool(deps.db));
  registry.register(new ShowProductImagesTool(deps.productCatalog));
  registry.register(new TransferToHumanTool(deps.db));
  registry.register(new ScheduleFollowupTool(deps.db));
  registry.register(new SaveContactEmailTool(deps.db));
  registry.register(new RegisterLeadTool(deps.db));
  registry.register(new RecordMarketingConsentTool(deps.db));

  if (deps.secretStore) {
    const payDeps = { db: deps.db, secretStore: deps.secretStore, resolveProvider: createPaymentProvider };
    registry.register(new ListBillableServicesTool(payDeps));
    registry.register(new CreatePaymentLinkTool(payDeps));
    registry.register(new CheckPaymentStatusTool(payDeps));
  }

  if (deps.knowledgeRetriever) {
    registry.register(new LookupKnowledgeTool(deps.knowledgeRetriever));
  }

  return registry;
}
