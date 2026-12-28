/**
 * Jupyter notebooks read as Python (D49). A notebook is JSON, normally written with one line
 * of code per line of the file. Each line of code keeps its own line number, and every other
 * line (outputs, pictures, text) becomes blank, so a permalink still lands on the code.
 */

export const isNotebook = (path: string) => /\.ipynb$/i.test(path);

/** The code cells as Python, line for line, or null when the file is not laid out that way. */
export function notebookCode(json: string): string | null {
  const out: string[] = [];
  let code = false; // inside a code cell
  let source = false; // inside its source list
  let found = false;
  for (const raw of json.split("\n")) {
    const line = raw.trim();
    let text = "";
    const type = /^"cell_type": *"(\w+)"/.exec(line);
    if (type) code = type[1] === "code";
    else if (/^"source": *\[$/.test(line)) source = code;
    else if (source && /^\],?$/.test(line)) source = false;
    else if (source) {
      const value = parsed(line.replace(/,$/, ""));
      if (value === null) return null;
      text = python(value.replace(/\r?\n$/, ""));
      found = true;
    }
    out.push(text);
  }
  return found ? out.join("\n") : null;
}

function parsed(text: string): string | null {
  try {
    const value: unknown = JSON.parse(text);
    return typeof value === "string" && !value.slice(0, -1).includes("\n") ? value : null;
  } catch {
    return null;
  }
}

/** Notebook commands (`%matplotlib inline`, `!pip install x`, `help?`) are not Python. */
const python = (line: string) => (/^\s*[%!?]|\?\s*$/.test(line) ? "" : line);
