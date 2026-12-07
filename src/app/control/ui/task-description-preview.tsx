import styles from "./task-list.module.css";

function inlineContent(text: string, keyPrefix: string) {
  const pattern = /(\[[^\]]+\]\(https?:\/\/[^)]+\)|\*\*[^*]+\*\*|_[^_]+_)/g;
  const parts = text.split(pattern);
  return parts.map((part, index) => {
    const key = `${keyPrefix}-${index}`;
    const link = part.match(/^\[([^\]]+)\]\((https?:\/\/[^)]+)\)$/);
    if (link) return <a key={key} href={link[2]} target="_blank" rel="noreferrer">{link[1]}</a>;
    if (part.startsWith("**") && part.endsWith("**")) return <strong key={key}>{part.slice(2, -2)}</strong>;
    if (part.startsWith("_") && part.endsWith("_")) return <em key={key}>{part.slice(1, -1)}</em>;
    return part;
  });
}

export default function TaskDescriptionPreview({ value, onChange }: { value: string; onChange?: (value: string) => void }) {
  if (!value.trim()) return <p className={styles.previewEmpty}>Nothing in the description yet.</p>;
  const lines = value.split(/\r?\n/);
  const blocks = [];
  for (let index = 0; index < lines.length; index += 1) {
    const lineIndex = index;
    const line = lines[index];
    const key = `line-${lineIndex}`;
    if (line.startsWith("```") ) {
      const codeLines: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index].startsWith("```")) {
        codeLines.push(lines[index]);
        index += 1;
      }
      blocks.push(<pre key={key}><code>{codeLines.join("\n")}</code></pre>);
      continue;
    }
    if (!line.trim()) { blocks.push(<div key={key} className={styles.previewSpacer} />); continue; }
    if (/^---+$/.test(line.trim())) { blocks.push(<hr key={key} />); continue; }
    if (line.startsWith("# ")) { blocks.push(<h1 key={key}>{inlineContent(line.slice(2), key)}</h1>); continue; }
    if (line.startsWith("## ")) { blocks.push(<h2 key={key}>{inlineContent(line.slice(3), key)}</h2>); continue; }
    if (line.startsWith("### ")) { blocks.push(<h3 key={key}>{inlineContent(line.slice(4), key)}</h3>); continue; }
    if (line.startsWith("> 💡 ")) { blocks.push(<aside key={key} className={styles.previewCallout}>💡 {inlineContent(line.slice(5), key)}</aside>); continue; }
    if (line.startsWith("> ")) { blocks.push(<blockquote key={key}>{inlineContent(line.slice(2), key)}</blockquote>); continue; }
    const todo = line.match(/^- \[([ xX])\] (.*)$/);
    if (todo) {
      blocks.push(<div key={key} className={styles.previewTodoRow}><button type="button" className={`${styles.previewTodoCheck} ${todo[1].toLowerCase() === "x" ? styles.previewTodoChecked : ""}`} aria-label={todo[1] ? "Mark to-do incomplete" : "Complete to-do"} aria-pressed={todo[1].toLowerCase() === "x"} onClick={() => { if (!onChange) return; const next = [...lines]; next[lineIndex] = `- [${todo[1] ? " " : "x"}] ${todo[2]}`; onChange(next.join("\n")); }}>✓</button><span className={todo[1].toLowerCase() === "x" ? styles.previewTodoDone : ""}>{inlineContent(todo[2], key)}</span></div>);
      continue;
    }
    if (line.startsWith("- ") || /^\d+\. /.test(line)) {
      const ordered = /^\d+\. /.test(line);
      const content = line.replace(/^(?:- |\d+\. )/, "");
      blocks.push(<div key={key} className={styles.previewListRow}><span>{ordered ? line.match(/^\d+/)?.[0] : "•"}</span><div>{inlineContent(content, key)}</div></div>);
      continue;
    }
    blocks.push(<p key={key}>{inlineContent(line, key)}</p>);
  }
  return (
    <div className={styles.descriptionPreview}>
      {blocks}
    </div>
  );
}
