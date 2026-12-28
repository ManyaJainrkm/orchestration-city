/** Where a project's picture comes from, in a sentence: for the gallery and the halls. */
import { longDate } from "../lib.ts";
import type { Picture } from "./pictures.ts";
import type { Found } from "./search.ts";

export function Whence({ found }: { found: Found }) {
  const { kind, from, what, link, copy } = found;
  const start =
    from === "live"
      ? kind === "page"
        ? "The front page of its live site, drawn without running it: "
        : "The picture its live site gives of itself: "
      : kind === "page"
        ? "A web page in this repo, drawn without running it: "
        : kind === "chart"
          ? "A chart from a notebook in this repo: "
          : from === "readme"
            ? "From its README: "
            : "A picture in this repo: ";
  return (
    <>
      {start}
      <a href={link} target="_blank" rel="noreferrer">
        {/^https:/.test(what) ? new URL(what).hostname : what}
        <span className="sr-only"> (new tab)</span>
      </a>
      .
      {!copy &&
        " Its host lets other sites link to it but not paint it, so on the wall there is a painted poster."}
    </>
  );
}

/** The film, the poster or the picture that was found; nothing when there is none. */
export function Origin({ picture: { loop, print, found } }: { picture: Picture }) {
  if (loop) return `Its front page, filmed on ${longDate(loop.filmedOn)}.`;
  if (print) return "The project's own poster.";
  return found && <Whence found={found} />;
}
