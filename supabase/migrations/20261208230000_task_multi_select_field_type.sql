-- Add the Notion-style Multi-select property type for task custom fields.
-- Values are stored as a JSON array of option strings in
-- tasks.custom_field_values, keyed by the field definition id.
ALTER TABLE public.task_custom_field_definitions
  DROP CONSTRAINT IF EXISTS task_custom_field_definitions_field_type_check;

ALTER TABLE public.task_custom_field_definitions
  ADD CONSTRAINT task_custom_field_definitions_field_type_check
  CHECK (field_type IN (
    'text', 'number', 'date', 'checkbox', 'dropdown', 'url', 'email', 'phone',
    'multi_select'
  ));
