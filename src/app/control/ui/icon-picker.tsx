"use client";

import styles from "./task-list.module.css";

/**
 * Shared emoji icon picker (Notion-style) for tasks and projects.
 * Hosts render their own trigger button + <Menu> wrapper from
 * task-bits; this component is the menu content: a curated grid of
 * work-useful emojis plus a Remove action when an icon is set.
 */

export const ICON_CHOICES: string[] = [
  "📌", "🚀", "🎯", "💡", "🔥", "⭐",
  "📝", "📋", "📅", "📊", "📈", "📣",
  "💻", "🛠️", "⚙️", "🔧", "🧪", "🐛",
  "🎨", "✏️", "🖼️", "📷", "🎬", "🎵",
  "💬", "📧", "📞", "🤝", "👥", "🏢",
  "💰", "🛒", "📦", "🚚", "🌍", "🔍",
  "📚", "🎓", "❤️", "⚡", "🌱", "🏆",
  "🔒", "⏰", "🧭", "🗂️", "✅", "🚧",
];

export function IconPickerMenu({
  value,
  onPick,
}: {
  value: string | null;
  onPick: (icon: string | null) => void;
}) {
  return (
    <div className={styles.iconPicker}>
      <p className={styles.menuLabel}>Icon</p>
      <div className={styles.iconGrid} aria-label="Choose an icon">
        {ICON_CHOICES.map((emoji) => (
          <button
            key={emoji}
            type="button"
            className={`${styles.iconCell} ${emoji === value ? styles.iconCellCurrent : ""}`}
            onClick={() => onPick(emoji)}
            aria-label={`Use icon ${emoji}`}
            aria-pressed={emoji === value}
          >
            {emoji}
          </button>
        ))}
      </div>
      {value && (
        <button
          type="button"
          className={styles.menuItem}
          onClick={() => onPick(null)}
        >
          Remove icon
        </button>
      )}
    </div>
  );
}
