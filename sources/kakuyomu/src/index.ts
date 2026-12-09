import manifestJson from "../manifest.json";
import {
  defineExtension,
  host,
  type DateRangeFilterValue,
  type ExtensionAuthStatus,
  type ExtensionCapabilities,
  type ExtensionManifest,
  type ExtensionPlugin,
  type FeedRequest,
  type FilterFieldSpec,
  type FilterGroupSpec,
  type FilterOptionGroup,
  type FilterOptionsContext,
  type MatchedTarget,
  type PagedResult,
  type RangeFilterValue,
  type RemoteAuthorProfile,
  type RemoteChapterContent,
  type RemoteTocNode,
  type RemoteWorkDetail,
  type RemoteWorkSummary,
  type SearchRequest,
} from "../../../sdk/src/index";
import {
  isKakuyomuGuestPage,
  parseAuthStatus,
  parseAuthorProfile,
  parseChapterContent,
  parseSearchDynamicOptions,
  parseToc,
  parseWorkDetail,
  parseWorkListPage,
  type KakuyomuSearchDynamicOptions,
} from "./parser";

const ORIGIN = "https://kakuyomu.jp";
const DEFAULT_HEADERS: Record<string, string> = {
  "Accept-Language": "ja,en-US;q=0.8,en;q=0.6",
};

const RANKING_GENRE_OPTIONS = [
  { value: "all", label: "総合" },
  { value: "fantasy", label: "異世界ファンタジー" },
  { value: "action", label: "現代ファンタジー" },
  { value: "sci_fi", label: "SF" },
  { value: "love_story", label: "恋愛" },
  { value: "romance", label: "ラブコメ" },
  { value: "drama", label: "現代ドラマ" },
  { value: "horror", label: "ホラー" },
  { value: "mystery", label: "ミステリー" },
  { value: "nonfiction", label: "エッセイ・ノンフィクション" },
  { value: "history", label: "歴史・時代・伝奇" },
  { value: "criticism", label: "創作論・評論" },
  { value: "others", label: "詩・童話・その他" },
];

const SEARCH_GENRE_OPTIONS = [
  { value: "FANTASY", label: "異世界ファンタジー" },
  { value: "ACTION", label: "現代ファンタジー" },
  { value: "SF", label: "SF" },
  { value: "LOVE_STORY", label: "恋愛" },
  { value: "ROMANCE", label: "ラブコメ" },
  { value: "DRAMA", label: "現代ドラマ" },
  { value: "HORROR", label: "ホラー" },
  { value: "MYSTERY", label: "ミステリー" },
  { value: "NONFICTION", label: "エッセイ・ノンフィクション" },
  { value: "HISTORY", label: "歴史・時代・伝奇" },
  { value: "CRITICISM", label: "創作論・評論" },
  { value: "OTHERS", label: "詩・童話・その他" },
  { value: "MAHO", label: "魔法のiらんど" },
  { value: "FAN_FICTION", label: "二次創作" },
];

const RANKING_PERIOD_OPTIONS = [
  { value: "daily", label: "日間" },
  { value: "weekly", label: "週間" },
  { value: "monthly", label: "月間" },
  { value: "entire", label: "累計" },
];

const RANKING_STATUS_OPTIONS = [
  { value: "all", label: "すべて" },
  { value: "running", label: "連載中" },
  { value: "completed", label: "完結済" },
  { value: "short_story", label: "短編" },
];

const SEARCH_STATUS_OPTIONS = [
  { value: "all", label: "すべて" },
  { value: "RUNNING", label: "連載中" },
  { value: "COMPLETED", label: "完結済" },
];

const SEARCH_ORDER_OPTIONS = [
  { value: "WEEKLY_RANKING", label: "週間ランキング" },
  { value: "POPULAR", label: "累計ランキング" },
  { value: "PUBLISHED_AT", label: "新作順" },
  { value: "LAST_EPISODE_PUBLISHED_AT", label: "更新順" },
];

const CHAR_COUNT_PRESETS = [
  { value: "-20000", label: "短編（〜2万字）", max: 20000 },
  { value: "20000-100000", label: "中編（2万〜10万字）", min: 20000, max: 100000 },
  { value: "100000-", label: "長編（10万字〜）", min: 100000 },
  { value: "500000-", label: "大長編（50万字〜）", min: 500000 },
];

const REVIEW_POINT_PRESETS = [
  { value: "-9", label: "★〜9", max: 9 },
  { value: "10-", label: "★10〜", min: 10 },
  { value: "100-", label: "★100〜", min: 100 },
  { value: "1000-", label: "★1000〜", min: 1000 },
];

