-- Base: extensões e esquema interno.
-- O esquema "app" guarda funções auxiliares. Ele não é exposto pela API.

create schema if not exists extensions;
create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
grant usage on schema app to authenticated, service_role;

-- Normaliza qualquer data para o dia 1 do mês.
create function app.month_of(p_date date) returns date
language sql immutable set search_path = ''
as $$ select date_trunc('month', p_date::timestamp)::date $$;

-- Dia de vencimento dentro do mês. Dia 31 vira 30, 28 ou 29 quando preciso.
create function app.due_date(p_month date, p_day int) returns date
language sql immutable set search_path = ''
as $$
  select least(p_month + (p_day - 1), (p_month + interval '1 month - 1 day')::date)
$$;
