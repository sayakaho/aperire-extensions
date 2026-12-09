export const EXTENSION_API_VERSION = 1;

export interface ExtensionManifest {
  id: string;
  name: string;
  version: string;
  apiVersion: number;
  lang: string;
  domains: string[];
  description: string;
  homepageUrl?: string;
  icon?: string;
}

export type SemanticIcon =
  | "star"
  | "favorite"
  | "visibility"
  | "words"
  | "chapters"
  | "schedule"
  | "award"
  | "warning"
  | "person"
  | "tag"
  | "tune"
  | "language"
  | "lock"
  | "palette"
  | "link"
  | "dns"
  | "bolt"
  | "translate"
  | "storage"
  | "policy";

export type BadgeTone = "default" | "accent" | "warning" | "award";

export type WorkSerialStatus = "ongoing" | "completed" | "short" | "hiatus" | "unknown";

export type WritingModeHint = "vertical-rl" | "horizontal-tb" | "auto";

export type FilterRole = "sort" | "filter";

export type FilterPlacement = "bar" | "sheet" | "both";

export interface FilterGroupSpec {
  id: string;
  label: string;
  collapsed?: boolean;
}

export interface FilterOption {
  value: string;
  label: string;
  subtitle?: string;
}

export interface FilterOptionGroup {
  label: string;
  options: FilterOption[];
}

export interface RangePreset {
  value: string;
  label: string;
  min?: number;
  max?: number;
}

export interface DateRangePreset {
  value: string;
  label: string;
}

export interface RangeFilterValue {
  preset?: string;
  min?: number;
  max?: number;
}

export interface DateRangeFilterValue {
  preset?: string;
  start?: string;
  end?: string;
}

interface FilterFieldBase {
  key: string;
  label: string;
  role?: FilterRole;
  placement?: FilterPlacement;
  group?: string;
  dependsOn?: string[];
}

export type FilterFieldSpec =
  | (FilterFieldBase & {
      type: "select";
      options?: FilterOption[];
      optionGroups?: FilterOptionGroup[];
      defaultValue: string;
      dynamicOptions?: boolean;
      remoteSearch?: boolean;
    })
  | (FilterFieldBase & {
      type: "multi";
      options?: FilterOption[];
      optionGroups?: FilterOptionGroup[];
      supportsExclude?: boolean;
      dynamicOptions?: boolean;
      remoteSearch?: boolean;
    })
  | (FilterFieldBase & {
      type: "range";
      unit?: string;
      presets?: RangePreset[];
      allowCustom?: boolean;
      minPlaceholder?: string;
      maxPlaceholder?: string;
    })
  | (FilterFieldBase & {
      type: "date_range";
      presets?: DateRangePreset[];
      allowCustom?: boolean;
    })
  | (FilterFieldBase & {
      type: "toggle";
      defaultValue: boolean;
    })
  | (FilterFieldBase & {
      type: "text";
      placeholder?: string;
    });

export interface FeedSpec {
  id: string;
  label: string;
  filters: FilterFieldSpec[];
  filterGroups?: FilterGroupSpec[];
}

export interface UserCollectionSpec {
  id: string;
  label: string;
}

export interface ExtensionAuthSpec {
  loginUrl: string;
  logoutUrl?: string;
  cookieDomains: string[];
  requiredCookieNames: string[];
  collections: UserCollectionSpec[];
}

export interface SettingGroupSpec {
  id: string;
  label: string;
  description?: string;
}

export type SettingSelectStyle = "dropdown" | "segmented" | "radio";

interface SettingFieldBase {
  key: string;
  label: string;
  description?: string;
  group?: string;
  icon?: SemanticIcon;
}

export type FormFieldSpec =
  | {
      type: "text";
      key: string;
      label: string;
      placeholder?: string;
      defaultValue?: string;
      required?: boolean;
    }
  | {
      type: "secret";
      key: string;
      label: string;
      placeholder?: string;
      required?: boolean;
    }
  | {
      type: "number";
      key: string;
      label: string;
      defaultValue?: number;
      min?: number;
      max?: number;
      unit?: string;
      placeholder?: string;
      required?: boolean;
    }
  | {
      type: "toggle";
      key: string;
      label: string;
      defaultValue: boolean;
    };

