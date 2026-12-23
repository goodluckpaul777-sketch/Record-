ALTER TABLE public.students ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
ALTER TABLE public.students ADD COLUMN IF NOT EXISTS archived_at timestamptz;

ALTER TABLE public.training_sessions ADD COLUMN IF NOT EXISTS topic text NOT NULL DEFAULT '';
ALTER TABLE public.training_sessions ADD COLUMN IF NOT EXISTS notes text NOT NULL DEFAULT '';
ALTER TABLE public.training_sessions ADD COLUMN IF NOT EXISTS resource_url text;
ALTER TABLE public.training_sessions ADD COLUMN IF NOT EXISTS recording_url text;
ALTER TABLE public.training_sessions ADD COLUMN IF NOT EXISTS archived boolean NOT NULL DEFAULT false;
ALTER TABLE public.training_sessions ADD COLUMN IF NOT EXISTS archived_at timestamptz;

CREATE TABLE IF NOT EXISTS public.student_progress_logs (
  id text PRIMARY KEY,
  student_id text NOT NULL REFERENCES public.students(id) ON DELETE CASCADE,
  date text NOT NULL,
  weight text NOT NULL DEFAULT '',
  note text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.student_progress_logs ENABLE ROW LEVEL SECURITY;
GRANT ALL ON TABLE public.student_progress_logs TO service_role;

NOTIFY pgrst, 'reload schema';
