import { beforeEach, describe, expect, test } from "bun:test";
import type { HostHttpRequest, HostHttpResponse, HtmlElementSnapshot } from "../../../sdk/src/index";
import plugin from "./index";

const SAMPLE_LIST_HTML = `<!doctype html>
<html>
  <body data-user-id="reader_1" data-display-name="Alice">
    <article class="work-card" data-work-id="w-101">
      <a class="work-title" href="/works/w-101">Lanterns of the North</a>
      <a class="work-author" href="/authors/author-42">Nora Vale</a>
      <p class="work-subtitle">A winter travelogue</p>
      <p class="work-synopsis">Across frozen valleys toward the observatory.</p>
      <span class="work-genre">Fantasy</span>
      <span class="work-status">ongoing</span>
      <span class="work-rating">4.8</span>
      <span class="work-chapters">12</span>
      <span class="work-badge">Featured</span>
      <img class="work-cover" src="/covers/w-101.jpg" />
      <time datetime="2026-06-01T00:00:00Z">2026-06-01</time>
      <div class="work-tags"><a href="/tags/journey">Journey</a><a href="/tags/winter">Winter</a></div>
    </article>
    <a rel="next" href="/rankings/weekly?page=2">Next</a>
  </body>
</html>`;

const SAMPLE_WORK_HTML = `<!doctype html>
<html>
  <body>
    <h1 class="work-title">Lanterns of the North</h1>
    <a class="work-author" href="/authors/author-42">Nora Vale</a>
    <p class="work-subtitle">A winter travelogue</p>
    <p class="work-description">Across frozen valleys toward the observatory.</p>
    <span class="work-genre">Fantasy</span>
    <span class="work-status">ongoing</span>
    <span class="work-rating">4.8</span>
    <span class="work-words">42,000</span>
    <span class="work-warning">Mild Peril</span>
    <img class="work-cover" src="/covers/w-101.jpg" />
    <time class="work-updated" datetime="2026-06-01T00:00:00Z">2026-06-01</time>
    <div class="work-tags"><a href="/tags/journey">Journey</a></div>
    <p class="work-author-note">Updates every Friday.</p>
    <section class="toc-volume" data-volume-id="v1">
      <h2 class="toc-volume-title">Volume 1</h2>
      <a class="toc-chapter" href="/works/w-101/chapters/c1" data-published-at="2026-05-01T00:00:00Z" data-words="2400">Chapter 1: Departure</a>
      <a class="toc-chapter" href="/works/w-101/chapters/c2" data-published-at="2026-05-08T00:00:00Z" data-words="2600" data-locked="true">Chapter 2: The Ridge</a>
    </section>
  </body>
</html>`;

const SAMPLE_CHAPTER_HTML = `<!doctype html>
<html>
  <body>
    <p class="chapter-volume">Volume 1</p>
    <h1 class="chapter-title">Chapter 1: Departure</h1>
    <time class="chapter-date" datetime="2026-05-01T00:00:00Z">2026-05-01</time>
    <div class="author-note-before">Welcome to the story.</div>
    <div class="chapter-body">
      <p>The lantern flickered in the snow.</p>
      <img src="/images/ch1-map.png" />
      <script>alert("xss")</script>
    </div>
    <div class="author-note-after">Thanks for reading!</div>
  </body>
</html>`;

const SAMPLE_AUTHOR_HTML = `<!doctype html>
<html>
  <body>
    <h1 class="author-name">Nora Vale</h1>
    <p class="author-bio">Speculative fiction writer.</p>
    ${SAMPLE_LIST_HTML}
  </body>
</html>`;

interface SimpleNode {
  tag: string;
  attrs: Record<string, string>;
  innerHtml: string;
  outerHtml: string;
  text: string;
  children: SimpleNode[];
  parent: SimpleNode | null;
}

const VOID_TAGS = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);

function stripHtmlTags(raw: string): string {
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}