export type SettingFieldSpec =
  | (SettingFieldBase & {
      type: "toggle";
      defaultValue: boolean;
    })
  | (SettingFieldBase & {
      type: "select";
      options: FilterOption[];
      defaultValue: string;
      style?: SettingSelectStyle;
    })
  | (SettingFieldBase & {
      type: "multi_select";
      options: FilterOption[];
      defaultValues?: string[];
    })
  | (SettingFieldBase & {
      type: "slider";
      defaultValue: number;
      min: number;
      max: number;
      step?: number;
      unit?: string;
      minLabel?: string;
      maxLabel?: string;
    })
  | (SettingFieldBase & {
      type: "text";
      placeholder?: string;
      defaultValue?: string;
    })
  | (SettingFieldBase & {
      type: "secret";
      placeholder?: string;
    })
  | (SettingFieldBase & {
      type: "number";
      defaultValue?: number;
      min?: number;
      max?: number;
      unit?: string;
      placeholder?: string;
    })
  | (SettingFieldBase & {
      type: "color";
      defaultValue?: string;
    })
  | (SettingFieldBase & {
      type: "info";
      value?: string;
      copyable?: boolean;
    })
  | (SettingFieldBase & {
      type: "form";
      fields: FormFieldSpec[];
      confirmLabel?: string;
    });

export interface ExtensionCapabilities {
  feeds: FeedSpec[];
  searchFilters: FilterFieldSpec[];
  searchFilterGroups?: FilterGroupSpec[];
  supportsSearch: boolean;
  supportsAuthorPage: boolean;
  supportsChapterPreview: boolean;
  auth?: ExtensionAuthSpec;
  settings?: SettingFieldSpec[];
  settingGroups?: SettingGroupSpec[];
}

export interface ExtensionAuthStatus {
  isLoggedIn: boolean;
  displayName?: string;
  userId?: string;
}

export interface SemanticMetric {
  icon: SemanticIcon;
  label: string;
  value: string;
}

export interface SemanticBadge {
  text: string;
  tone: BadgeTone;
}

export interface ClickableTag {
  label: string;
  filterKey?: string;
  filterValue?: string;
}

export interface ExtraDetailSection {
  title: string;
  body?: string;
  items?: string[];
}

export interface RemoteWorkSummary {
  workId: string;
  title: string;
  authorName: string;
  authorId?: string;
  subtitle?: string;
  synopsis?: string;
  genre?: string;
  /** Portrait book cover URL only; leave undefined instead of falling back to landscape OGP/share cards. */
  coverUrl?: string;
  status: WorkSerialStatus;
  metrics: SemanticMetric[];
  badges: SemanticBadge[];
  tags: string[];
  updatedAt?: string;
  webUrl: string;
}

export interface RemoteWorkDetail {
  workId: string;
  title: string;
  authorName: string;
  authorId?: string;
  subtitle?: string;
  description: string;
  genre?: string;
  /** Portrait book cover URL only; leave undefined instead of falling back to landscape OGP/share cards. */
  coverUrl?: string;
  language: string;
  writingMode: WritingModeHint;
  status: WorkSerialStatus;
  metrics: SemanticMetric[];
  badges: SemanticBadge[];
  tags: ClickableTag[];
  extraSections: ExtraDetailSection[];
  updatedAt?: string;
  webUrl: string;
}

export interface RemoteTocNode {
  id: string;
  title: string;
  isGroup: boolean;
  groupId?: string;
  groupTitle?: string;
  publishedAt?: string;
  updatedAt?: string;
  wordCount?: number;
  webUrl?: string;
  requiresAuth?: boolean;
}

export interface RemoteChapterContent {
  chapterId: string;
  title: string;
  groupTitle?: string;
  bodyHtml: string;
  authorNoteBefore?: string;
  authorNoteAfter?: string;
  publishedAt?: string;
  updatedAt?: string;
  imageUrls: string[];
}

export interface RemoteAuthorProfile {
  authorId: string;
  name: string;
  bio?: string;
  webUrl: string;
  works: RemoteWorkSummary[];
  hasNextPage: boolean;
  nextCursor?: string;
}

export interface PagedResult<T> {
  items: T[];
  page: number;
  hasNextPage: boolean;
  nextCursor?: string;
}

