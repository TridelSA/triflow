-- TriFlow : index pour relire vite « ce qui a changé depuis… » (catchUp, retour sur la page)
-- Sans lui, chaque relecture parcourt toute la table docs (panne du 15.12.2026 : base saturée).
-- À lancer une fois, à la main, dans Supabase › SQL Editor. Sans danger, ne change aucune donnée.
create index if not exists docs_updated_at on public.docs (updated_at);
create index if not exists docs_collection_id on public.docs (collection, id);
analyze public.docs;
