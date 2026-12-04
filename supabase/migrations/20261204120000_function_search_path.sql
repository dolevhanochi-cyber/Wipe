-- Supabase advisor: function_search_path_mutable.
-- These helpers only use built-in functions, so an empty search_path is enough.
-- pg_catalog is still searched implicitly.

alter function public.username_is_valid(text) set search_path = '';
alter function public.set_updated_at() set search_path = '';
