-- Copiloto Travel Experience · métricas del link para el cliente (etapa 14)
-- Se pega en Supabase > SQL Editor y se ejecuta una vez. Es seguro volver a correrlo.
-- Requiere haber corrido 06_compartir.sql. No toca tablas existentes.
-- No se guarda IP, ubicación ni huella del dispositivo: solo un número al azar que el
-- navegador del cliente guarda para distinguir dispositivos.

-- 1) Una fila por apertura del link
create table if not exists public.vistas (
  id                uuid primary key default gen_random_uuid(),
  compartido_id     uuid not null references public.compartidos (id) on delete cascade,
  visitante         text not null check (char_length(visitante) between 8 and 64),
  inicio            timestamptz not null default now(),
  segundos_visibles integer not null default 0 check (segundos_visibles between 0 and 3600),
  avisos            integer not null default 0 check (avisos between 0 and 400),
  imprimio          boolean not null default false
);
create index if not exists vistas_compartido_idx on public.vistas (compartido_id);

-- 2) Protección: el asesor ve las aperturas de sus links; nadie escribe directo (solo la función)
alter table public.vistas enable row level security;
drop policy if exists "vistas: ver las de mis links" on public.vistas;
create policy "vistas: ver las de mis links" on public.vistas
  for select to authenticated
  using (exists (
    select 1 from public.compartidos c
    where c.id = compartido_id and c.creado_por = (select auth.uid())
  ));
revoke all on public.vistas from anon;
revoke all on public.vistas from authenticated;
grant select on public.vistas to authenticated;

-- 3) Registro de eventos desde la página del cliente: 'abrir' (devuelve el id de la apertura),
--    'latido' (cada 10 s con la pestaña visible) e 'imprimir'.
--    Topes:
--    · 10 aperturas por dispositivo: pasado el tope no se crea otra fila, el tiempo se suma
--      a la última apertura de ese dispositivo
--    · 1.000 aperturas por link (techo técnico que ningún cliente real alcanza)
--    · los segundos nunca superan el tiempo real transcurrido desde la apertura
--    · máx. 400 avisos por apertura
create or replace function public.registrar_vista(
  p_codigo    text,
  p_visitante text,
  p_evento    text,
  p_vista     uuid default null,
  p_segundos  integer default 0
)
returns uuid
language plpgsql volatile security definer set search_path = ''
as $$
declare
  v_comp uuid;
  v_id   uuid;
begin
  if p_visitante is null or char_length(p_visitante) not between 8 and 64 then return null; end if;

  select c.id into v_comp from public.compartidos c
  where c.codigo = p_codigo and c.revocado_at is null and c.vence_at > now();
  if v_comp is null then return null; end if;

  if p_evento = 'abrir' then
    if (select count(*) from public.vistas where compartido_id = v_comp and visitante = p_visitante) >= 10 then
      select v.id into v_id from public.vistas v
       where v.compartido_id = v_comp and v.visitante = p_visitante
       order by v.inicio desc limit 1;
      return v_id;
    end if;
    if (select count(*) from public.vistas where compartido_id = v_comp) >= 1000 then return null; end if;
    insert into public.vistas (compartido_id, visitante) values (v_comp, p_visitante) returning id into v_id;
    return v_id;

  elsif p_evento = 'latido' then
    update public.vistas v
       set avisos = v.avisos + 1,
           segundos_visibles = greatest(v.segundos_visibles,
             least(coalesce(p_segundos, 0), 3600, extract(epoch from now() - v.inicio)::int + 5))
     where v.id = p_vista and v.compartido_id = v_comp and v.visitante = p_visitante and v.avisos < 400
     returning v.id into v_id;
    return v_id;

  elsif p_evento = 'imprimir' then
    update public.vistas v set imprimio = true
     where v.id = p_vista and v.compartido_id = v_comp and v.visitante = p_visitante
     returning v.id into v_id;
    return v_id;
  end if;

  return null;
end;
$$;

revoke all on function public.registrar_vista(text, text, text, uuid, integer) from public;
grant execute on function public.registrar_vista(text, text, text, uuid, integer) to anon, authenticated;

-- 4) Resumen para el panel del asesor (respeta las reglas de cada usuario)
create or replace view public.resumen_compartidos with (security_invoker = true) as
select
  c.id                                   as compartido_id,
  count(v.id)                            as aperturas,
  count(distinct v.visitante)            as dispositivos,
  max(v.inicio)                          as ultima_vez,
  coalesce(sum(v.segundos_visibles), 0)  as segundos_visibles,
  coalesce(bool_or(v.imprimio), false)   as imprimio
from public.compartidos c
left join public.vistas v on v.compartido_id = c.id
group by c.id;
grant select on public.resumen_compartidos to authenticated;
