export type {
  MessagingChannel,
  InboundMessage,
  SendParams,
  SendError,
  WebhookError,
  Attachment,
  SendTarget,
  ChannelKind,
  NativeChannelKind,
} from "./messaging-channel";

export type { AiCredentials,
  AgentRunner,
  AgentRunParams,
  AgentOutput,
  AgentError,
} from "./agent-runner";

export type {
  ToolRegistry,
  AgentTool,
  ToolContext,
  ToolError,
  CalendarContext,
  AsaasContext,
  PaymentContext,
} from "./tool-registry";

export type { EventBus, DomainEvent } from "./event-bus";
export type { SecretStore } from "./secret-store";

export type {
  CalendarProvider,
  CalendarAccess,
  CalendarBusyEvent,
  CalendarError,
  CreateCalendarEventParams,
  CreatedCalendarEvent,
  ScheduleRules,
} from "./calendar-provider";

export type {
  BillingProvider,
  Subscription,
  BillingError,
} from "./billing-provider";

export type {
  KnowledgeRetriever,
  Chunk,
  RetrieveError,
} from "./knowledge-retriever";

export type {
  EmbeddingProvider,
  EmbeddingError,
} from "./embedding-provider";

export type {
  DocumentTextExtractor,
  ExtractError,
} from "./document-text-extractor";

export type {
  ProductCatalog,
  Product,
  Price,
  CatalogError,
} from "./product-catalog";

export type {
  PaymentGateway,
  CheckoutInput,
  CheckoutLineItem,
  CheckoutResult,
  PaymentError,
  RecurringInterval,
} from "./payment-gateway";
export type {
  PaymentProvider,
  PaymentProviderKind,
  PaymentProviderCapabilities,
  PaymentConnectionCredentials,
  CreateChargeInput,
  CreatedCharge,
  ChargeStatus,
  PaymentWebhookEvent,
  PaymentProviderError,
  VerifiedAccount,
  RegisteredWebhook,
  IncomingWebhook,
} from "./payment-provider";
export { PAYMENT_PROVIDER_KINDS } from "./payment-provider";
