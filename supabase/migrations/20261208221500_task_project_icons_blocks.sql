-- Notion-style page icons for tasks and projects, plus
-- Notion-style content blocks on tasks (tasks.blocks).
-- Plain columns on existing RLS-covered tables: row policies on
-- tasks/projects already scope by workspace, so no new policies
-- are needed for new columns.

ALTER TABLE public.tasks
  ADD COLUMN IF NOT EXISTS icon TEXT,
  ADD COLUMN IF NOT EXISTS blocks JSONB NOT NULL DEFAULT '[]'::jsonb;

ALTER TABLE public.projects
  ADD COLUMN IF NOT EXISTS icon TEXT;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_icon_length_check'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_icon_length_check
      CHECK (icon IS NULL OR char_length(icon) <= 16);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'tasks_blocks_array_check'
      AND conrelid = 'public.tasks'::regclass
  ) THEN
    ALTER TABLE public.tasks
      ADD CONSTRAINT tasks_blocks_array_check
      CHECK (jsonb_typeof(blocks) = 'array');
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'projects_icon_length_check'
      AND conrelid = 'public.projects'::regclass
  ) THEN
    ALTER TABLE public.projects
      ADD CONSTRAINT projects_icon_length_check
      CHECK (icon IS NULL OR char_length(icon) <= 16);
  END IF;
END;
$$;
