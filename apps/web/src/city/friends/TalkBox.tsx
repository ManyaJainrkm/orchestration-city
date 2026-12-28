/**
 * What somebody says, on the cream caption of the storyboard, and the visitor's answers under
 * it: a click, or the keys 1 to 3. When nobody waits for an answer, who could be talked to,
 * where the walk goes, and what is told on the way.
 */
import { useSyncExternalStore } from "react";
import type { Company, Shown } from "./company.ts";

export function TalkBox({ company, onDone }: { company: Company; onDone: () => void }) {
  const { talk, hint, aside } = useSyncExternalStore(company.subscribe, company.shown);
  if (talk)
    return (
      <section className="talk" aria-label={`Talking to ${talk.name}`}>
        <p className="says" aria-live="polite">
          <b className={talk.who}>{talk.name}</b>
          {talk.beat.says}
        </p>
        <button
          type="button"
          className="talk-close"
          onClick={() => {
            company.leave();
            onDone();
          }}
        >
          <kbd>Esc</kbd> Close
        </button>
        <ol>
          {talk.beat.answers.map((a, k) => (
            <li key={a.say}>
              <button
                type="button"
                onClick={() => {
                  company.answer(k);
                  onDone();
                }}
              >
                <kbd>{k + 1}</kbd> {a.say}
              </button>
            </li>
          ))}
        </ol>
      </section>
    );
  return (
    <>
      {aside && (
        <section className="talk-aside" aria-label={`${aside.name} tells you something`}>
          <p aria-live="polite">
            <b className={aside.who}>{aside.name}</b> {aside.says}
          </p>
          <button
            type="button"
            onClick={() => {
              company.ask();
              onDone();
            }}
          >
            <kbd>E</kbd> {aside.asks}
          </button>
          <button
            type="button"
            onClick={() => {
              company.leave();
              onDone();
            }}
          >
            <kbd>Esc</kbd> Close
          </button>
        </section>
      )}
      {hint && <Hint hint={hint} company={company} onDone={onDone} />}
    </>
  );
}

function Hint({
  hint,
  company,
  onDone,
}: {
  hint: NonNullable<Shown["hint"]>;
  company: Company;
  onDone: () => void;
}) {
  return hint.key ? (
    <button
      type="button"
      className="talk-hint"
      onClick={() => {
        company.act();
        onDone();
      }}
    >
      {hint.text} <kbd>E</kbd>
    </button>
  ) : (
    <p className="talk-hint" role="status">
      {hint.text}
    </p>
  );
}