const DATE_RANGE_PRESETS = [
  { value: "1days", label: "1日以内" },
  { value: "7days", label: "1週間以内" },
  { value: "1months", label: "1ヶ月以内" },
  { value: "6months", label: "半年以内" },
  { value: "1years", label: "1年以内" },
];

const WORK_CONDITION_GROUPS: FilterOptionGroup[] = [
  {
    label: "描写・内容",
    options: [
      { value: "CRUEL", label: "残酷描写有り" },
      { value: "VIOLENT", label: "暴力描写有り" },
      { value: "SEXUAL", label: "性描写有り" },
    ],
  },
  {
    label: "作品特徴",
    options: [
      { value: "HAS_PUBLICATION", label: "書籍化・メディアミックス" },
      { value: "CONTEST_AWARDED", label: "コンテスト受賞" },
      { value: "FEATURE", label: "特集ピックアップ" },
      { value: "NEXT", label: "ネクスト掲載" },
    ],
  },
  {
    label: "マイ記録（要ログイン）",
    options: [
      { value: "FOLLOWING", label: "フォロー中の小説" },
      { value: "READ", label: "閲覧した小説" },
    ],
  },
];

const RANKING_FILTERS: FilterFieldSpec[] = [
  {
    type: "select",
    key: "period",
    label: "期間",
    options: RANKING_PERIOD_OPTIONS,
    defaultValue: "weekly",
    role: "sort",
    placement: "bar",
  },
  {
    type: "select",
    key: "genre",
    label: "ジャンル",
    options: RANKING_GENRE_OPTIONS,
    defaultValue: "all",
    role: "filter",
    placement: "bar",
  },
  {
    type: "select",
    key: "status",
    label: "状態",
    options: RANKING_STATUS_OPTIONS,
    defaultValue: "all",
    role: "filter",
    placement: "bar",
  },
];

const SEARCH_FILTER_GROUPS: FilterGroupSpec[] = [
  { id: "core", label: "基本条件", collapsed: false },
  { id: "keywords", label: "おすすめキーワード", collapsed: false },
  { id: "detail", label: "詳細条件", collapsed: true },
];

const SEARCH_FILTERS: FilterFieldSpec[] = [
  {
    type: "select",
    key: "order",
    label: "並び順",
    options: SEARCH_ORDER_OPTIONS,
    defaultValue: "WEEKLY_RANKING",
    role: "sort",
    placement: "bar",
  },
  {
    type: "multi",
    key: "genres",
    label: "ジャンル",
    options: SEARCH_GENRE_OPTIONS,
    supportsExclude: false,
    group: "core",
    placement: "sheet",
  },
  {
    type: "select",
    key: "status",
    label: "連載状態",
    options: SEARCH_STATUS_OPTIONS,
    defaultValue: "all",
    group: "core",
    placement: "both",
  },
  {
    type: "multi",
    key: "kw_character",
    label: "キャラ",
    supportsExclude: true,
    dynamicOptions: true,
    group: "keywords",
    placement: "sheet",
  },
  {
    type: "multi",
    key: "kw_story",
    label: "ストーリー",
    supportsExclude: true,
    dynamicOptions: true,
    group: "keywords",
    placement: "sheet",
  },
  {
    type: "multi",
    key: "kw_misc",
    label: "その他",
    supportsExclude: true,
    dynamicOptions: true,
    group: "keywords",
    placement: "sheet",
  },
  {
    type: "text",
    key: "exclude_q",
    label: "除外ワード",
    placeholder: "スペース区切りで除外",
    group: "detail",
    placement: "sheet",
  },
  {
    type: "range",
    key: "char_count",
    label: "小説の長さ",
    unit: "文字",
    presets: CHAR_COUNT_PRESETS,
    allowCustom: true,
    minPlaceholder: "下限",
    maxPlaceholder: "上限",
    group: "detail",
    placement: "sheet",
  },
  {
    type: "range",
    key: "review_point",
    label: "★の数",
    unit: "★",
    presets: REVIEW_POINT_PRESETS,
    allowCustom: true,
    minPlaceholder: "下限",
    maxPlaceholder: "上限",
    group: "detail",
    placement: "sheet",
  },
  {
    type: "multi",
    key: "conditions",
    label: "抽出・除外条件",
    optionGroups: WORK_CONDITION_GROUPS,
    supportsExclude: true,
    group: "detail",
    placement: "sheet",
  },
  {
    type: "date_range",
    key: "published_date",
    label: "公開日",
    presets: DATE_RANGE_PRESETS,
    allowCustom: true,
    group: "detail",
    placement: "sheet",
  },
  {
    type: "date_range",
    key: "updated_date",
    label: "更新日",
    presets: DATE_RANGE_PRESETS,
    allowCustom: true,
    group: "detail",
    placement: "sheet",
  },
  {
    type: "select",
    key: "contest",
    label: "コンテスト",
    options: [],
    defaultValue: "",
    dynamicOptions: true,
    group: "detail",
    placement: "sheet",
  },
  {
    type: "select",
    key: "contest_category",
    label: "コンテスト部門",
    options: [],
    defaultValue: "",
    dynamicOptions: true,
    dependsOn: ["contest"],
    group: "detail",
    placement: "sheet",
  },
  {
    type: "text",
    key: "tag",
    label: "タグ",
    placeholder: "例: 異世界転生 チート（スペース区切り可）",
    group: "detail",
    placement: "sheet",
  },
];

