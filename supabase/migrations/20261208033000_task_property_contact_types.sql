-- Add common Notion-style contact and link property types.
ALTER TABLE public.task_custom_field_definitions
  DROP CONSTRAINT IF EXISTS task_custom_field_definitions_field_type_check;

ALTER TABLE public.task_custom_field_definitions
  ADD CONSTRAINT task_custom_field_definitions_field_type_check
  CHECK (field_type IN (
    'text', 'number', 'date', 'checkbox', 'dropdown', 'url', 'email', 'phone'
  ));
