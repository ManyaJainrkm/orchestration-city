/**
 * The concert programme a seated visitor reads while the orchestra plays: the repo's README,
 * its files, and the code of whatever function is being played, turning its own pages.
 * Everything shown is the repo's text at the analyzed commit, drawn as text only.
 */
import { lettersOf, noteOf } from "@orchestration-city/compiler";
import type { RepoCard, RepoFiles } from "@orchestration-city/schema";
import { type KeyboardEvent, useEffect, useMemo, useRef, useState } from "react";
import type { FilesOf } from "../data.ts";
import { fileUrl, plural, rawUrl, repoUrl } from "../lib.ts";
import type { Playing } from "../sound/explain.ts";
import { type Folder, KINDS, type Leaf, tallyOf, treeOf } from "./files.ts";
import { type Block, blocks, type Inline } from "./markdown.ts";
import { linksFrom, type Page, readme, source } from "./pages.ts";
import { Project } from "./Project.tsx";
import type { Section } from "./sections.ts";

const TABS = [
  ["readme", "README"],
  ["project", "Project"],
  ["now", "Playing now"],
  ["files", "Files"],
] as const;
export type Tab = (typeof TABS)[number][0];

/** The last page opened, so the next hall opens at the same one. */
let lastTab: Tab = "readme";

/** A page once it has come, or null while it is on its way. */
function usePage(key: string | null, load: () => Promise<Page>): Page | null {
  const [found, setFound] = useState<{ key: string; page: Page } | null>(null);
  useEffect(() => {
    if (key === null) return;
    let gone = false;
    void load().then((page) => {
      if (!gone) setFound({ key, page });
    });
    return () => {
      gone = true;
    };
    // `key` stands for what `load` loads.
  }, [key]);
  return found?.key === key ? found.page : null;
}

// ---------------------------------------------------------------- the README

function Words({ parts }: { parts: readonly Inline[] }) {
  return parts.map((p, i) => {
    switch (p.kind) {
      case "text":
        return p.text;
      case "code":
        return <code key={i}>{p.text}</code>;
      case "strong":
        return (
          <strong key={i}>
            <Words parts={p.children} />
          </strong>
        );
      case "em":
        return (
          <em key={i}>
            <Words parts={p.children} />
          </em>
        );
      case "link":
        return (
          <a key={i} href={p.href} target="_blank" rel="noreferrer nofollow">
            <Words parts={p.children} />
          </a>
        );
      case "picture":
        return p.alt ? (
          <span key={i} className="picture">
            [picture: {p.alt}]
          </span>
        ) : null;
    }
  });
}