let cachedDynamicOptions: KakuyomuSearchDynamicOptions | null = null;

function buildQuery(params: Record<string, string | undefined>): string {
  const parts: string[] = [];
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value.length > 0) {
      parts.push(`${encodeURIComponent(key)}=${encodeURIComponent(value)}`);
    }
  }
  return parts.length > 0 ? `?${parts.join("&")}` : "";
}

function applyRangeParams(
  params: Record<string, string | undefined>,
  prefix: string,
  value: RangeFilterValue | undefined,
): void {
  if (!value) return;
  if (typeof value.preset === "string" && value.preset.length > 0) {
    params[`${prefix}_range`] = value.preset;
    return;
  }
  if (value.min != null || value.max != null) {
    params[`${prefix}_range`] = "custom";
    if (value.min != null) params[`${prefix}_min`] = String(value.min);
    if (value.max != null) params[`${prefix}_max`] = String(value.max);
  }
}

function applyDateRangeParams(
  params: Record<string, string | undefined>,
  prefix: string,
  value: DateRangeFilterValue | undefined,
): void {
  if (!value) return;
  if (typeof value.preset === "string" && value.preset.length > 0) {
    params[`${prefix}_range`] = value.preset;
    return;
  }
  if (value.start || value.end) {
    params[`${prefix}_range`] = "custom";
    if (value.start) params[`${prefix}_start`] = value.start;
    if (value.end) params[`${prefix}_end`] = value.end;
  }
}

async function fetchHtml(url: string): Promise<string> {
  const response = await host.fetch({
    url,
    method: "GET",
    headers: DEFAULT_HEADERS,
  });
  if (response.status >= 400) {
    throw new Error(`Kakuyomu HTTP ${response.status} for ${url}`);
  }
  return response.body;
}

