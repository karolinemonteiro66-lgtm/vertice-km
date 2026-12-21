-- Execute SOMENTE no projeto Supabase exclusivo da Vértice KM.
create extension if not exists pgcrypto;
create table if not exists public.solicitacoes_vertice (
  id uuid primary key,
  criado_em timestamptz not null default now(),
  dados jsonb not null,
  notificado_em timestamptz,
  status text not null default 'novo'
);
alter table public.solicitacoes_vertice enable row level security;
revoke all on public.solicitacoes_vertice from anon, authenticated;
create table if not exists public.limites_vertice (
  chave text primary key,
  inicio timestamptz not null,
  total int not null default 0
);
alter table public.limites_vertice enable row level security;
revoke all on public.limites_vertice from anon, authenticated;
create or replace function public.vertice_limitar(p_chave text,p_max integer,p_janela integer)
returns boolean language plpgsql security definer set search_path=public as $$
declare v_total integer;
begin
  insert into public.limites_vertice(chave,inicio,total) values(p_chave,now(),1)
  on conflict(chave) do update set
    inicio=case when public.limites_vertice.inicio < now()-make_interval(secs=>p_janela) then now() else public.limites_vertice.inicio end,
    total=case when public.limites_vertice.inicio < now()-make_interval(secs=>p_janela) then 1 else public.limites_vertice.total+1 end
  returning total into v_total;
  return v_total<=p_max;
end $$;
revoke all on function public.vertice_limitar(text,integer,integer) from public,anon,authenticated;
grant execute on function public.vertice_limitar(text,integer,integer) to service_role;
