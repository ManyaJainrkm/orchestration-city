/** Where a GitHub username is typed: any public account becomes a city. */
import { useId, useState } from "react";
import { SITE_OWNER, waysTo } from "../ways.ts";
import { loginFrom } from "./rules.ts";

export function NameForm({ label = "See any GitHub account as a city" }: { label?: string }) {
  const id = useId();
  const [typed, setTyped] = useState("");
  const [wrong, setWrong] = useState(false);
  return (
    <form
      className="name-form"
      onSubmit={(e) => {
        e.preventDefault();
        const login = loginFrom(typed);
        setWrong(!login);
        if (!login) return;
        setTyped("");
        location.hash =
          login.toLowerCase() === SITE_OWNER.toLowerCase()
            ? "#/city"
            : waysTo({ login, picked: [] }).plaza;
      }}
    >
      <label htmlFor={id}>{label}</label>
      <span className="name-row">
        <input
          id={id}
          value={typed}
          onChange={(e) => {
            setTyped(e.target.value);
            setWrong(false);
          }}
          placeholder="GitHub username"
          autoComplete="off"
          autoCapitalize="none"
          spellCheck={false}
          aria-invalid={wrong}
          aria-describedby={wrong ? `${id}-wrong` : undefined}
        />
        <button type="submit">Build the city</button>
      </span>
      {wrong && (
        <span id={`${id}-wrong`} role="alert" className="name-wrong">
          Type a GitHub username, such as octocat, or paste the address of a profile.
        </span>
      )}
    </form>
  );
}