function parseTagTerms(raw: string | undefined): string[] {
  if (!raw) return [];
  const terms: string[] = [];
  const seen = new Set<string>();
  for (const part of raw.split(/[\s\u3000,、]+/)) {
    const cleaned = part.replace(/^#+/, "").trim();
    if (!cleaned || seen.has(cleaned)) continue;
    seen.add(cleaned);
    terms.push(cleaned);
  }
  return terms;
}

function warmDynamicOptionsFromHtml(html: string): void {
  if (cachedDynamicOptions) return;
  const parsed = parseSearchDynamicOptions(html);
  if (parsed) {
    cachedDynamicOptions = parsed;
  }
}

async function ensureDynamicOptions(): Promise<KakuyomuSearchDynamicOptions | null> {
  if (cachedDynamicOptions) return cachedDynamicOptions;
  const html = await fetchHtml(`${ORIGIN}/search`);
  warmDynamicOptionsFromHtml(html);
  return cachedDynamicOptions;
}

const kakuyomuPlugin: ExtensionPlugin = {
  manifest: manifestJson as ExtensionManifest,

  matchUrl(url: string): MatchedTarget | null {
    const trimmed = url.trim();
    const episodeMatch = trimmed.match(
      /^https?:\/\/(?:m\.)?kakuyomu\.jp\/works\/(\d+)\/episodes\/(\d+)/i,
    );
    if (episodeMatch) {
      return {
        type: "episode",
        workId: episodeMatch[1],
        chapterId: episodeMatch[2],
      };
    }

    const workMatch = trimmed.match(/^https?:\/\/(?:m\.)?kakuyomu\.jp\/works\/(\d+)/i);
    if (workMatch) {
      return {
        type: "work",
        workId: workMatch[1],
      };
    }

    const authorMatch = trimmed.match(/^https?:\/\/(?:m\.)?kakuyomu\.jp\/users\/([^/?#]+)/i);
    if (authorMatch) {
      return {
        type: "author",
        authorId: decodeURIComponent(authorMatch[1]),
      };
    }

    return null;
  },

  getCapabilities(): ExtensionCapabilities {
    return {
      feeds: [
        {
          id: "rankings",
          label: "ランキング",
          filters: RANKING_FILTERS,
        },
        {
          id: "recent",
          label: "最新更新",
          filters: [],
        },
      ],
      searchFilters: SEARCH_FILTERS,
      searchFilterGroups: SEARCH_FILTER_GROUPS,
      supportsSearch: true,
      supportsAuthorPage: true,
      supportsChapterPreview: true,
      auth: {
        loginUrl: `${ORIGIN}/auth/login`,
        cookieDomains: ["kakuyomu.jp"],
        requiredCookieNames: [],
        collections: [
          { id: "following", label: "フォロー中の作品" },
          { id: "history", label: "閲覧履歴" },
        ],
      },
    };
  },

  async getFilterOptions(
    scope: string,
    fieldKey: string,
    context?: FilterOptionsContext,
  ): Promise<FilterOptionGroup[]> {
    if (scope !== "search") return [];
    const dynamic = await ensureDynamicOptions();
    if (!dynamic) return [];
    switch (fieldKey) {
      case "kw_character":
        return dynamic.kw_character;
      case "kw_story":
        return dynamic.kw_story;
      case "kw_misc":
        return dynamic.kw_misc;
      case "contest":
        return dynamic.contest;
      case "contest_category": {
        const contestSegment = context?.filters?.select?.contest?.trim();
        if (!contestSegment) return [];
        return dynamic.contestCategories[contestSegment] ?? [];
      }
      default:
        return [];
    }
  },

  async getFeed(request: FeedRequest): Promise<PagedResult<RemoteWorkSummary>> {
    const page = Math.max(1, request.page || 1);
    if (request.feedId === "recent") {
      const html = await fetchHtml(`${ORIGIN}/recent_works${buildQuery({ page: String(page) })}`);
      return parseWorkListPage(html, page);
    }

    const select = request.filters?.select ?? {};
    const genre = select.genre || "all";
    const period = select.period || "weekly";
    const status = select.status && select.status !== "all" ? select.status : undefined;
    const query = buildQuery({
      page: page > 1 ? String(page) : undefined,
      work_status: status,
    });
    const url = `${ORIGIN}/rankings/${encodeURIComponent(genre)}/${encodeURIComponent(period)}${query}`;
    const html = await fetchHtml(url);
    return parseWorkListPage(html, page);
  },

  async search(request: SearchRequest): Promise<PagedResult<RemoteWorkSummary>> {
    const page = Math.max(1, request.page || 1);
    const select = request.filters?.select ?? {};
    const include = request.filters?.include ?? {};
    const exclude = request.filters?.exclude ?? {};
    const textFilters = request.filters?.text ?? {};
    const rangeFilters = request.filters?.range ?? {};
    const dateRangeFilters = request.filters?.dateRange ?? {};

    const includedKeywords = [
      ...(include.kw_character ?? []),
      ...(include.kw_story ?? []),
      ...(include.kw_misc ?? []),
    ];
    const excludedKeywords = [
      ...(exclude.kw_character ?? []),
      ...(exclude.kw_story ?? []),
      ...(exclude.kw_misc ?? []),
    ];
    const selectedGenres = include.genres ?? [];
    const includedConditions = include.conditions ?? [];
    const excludedConditions = exclude.conditions ?? [];
    const explicitTags = parseTagTerms(textFilters.tag);
    const excludeWords = textFilters.exclude_q?.trim();
    const contestSegment = select.contest?.trim();
    const contestCategoryNumber = contestSegment
      ? select.contest_category?.trim() || undefined
      : undefined;
    const status = select.status && select.status !== "all" ? select.status : undefined;
    const order =
      select.order && select.order !== "WEEKLY_RANKING" ? select.order : undefined;

    const hasAdditionalSearchFilters = Boolean(
      order ||
        selectedGenres.length > 0 ||
        status ||
        includedKeywords.length > 0 ||
        excludedKeywords.length > 0 ||
        excludeWords ||
        includedConditions.length > 0 ||
        excludedConditions.length > 0 ||
        rangeFilters.char_count ||
        rangeFilters.review_point ||
        dateRangeFilters.published_date ||
        dateRangeFilters.updated_date ||
        contestSegment ||
        contestCategoryNumber,
    );

    if (explicitTags.length === 1 && !request.query.trim() && !hasAdditionalSearchFilters) {
      const url = `${ORIGIN}/tags/${encodeURIComponent(explicitTags[0])}${buildQuery({
        page: page > 1 ? String(page) : undefined,
      })}`;
      const html = await fetchHtml(url);
      return parseWorkListPage(html, page);
    }

    const queryText = [
      request.query.trim(),
      ...explicitTags.map((tag) => `#${tag}`),
      ...includedKeywords,
    ]
      .filter((s) => s.length > 0)
      .join(" ");

    const exclusionText = [excludeWords ?? "", ...excludedKeywords]
      .filter((s) => s.length > 0)
      .join(" ");

    const params: Record<string, string | undefined> = {
      q: queryText || undefined,
      ex_q: exclusionText || undefined,
      order,
      genre_name: selectedGenres.length > 0 ? selectedGenres.join(",") : undefined,
      serial_status: status,
      inclusion_conditions:
        includedConditions.length > 0 ? includedConditions.join(",") : undefined,
      exclusion_conditions:
        excludedConditions.length > 0 ? excludedConditions.join(",") : undefined,
      contest_path_segment: contestSegment || undefined,
      contest_category_number: contestCategoryNumber,
      page: page > 1 ? String(page) : undefined,
    };

    applyRangeParams(params, "total_character_count", rangeFilters.char_count);
    applyRangeParams(params, "total_review_point", rangeFilters.review_point);
    applyDateRangeParams(params, "published_date", dateRangeFilters.published_date);
    applyDateRangeParams(
      params,
      "last_episode_published_date",
      dateRangeFilters.updated_date,
    );

    const url = `${ORIGIN}/search${buildQuery(params)}`;
    const html = await fetchHtml(url);
    warmDynamicOptionsFromHtml(html);
    return parseWorkListPage(html, page);
  },

  async getAuthor(authorId: string, page: number): Promise<RemoteAuthorProfile> {
    const safePage = Math.max(1, page || 1);
    const url = `${ORIGIN}/users/${encodeURIComponent(authorId)}/works${buildQuery({
      page: safePage > 1 ? String(safePage) : undefined,
    })}`;
    const html = await fetchHtml(url);
    return parseAuthorProfile(html, authorId, safePage);
  },

  async getWorkDetail(workId: string): Promise<RemoteWorkDetail> {
    const html = await fetchHtml(`${ORIGIN}/works/${encodeURIComponent(workId)}`);
    return parseWorkDetail(html, workId);
  },

  async getToc(workId: string, page: number): Promise<PagedResult<RemoteTocNode>> {
    const safePage = Math.max(1, page || 1);
    if (safePage > 1) {
      return { items: [], page: safePage, hasNextPage: false };
    }
    const html = await fetchHtml(`${ORIGIN}/works/${encodeURIComponent(workId)}`);
    return { items: parseToc(html, workId), page: 1, hasNextPage: false };
  },

  async getChapterContent(workId: string, chapterId: string): Promise<RemoteChapterContent> {
    const url = `${ORIGIN}/works/${encodeURIComponent(workId)}/episodes/${encodeURIComponent(chapterId)}`;
    const html = await fetchHtml(url);
    return parseChapterContent(html, workId, chapterId);
  },

  async checkAuthStatus(): Promise<ExtensionAuthStatus> {
    const response = await host.fetch({
      url: `${ORIGIN}/settings`,
      method: "GET",
      headers: DEFAULT_HEADERS,
    });
    return parseAuthStatus(response.body, response.finalUrl, response.status);
  },

  async getUserCollection(
    collectionId: string,
    page: number,
  ): Promise<PagedResult<RemoteWorkSummary>> {
    const safePage = Math.max(1, page || 1);
    const path =
      collectionId === "history"
        ? "/my/antenna/reading_histories"
        : "/my/antenna/works/all";
    const response = await host.fetch({
      url: `${ORIGIN}${path}${buildQuery({ page: safePage > 1 ? String(safePage) : undefined })}`,
      method: "GET",
      headers: DEFAULT_HEADERS,
    });
    if (
      response.finalUrl.includes("/login") ||
      response.status === 401 ||
      isKakuyomuGuestPage(response.body)
    ) {
      throw new Error("AUTH_REQUIRED");
    }
    if (response.status >= 400) {
      throw new Error(`Kakuyomu HTTP ${response.status} for ${path}`);
    }
    return parseWorkListPage(response.body, safePage);
  },
};

export default defineExtension(kakuyomuPlugin);