function parseAttributes(rawAttrs: string): Record<string, string> {
  const attrs: Record<string, string> = {};
  for (const match of rawAttrs.matchAll(/([a-zA-Z0-9_:-]+)(?:=(?:"([^"]*)"|'([^']*)'))?/g)) {
    attrs[match[1]] = match[2] ?? match[3] ?? "";
  }
  return attrs;
}

function parseSimpleDom(html: string): SimpleNode[] {
  const roots: SimpleNode[] = [];
  const stack: Array<{ node: SimpleNode; start: number; contentStart: number }> = [];
  const tagRegex = /<\/?([a-zA-Z][a-zA-Z0-9-]*)([^>]*?)(\/?)>/g;

  for (const match of html.matchAll(tagRegex)) {
    const full = match[0];
    const index = match.index ?? 0;
    const isClose = full.startsWith("</");
    const tag = match[1].toLowerCase();
    const rawAttrs = match[2] ?? "";
    const isSelfClose = match[3] === "/" || VOID_TAGS.has(tag);

    if (isClose) {
      for (let i = stack.length - 1; i >= 0; i--) {
        if (stack[i].node.tag === tag) {
          const popped = stack.splice(i)[0];
          popped.node.innerHtml = html.slice(popped.contentStart, index);
          popped.node.outerHtml = html.slice(popped.start, index + full.length);
          popped.node.text =
            tag === "script" || tag === "style"
              ? popped.node.innerHtml
              : stripHtmlTags(popped.node.innerHtml);
          break;
        }
      }
      continue;
    }

    const parent = stack.length > 0 ? stack[stack.length - 1].node : null;
    const node: SimpleNode = {
      tag,
      attrs: parseAttributes(rawAttrs),
      innerHtml: "",
      outerHtml: full,
      text: "",
      children: [],
      parent,
    };
    if (parent) {
      parent.children.push(node);
    } else {
      roots.push(node);
    }
    if (!isSelfClose) {
      stack.push({ node, start: index, contentStart: index + full.length });
    }
  }

  for (const open of stack) {
    open.node.innerHtml = html.slice(open.contentStart);
    open.node.outerHtml = html.slice(open.start);
    open.node.text =
      open.node.tag === "script" || open.node.tag === "style"
        ? open.node.innerHtml
        : stripHtmlTags(open.node.innerHtml);
  }

  return roots;
}

function matchesSimplePart(node: SimpleNode, part: string): boolean {
  let rest = part.trim();
  if (!rest) return false;

  const attrMatches = [...rest.matchAll(/\[([a-zA-Z0-9_-]+)(?:(\^|\*)?=(?:'([^']*)'|"([^"]*)"))?\]/g)];
  rest = rest.replace(/\[[^\]]+\]/g, "");

  const idMatch = rest.match(/#([a-zA-Z0-9_-]+)/);
  if (idMatch) {
    if (node.attrs.id !== idMatch[1]) return false;
    rest = rest.replace(idMatch[0], "");
  }

  const classes = [...rest.matchAll(/\.([a-zA-Z0-9_-]+)/g)].map((m) => m[1]);
  rest = rest.replace(/\.[a-zA-Z0-9_-]+/g, "");

  const tag = rest.trim().toLowerCase();
  if (tag && node.tag !== tag) return false;

  const nodeClasses = (node.attrs.class ?? "").split(/\s+/).filter(Boolean);
  for (const cls of classes) {
    if (!nodeClasses.includes(cls)) return false;
  }

  for (const am of attrMatches) {
    const attrName = am[1];
    const op = am[2];
    const expected = am[3] ?? am[4];
    const actual = node.attrs[attrName];
    if (actual === undefined) return false;
    if (expected !== undefined) {
      if (op === "^" && !actual.startsWith(expected)) return false;
      if (op === "*" && !actual.includes(expected)) return false;
      if (!op && actual !== expected) return false;
    }
  }
  return true;
}

function matchesCompoundSelector(node: SimpleNode, selector: string): boolean {
  const parts = selector.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return false;
  if (!matchesSimplePart(node, parts[parts.length - 1])) return false;

  let cursor = node.parent;
  for (let i = parts.length - 2; i >= 0; i--) {
    let matched = false;
    while (cursor) {
      if (matchesSimplePart(cursor, parts[i])) {
        matched = true;
        cursor = cursor.parent;
        break;
      }
      cursor = cursor.parent;
    }
    if (!matched) return false;
  }
  return true;
}

function mockHtmlSelectAll(html: string, selector: string): HtmlElementSnapshot[] {
  const branches = selector.split(",").map((s) => s.trim()).filter(Boolean);
  const roots = parseSimpleDom(html);
  const matched: HtmlElementSnapshot[] = [];

  const visit = (nodes: SimpleNode[]) => {
    for (const node of nodes) {
      if (branches.some((branch) => matchesCompoundSelector(node, branch))) {
        matched.push({
          tag: node.tag,
          text: node.text,
          html: node.innerHtml,
          outerHtml: node.outerHtml,
          attrs: node.attrs,
        });
      }
      visit(node.children);
    }
  };
  visit(roots);
  return matched;
}

let lastFetchedUrl = "";
let customFetchHandler: ((req: HostHttpRequest) => HostHttpResponse) | null = null;

beforeEach(() => {
  lastFetchedUrl = "";
  customFetchHandler = null;
  globalThis.__aperireBridge = {
    async fetch(requestJson: string): Promise<string> {
      const req = JSON.parse(requestJson) as HostHttpRequest;
      lastFetchedUrl = req.url;
      if (customFetchHandler) {
        return JSON.stringify(customFetchHandler(req));
      }
      let body = SAMPLE_LIST_HTML;
      if (req.url.includes("/chapters/")) {
        body = SAMPLE_CHAPTER_HTML;
      } else if (req.url.includes("/works/")) {
        body = SAMPLE_WORK_HTML;
      } else if (req.url.includes("/authors/")) {
        body = SAMPLE_AUTHOR_HTML;
      }
      return JSON.stringify({
        status: 200,
        finalUrl: req.url,
        body,
        headers: {},
      } satisfies HostHttpResponse);
    },
    htmlSelectFirst: (html: string, selector: string) =>
      JSON.stringify(mockHtmlSelectAll(html, selector)[0] ?? null),
    htmlSelectAll: (html: string, selector: string) =>
      JSON.stringify(mockHtmlSelectAll(html, selector)),
    htmlCleanChapter: (html: string) => html.replace(/<script[\s\S]*?<\/script>/gi, "").trim(),
    storageGet: () => null,
    storageSet: () => {},
    log: () => {},
  };
});

describe("Example Source extension", () => {
  test("matches work, chapter, and author URLs", () => {
    expect(plugin.matchUrl("https://example.com/works/w-101")).toEqual({
      type: "work",
      workId: "w-101",
    });
    expect(plugin.matchUrl("https://example.com/works/w-101/chapters/c1")).toEqual({
      type: "episode",
      workId: "w-101",
      chapterId: "c1",
    });
    expect(plugin.matchUrl("https://example.com/authors/author-42")).toEqual({
      type: "author",
      authorId: "author-42",
    });
    expect(plugin.matchUrl("https://other.invalid/works/w-101")).toBeNull();
  });

  test("exposes capabilities and dispatches through __aperireDispatch", async () => {
    const caps = plugin.getCapabilities();
    expect(caps.feeds.map((f) => f.id)).toEqual(["popular", "latest"]);
    expect(caps.supportsSearch).toBe(true);
    expect(caps.auth?.loginUrl).toBe("https://example.com/login");

    const dispatched = await globalThis.__aperireDispatch!(
      "matchUrl",
      JSON.stringify({ url: "https://example.com/works/w-101" }),
    );
    expect(JSON.parse(dispatched)).toEqual({ type: "work", workId: "w-101" });
  });

  test("fetches feeds, search results, and author profile", async () => {
    const feed = await plugin.getFeed({
      feedId: "popular",
      page: 1,
      filters: { select: { period: "daily", genre: "fantasy" } },
    });
    expect(lastFetchedUrl).toBe("https://example.com/rankings/daily?genre=fantasy");
    expect(feed.hasNextPage).toBe(true);
    expect(feed.items[0]).toMatchObject({
      workId: "w-101",
      title: "Lanterns of the North",
      authorName: "Nora Vale",
      coverUrl: "https://example.com/covers/w-101.jpg",
      status: "ongoing",
    });

    await plugin.search({
      query: "lantern",
      page: 2,
      filters: { select: { order: "updated", status: "ongoing" }, text: { tag: "winter" } },
    });
    expect(lastFetchedUrl).toBe(
      "https://example.com/search?q=lantern&order=updated&status=ongoing&tag=winter&page=2",
    );

    const author = await plugin.getAuthor("author-42", 1);
    expect(author.name).toBe("Nora Vale");
    expect(author.bio).toBe("Speculative fiction writer.");
    expect(author.works).toHaveLength(1);
  });

  test("parses work detail, grouped TOC, and cleaned chapter content", async () => {
    const detail = await plugin.getWorkDetail("w-101");
    expect(detail.title).toBe("Lanterns of the North");
    expect(detail.tags).toEqual([{ label: "Journey", filterKey: "tag", filterValue: "Journey" }]);
    expect(detail.extraSections).toEqual([{ title: "Author Note", body: "Updates every Friday." }]);

    const tocPage = await plugin.getToc("w-101", 1);
    expect(tocPage.page).toBe(1);
    expect(tocPage.hasNextPage).toBe(false);
    expect(tocPage.items).toHaveLength(3);
    expect(tocPage.items[0]).toMatchObject({ id: "group:v1", isGroup: true, title: "Volume 1" });
    expect(tocPage.items[1]).toMatchObject({ id: "c1", isGroup: false, wordCount: 2400, requiresAuth: false });
    expect(tocPage.items[2]).toMatchObject({ id: "c2", isGroup: false, requiresAuth: true });

    const chapter = await plugin.getChapterContent("w-101", "c1");
    expect(chapter.title).toBe("Chapter 1: Departure");
    expect(chapter.groupTitle).toBe("Volume 1");
    expect(chapter.bodyHtml).not.toContain("<script>");
    expect(chapter.bodyHtml).toContain("The lantern flickered in the snow.");
    expect(chapter.imageUrls).toEqual(["https://example.com/images/ch1-map.png"]);
    expect(chapter.authorNoteBefore).toBe("Welcome to the story.");
    expect(chapter.authorNoteAfter).toBe("Thanks for reading!");
  });

  test("checks auth status fail-closed and guards user collections", async () => {
    customFetchHandler = () => ({
      status: 200,
      finalUrl: "https://example.com/login",
      body: "<html><body>Login</body></html>",
      headers: {},
    });
    expect(await plugin.checkAuthStatus!()).toEqual({ isLoggedIn: false });
    await expect(plugin.getUserCollection!("bookmarks", 1)).rejects.toThrow("AUTH_REQUIRED");

    customFetchHandler = null;
    expect(await plugin.checkAuthStatus!()).toEqual({
      isLoggedIn: true,
      userId: "reader_1",
      displayName: "Alice",
    });
    const bookmarks = await plugin.getUserCollection!("bookmarks", 1);
    expect(bookmarks.items).toHaveLength(1);
  });
});