export interface FilterValueMap {
  select?: Record<string, string>;
  include?: Record<string, string[]>;
  exclude?: Record<string, string[]>;
  toggle?: Record<string, boolean>;
  text?: Record<string, string>;
  range?: Record<string, RangeFilterValue>;
  dateRange?: Record<string, DateRangeFilterValue>;
}

export interface FilterOptionsContext {
  filters?: FilterValueMap;
  query?: string;
}

export interface FeedRequest {
  feedId: string;
  page: number;
  cursor?: string;
  filters?: FilterValueMap;
}

export interface SearchRequest {
  query: string;
  page: number;
  cursor?: string;
  filters?: FilterValueMap;
}

export interface MatchedTarget {
  type: "work" | "episode" | "author";
  workId?: string;
  chapterId?: string;
  authorId?: string;
}

export interface ExtensionPlugin {
  readonly manifest: ExtensionManifest;
  matchUrl(url: string): MatchedTarget | null;
  getCapabilities(): ExtensionCapabilities;
  getFilterOptions?(
    scope: string,
    fieldKey: string,
    context?: FilterOptionsContext,
  ): Promise<FilterOptionGroup[]>;
  getFeed(request: FeedRequest): Promise<PagedResult<RemoteWorkSummary>>;
  search(request: SearchRequest): Promise<PagedResult<RemoteWorkSummary>>;
  getAuthor(authorId: string, page: number, cursor?: string): Promise<RemoteAuthorProfile>;
  getWorkDetail(workId: string): Promise<RemoteWorkDetail>;
  getToc(workId: string, page: number, cursor?: string): Promise<PagedResult<RemoteTocNode>>;
  getChapterContent(workId: string, chapterId: string): Promise<RemoteChapterContent>;
  checkAuthStatus?(): Promise<ExtensionAuthStatus>;
  getUserCollection?(
    collectionId: string,
    page: number,
    cursor?: string,
  ): Promise<PagedResult<RemoteWorkSummary>>;
  onSettingsChanged?(changedKeys: string[]): Promise<void> | void;
}

export interface HostHttpRequest {
  url: string;
  method?: "GET" | "POST";
  headers?: Record<string, string>;
  body?: string;
}

export interface HostHttpResponse {
  status: number;
  finalUrl: string;
  body: string;
  headers: Record<string, string>;
}

export interface HtmlElementSnapshot {
  tag: string;
  text: string;
  html: string;
  outerHtml: string;
  attrs: Record<string, string>;
}

export interface AperireHostBridge {
  fetch(request: HostHttpRequest): Promise<HostHttpResponse>;
  htmlSelectAll(html: string, selector: string): HtmlElementSnapshot[];
  htmlSelectFirst(html: string, selector: string): HtmlElementSnapshot | null;
  htmlCleanChapter(html: string): string;
  storageGet(key: string): string | null;
  storageSet(key: string, value: string | null): void;
  getSetting(key: string): string | null;
  getSettings(): Record<string, string>;
  log(level: "debug" | "info" | "warn" | "error", message: string): void;
}

interface NativeBridge {
  fetch(requestJson: string): Promise<string>;
  htmlSelectAll(html: string, selector: string): string;
  htmlSelectFirst(html: string, selector: string): string;
  htmlCleanChapter(html: string): string;
  storageGet(key: string): string | null;
  storageSet(key: string, value: string | null): void;
  getSetting?(key: string): string | null;
  getSettings?(): string;
  log(level: string, message: string): void;
}

declare global {
  // eslint-disable-next-line no-var
  var __aperireBridge: NativeBridge | undefined;
  // eslint-disable-next-line no-var
  var __aperireExtension: ExtensionPlugin | undefined;
  // eslint-disable-next-line no-var
  var __aperireDispatch: ((method: string, payloadJson: string) => Promise<string>) | undefined;
}

function requireBridge(): NativeBridge {
  const bridge = globalThis.__aperireBridge;
  if (!bridge) {
    throw new Error("Host bridge __aperireBridge is not registered");
  }
  return bridge;
}

