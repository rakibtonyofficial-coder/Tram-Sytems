import Image from "next/image";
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
    const image = line.match(/^!\[([^\]]*)\]\((https:\/\/[^)]+)\)$/);
    if (image) { blocks.push(<figure key={key} className={styles.previewImage}><Image src={image[2]} alt={image[1] || "Task attachment"} width={1200} height={800} unoptimized /><figcaption>{image[1]}</figcaption></figure>); continue; }
    const toggle = line.match(/^> \[!toggle\] (.*)$/);
    if (toggle) {
      const details: string[] = [];
      while (index + 1 < lines.length && lines[index + 1].startsWith("> ")) {
        index += 1;
        details.push(lines[index].slice(2));
      }
      blocks.push(<details key={key} className={styles.previewToggle}><summary>{inlineContent(toggle[1], key)}</summary>{details.map((detail, detailIndex) => <p key={`${key}-detail-${detailIndex}`}>{inlineContent(detail, key)}</p>)}</details>);
      continue;
    }
    if (line.trim().startsWith("|") && index + 1 < lines.length && /^\|?\s*:?-{3,}/.test(lines[index + 1].trim())) {
      const rows = [line];
      while (index + 1 < lines.length && lines[index + 1].trim().startsWith("|")) { index += 1; rows.push(lines[index]); }
      const cells = (row: string) => row.replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
      const headers = cells(rows[0]);
      blocks.push(<div key={key} className={styles.previewTableWrap}><table className={styles.previewTable}><thead><tr>{headers.map((header, cellIndex) => <th key={`${key}-h-${cellIndex}`}>{inlineContent(header, key)}</th>)}</tr></thead><tbody>{rows.slice(2).map((row, rowIndex) => <tr key={`${key}-r-${rowIndex}`}>{cells(row).map((cell, cellIndex) => <td key={`${key}-${rowIndex}-${cellIndex}`}>{inlineContent(cell, key)}</td>)}</tr>)}</tbody></table></div>);
      continue;
    }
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