function Piece({ block: b }: { block: Block }) {
  switch (b.kind) {
    case "heading": {
      // The hall's own headings come first, so a README's title is a third-level one here.
      const Tag = b.level === 1 ? "h3" : b.level === 2 ? "h4" : "h5";
      return (
        <Tag>
          <Words parts={b.children} />
        </Tag>
      );
    }
    case "para":
      return (
        <p>
          <Words parts={b.children} />
        </p>
      );
    case "quote":
      return (
        <blockquote>
          <Words parts={b.children} />
        </blockquote>
      );
    case "code":
      return <pre tabIndex={0}>{b.text}</pre>;
    case "rule":
      return <hr />;
    case "list": {
      const Tag = b.ordered ? "ol" : "ul";
      return (
        <Tag>
          {b.items.map((it, i) => (
            <li key={i} style={{ marginLeft: `${String(it.depth)}rem` }}>
              <Words parts={it.children} />
            </li>
          ))}
        </Tag>
      );
    }
    case "table":
      return (
        <div className="table" tabIndex={0} role="group" aria-label="Table">
          <table>
            <thead>
              <tr>
                {b.head.map((c, i) => (
                  <th key={i}>
                    <Words parts={c} />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {b.rows.map((row, i) => (
                <tr key={i}>
                  {row.map((c, k) => (
                    <td key={k}>
                      <Words parts={c} />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
  }
}

function Readme({ repo }: { repo: RepoCard }) {
  const page = usePage(`${repo.owner}/${repo.name}`, () => readme(repo));
  const text = page?.kind === "text" ? page.text : null;
  const parts = useMemo(() => (text === null ? [] : blocks(text, linksFrom(repo))), [text, repo]);
  if (!page) return <p aria-busy="true">Opening the README...</p>;
  if (page.kind !== "text")
    return (
      <>
        {repo.summary && <p>{repo.summary}</p>}
        <Sorry page={page} what="README" href={repoUrl(repo)} />
      </>
    );
  return (
    <div className="readme">
      {parts.map((b, i) => (
        <Piece key={i} block={b} />
      ))}
      <p className="source">
        <a href={fileUrl(repo, page.path)} target="_blank" rel="noreferrer">
          {page.path} on GitHub<span className="sr-only"> (new tab)</span>
        </a>
        , with its pictures.
      </p>
    </div>
  );
}

/** Why a page cannot be shown, and where to read it instead. */
function Sorry({ page, what, href }: { page: Page; what: string; href: string }) {
  return (
    <p>
      {page.kind === "missing"
        ? `This repo has no ${what} at this commit.`
        : page.kind === "long"
          ? `This ${what} is too long to show here.`
          : page.kind === "binary"
            ? `This ${what} is not text, so it cannot be read here.`
            : `The ${what} could not be fetched from GitHub just now.`}{" "}
      <a href={href} target="_blank" rel="noreferrer">
        Open it on GitHub<span className="sr-only"> (new tab)</span>
      </a>
    </p>
  );
}

// ---------------------------------------------------------------- code

interface Lines {
  start: number;
  end: number;
}

/** Lines of a file shown before and after the function, and the most shown at once. */
const AROUND = 4;
const AT_MOST = 220;
/** A whole file is shown up to here; the rest is on GitHub. */
const WHOLE = 1500;

/** A file, or the part of it round a function, with its real line numbers. */
function Code({ repo, path, lines }: { repo: RepoCard; path: string; lines: Lines | null }) {
  const page = usePage(`${repo.commit}:${path}`, () => source(repo, path));
  const box = useRef<HTMLPreElement>(null);
  useEffect(() => {
    box.current?.scrollTo(0, 0);
  }, [path, lines]);
  if (!page) return <p aria-busy="true">Turning the page...</p>;
  if (page.kind !== "text") return <Sorry page={page} what="file" href={fileUrl(repo, path)} />;
  const all = page.text.replace(/\n$/, "").split("\n");
  const from = lines ? Math.max(1, lines.start - AROUND) : 1;
  const last = lines ? Math.min(lines.end + AROUND, from + AT_MOST) : WHOLE;
  const to = Math.min(all.length, last);
  return (
    <>
      <pre ref={box} className="source-code" tabIndex={0} aria-label={path}>
        {all.slice(from - 1, to).map((line, i) => {
          const n = from + i;
          const own = lines !== null && n >= lines.start && n <= lines.end;
          return (
            <span key={n} className={own ? "own" : undefined}>
              <span className="n" aria-hidden="true">
                {n}
              </span>
              {line || " "}
              {"\n"}
            </span>
          );
        })}
      </pre>
      {(lines ? lines.end > to : all.length > to) && (
        <p className="source">
          The rest is{" "}
          <a href={fileUrl(repo, path)} target="_blank" rel="noreferrer">
            on GitHub<span className="sr-only"> (new tab)</span>
          </a>
          .
        </p>
      )}
    </>
  );
}

/** How a name becomes its tune: each letter over its note. */
function Spelled({ letters }: { letters: string }) {
  return (
    <span className="spelled" aria-hidden="true">
      {[...letters.slice(0, 12)].map((l, i) => (
        <span key={i}>
          {l}
          <b>{"ABCDEFG"[noteOf(l)]}</b>
        </span>
      ))}
    </span>
  );
}

function Now({ repo, lead }: { repo: RepoCard; lead: Playing | null }) {
  const lines = useMemo(
    () => new Map(repo.evidence.map((e) => [e.symbol, e.lines] as const)),
    [repo],
  );
  // Between two functions, and while the theme plays, the last page stays open.
  const [shown, setShown] = useState(lead?.symbol ? lead : null);
  if (lead?.symbol && lead !== shown) setShown(lead);
  if (!shown?.symbol || shown.path === null)
    return (
      <p>
        {lead
          ? "The opening tune spells the name of the repo. The code follows."
          : "When the orchestra plays, the code of each function opens here as its tune begins."}
      </p>
    );
  const at = lines.get(shown.symbol) ?? null;
  return (
    <>
      <h3 className="playing-now">
        {shown.name} <Spelled letters={lettersOf(shown.symbol)} />
      </h3>
      <p className="source">
        <a href={fileUrl(repo, shown.path)} target="_blank" rel="noreferrer">
          {shown.path}
          {at && `, lines ${String(at.start)} to ${String(at.end)}`}
          <span className="sr-only"> on GitHub (new tab)</span>
        </a>
      </p>
      {shown.turn && <p>{shown.turn}</p>}
      <Code repo={repo} path={shown.path} lines={at} />
    </>
  );
}

/** A repo with fewer files than this shows them all at once; a larger one shows its folders. */
const OPEN_UP_TO = 40;

function Tree({
  folder,
  open,
  note,
  onPick,
}: {
  folder: Folder;
  open: boolean;
  note: (leaf: Leaf) => string;
  onPick: (leaf: Leaf) => void;
}) {
  return (
    <>
      {folder.folders.map((f) => (
        <Branch key={f.path} folder={f} open={open} note={note} onPick={onPick} />
      ))}
      <ul className="leaves">
        {folder.files.map((f) => (
          <li key={f.path} className={f.kind === "plays" ? "plays" : undefined}>
            <button type="button" onClick={() => onPick(f)}>
              {f.name}
            </button>
            <span className="reach">{note(f)}</span>
          </li>
        ))}
      </ul>
    </>
  );
}

/** One folder. What is in it is only drawn once it is opened: a repo can hold thousands. */
function Branch({ folder, open: first, ...rest }: Parameters<typeof Tree>[0]) {
  const [open, setOpen] = useState(first);
  return (
    <details open={open} onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>
        {folder.name}/{" "}
        <span>
          {folder.count}
          {folder.plays > 0 && `, ${String(folder.plays)} played`}
        </span>
      </summary>
      {open && <Tree folder={folder} open={first} {...rest} />}
    </details>
  );
}

/** Every file of the repo, in its folders: what it is, and whether the orchestra plays it. */
function Files({
  repo,
  sections,
  filesOf,
}: {
  repo: RepoCard;
  sections: readonly Section[];
  filesOf: FilesOf;
}) {
  const [leaf, setLeaf] = useState<Leaf | null>(null);
  const [list, setList] = useState<RepoFiles | null>(null);
  useEffect(() => {
    let gone = false;
    void filesOf(repo).then((found) => {
      // Older data has no list: then at least the files that play are known.
      const plays = repo.files.map((f): [string, "plays"] => [f.path, "plays"]);
      if (!gone) setList(found ?? { siteVersion: 1, files: plays, more: 0 });
    });
    return () => {
      gone = true;
    };
  }, [repo, filesOf]);
  const tree = useMemo(() => (list ? treeOf(list.files) : null), [list]);
  const played = useMemo(
    () =>
      new Map(sections.flatMap((s) => s.files.map((f) => [f.path, { n: f.total, by: s.part }]))),
    [sections],
  );
  if (leaf)
    return (
      <>
        <p className="source">
          <button type="button" onClick={() => setLeaf(null)}>
            All files
          </button>{" "}
          {leaf.path}
        </p>
        {leaf.kind === "picture" ? (
          <img className="shown" src={rawUrl(repo, repo.commit, leaf.path)} alt={leaf.path} />
        ) : (
          <Code repo={repo} path={leaf.path} lines={null} />
        )}
      </>
    );
  if (!list || !tree) return <p aria-busy="true">Fetching the list of files...</p>;
  const all = list.files.length + list.more;
  const plays = tree.plays;
  return (
    <>
      <p>
        {`${plural(all, "file")} in this repo. `}
        {plays === all
          ? "The orchestra plays them all."
          : `The orchestra plays the functions in ${String(plays)} of them. The others have no functions to play, or hold code the project did not write.`}
      </p>
      <ul className="tally">
        {tallyOf(list.files).map(([kind, n]) => (
          <li key={kind} className={kind === "plays" ? "plays" : undefined}>
            <b>{n}</b> {KINDS[kind][n === 1 ? 0 : 1]}
          </li>
        ))}
      </ul>
      <Tree
        folder={tree}
        open={all <= OPEN_UP_TO}
        onPick={setLeaf}
        note={(f) => {
          const by = played.get(f.path);
          return by ? `${plural(by.n, "function")}, ${by.by.toLowerCase()}` : KINDS[f.kind][0];
        }}
      />
      {list.more > 0 && (
        <p className="source">
          {plural(list.more, "more file")} deep in its folders:{" "}
          <a href={repoUrl(repo)} target="_blank" rel="noreferrer">
            see them on GitHub<span className="sr-only"> (new tab)</span>
          </a>
          .
        </p>
      )}
    </>
  );
}

// ---------------------------------------------------------------- the programme itself

export function Book({
  repo,
  sections,
  lead,
  filesOf,
  onClose,
}: {
  repo: RepoCard;
  sections: readonly Section[];
  lead: Playing | null;
  filesOf: FilesOf;
  onClose: () => void;
}) {
  const [tab, setTab] = useState<Tab>(lastTab);
  const tabs = useRef<HTMLDivElement>(null);
  const turn = (to: Tab) => {
    lastTab = to;
    setTab(to);
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const by = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (by === 0) return;
    e.preventDefault();
    const at = TABS.findIndex(([t]) => t === tab);
    const next = TABS[(at + by + TABS.length) % TABS.length];
    if (!next) return;
    turn(next[0]);
    tabs.current?.querySelector<HTMLElement>(`[data-tab="${next[0]}"]`)?.focus();
  };
  return (
    <section className="book" aria-label={`Programme of ${repo.name}`}>
      <div className="book-head">
        <div ref={tabs} role="tablist" aria-label="Pages" onKeyDown={onKeyDown}>
          {TABS.map(([t, name]) => (
            <button
              key={t}
              type="button"
              role="tab"
              id={`book-tab-${t}`}
              data-tab={t}
              aria-selected={t === tab}
              aria-controls="book-page"
              tabIndex={t === tab ? 0 : -1}
              onClick={() => turn(t)}
            >
              {name}
            </button>
          ))}
        </div>
        <button type="button" className="shut" onClick={onClose}>
          Just watch <kbd>Esc</kbd>
        </button>
      </div>
      <div
        key={tab}
        id="book-page"
        className="book-page"
        role="tabpanel"
        aria-labelledby={`book-tab-${tab}`}
        tabIndex={-1}
      >
        {tab === "readme" && <Readme repo={repo} />}
        {tab === "project" && <Project repo={repo} sections={sections} />}
        {tab === "now" && <Now repo={repo} lead={lead} />}
        {tab === "files" && <Files repo={repo} sections={sections} filesOf={filesOf} />}
      </div>
    </section>
  );
}