export const host: AperireHostBridge = {
  async fetch(request: HostHttpRequest): Promise<HostHttpResponse> {
    const raw = await requireBridge().fetch(JSON.stringify(request));
    return JSON.parse(raw) as HostHttpResponse;
  },

  htmlSelectAll(html: string, selector: string): HtmlElementSnapshot[] {
    return JSON.parse(requireBridge().htmlSelectAll(html, selector)) as HtmlElementSnapshot[];
  },

  htmlSelectFirst(html: string, selector: string): HtmlElementSnapshot | null {
    const raw = requireBridge().htmlSelectFirst(html, selector);
    if (!raw || raw === "null") return null;
    return JSON.parse(raw) as HtmlElementSnapshot;
  },

  htmlCleanChapter(html: string): string {
    return requireBridge().htmlCleanChapter(html);
  },

  storageGet(key: string): string | null {
    return globalThis.__aperireBridge?.storageGet(key) ?? null;
  },

  storageSet(key: string, value: string | null): void {
    globalThis.__aperireBridge?.storageSet(key, value);
  },

  getSetting(key: string): string | null {
    return globalThis.__aperireBridge?.getSetting?.(key) ?? null;
  },

  getSettings(): Record<string, string> {
    const raw = globalThis.__aperireBridge?.getSettings?.();
    if (!raw) return {};
    return JSON.parse(raw) as Record<string, string>;
  },

  log(level: "debug" | "info" | "warn" | "error", message: string): void {
    globalThis.__aperireBridge?.log(level, message);
  },
};

export function defineExtension(plugin: ExtensionPlugin): ExtensionPlugin {
  globalThis.__aperireExtension = plugin;
  globalThis.__aperireDispatch = async (method: string, payloadJson: string): Promise<string> => {
    const payload = payloadJson ? (JSON.parse(payloadJson) as Record<string, unknown>) : {};
    let result: unknown;
    switch (method) {
      case "manifest":
        result = plugin.manifest;
        break;
      case "capabilities":
        result = plugin.getCapabilities();
        break;
      case "getFilterOptions": {
        const context: FilterOptionsContext = {
          filters: payload.filters as FilterValueMap | undefined,
          query: typeof payload.query === "string" ? payload.query : undefined,
        };
        result = plugin.getFilterOptions
          ? await plugin.getFilterOptions(
              String(payload.scope ?? "search"),
              String(payload.fieldKey ?? ""),
              context,
            )
          : [];
        break;
      }
      case "matchUrl":
        result = plugin.matchUrl(String(payload.url ?? ""));
        break;
      case "getFeed":
        result = await plugin.getFeed(payload as unknown as FeedRequest);
        break;
      case "search":
        result = await plugin.search(payload as unknown as SearchRequest);
        break;
      case "getAuthor":
        result = await plugin.getAuthor(
          String(payload.authorId ?? ""),
          Number(payload.page ?? 1),
          typeof payload.cursor === "string" ? payload.cursor : undefined,
        );
        break;
      case "getWorkDetail":
        result = await plugin.getWorkDetail(String(payload.workId ?? ""));
        break;
      case "getToc":
        result = await plugin.getToc(
          String(payload.workId ?? ""),
          Number(payload.page ?? 1),
          typeof payload.cursor === "string" ? payload.cursor : undefined,
        );
        break;
      case "getChapterContent":
        result = await plugin.getChapterContent(
          String(payload.workId ?? ""),
          String(payload.chapterId ?? ""),
        );
        break;
      case "checkAuthStatus":
        result = plugin.checkAuthStatus
          ? await plugin.checkAuthStatus()
          : { isLoggedIn: false };
        break;
      case "getUserCollection":
        result = plugin.getUserCollection
          ? await plugin.getUserCollection(
              String(payload.collectionId ?? ""),
              Number(payload.page ?? 1),
              typeof payload.cursor === "string" ? payload.cursor : undefined,
            )
          : { items: [], page: Number(payload.page ?? 1), hasNextPage: false };
        break;
      case "onSettingsChanged": {
        if (plugin.onSettingsChanged) {
          const changedKeys = Array.isArray(payload.changedKeys)
            ? payload.changedKeys.map(String)
            : [];
          await plugin.onSettingsChanged(changedKeys);
        }
        result = null;
        break;
      }
      default:
        throw new Error(`Unknown extension method: ${method}`);
    }
    return JSON.stringify(result ?? null);
  };
  return plugin;
}
