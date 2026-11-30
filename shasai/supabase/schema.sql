-- SHASAI schema. Run in Supabase SQL editor, then run supabase/seed.sql.
create extension if not exists pgcrypto;

create table if not exists categories (
  slug text primary key, name text not null, sort_order int default 0,
  coming_soon boolean default false, active boolean default true,
  default_price int, default_compare_at int);

create table if not exists products (
  id uuid primary key default gen_random_uuid(),
  sku text unique not null, slug text unique not null, name text not null,
  category_slug text references categories(slug),
  description text default '',
  price int not null check (price >= 0), compare_at_price int check (compare_at_price is null or compare_at_price >= price),
  sizes text[] default '{}', colours text[] default '{}',
  track_inventory boolean default false, stock_qty int default 0 check (stock_qty >= 0),
  active boolean default true, featured boolean default false,
  needs_review text[] default '{}', source_file text,
  created_at timestamptz default now(), updated_at timestamptz default now());

create table if not exists product_images (
  id uuid primary key default gen_random_uuid(),
  product_id uuid references products(id) on delete cascade,
  url text not null, sort_order int default 0);

create table if not exists orders (
  id uuid primary key default gen_random_uuid(),
  reference text unique not null, idempotency_key text unique not null,
  customer_name text not null, phone text not null, whatsapp text not null,
  address text not null, city text not null, instructions text,
  subtotal int not null, total int not null,
  payment_status text not null default 'awaiting_payment'
    check (payment_status in ('awaiting_payment','screenshot_received','verified','rejected','refunded')),
  fulfilment_status text not null default 'new'
    check (fulfilment_status in ('new','confirmed','packed','shipped','delivered','cancelled')),
  ip_hash text, created_at timestamptz default now(), updated_at timestamptz default now());
create index if not exists orders_ip_time on orders(ip_hash, created_at);

create table if not exists order_items (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  product_id uuid references products(id), sku text not null, name text not null,
  unit_price int not null, quantity int not null check (quantity between 1 and 20),
  size text, colour text);

create table if not exists order_events (
  id uuid primary key default gen_random_uuid(),
  order_id uuid references orders(id) on delete cascade,
  event text not null, actor text, created_at timestamptz default now());

create table if not exists admins (user_id uuid primary key, email text, created_at timestamptz default now());
create table if not exists activity_log (
  id uuid primary key default gen_random_uuid(), actor text, action text not null,
  entity text, entity_id text, detail jsonb, created_at timestamptz default now());
create table if not exists newsletter (email text primary key, created_at timestamptz default now());

-- Row Level Security: ON everywhere. Only public catalogue reads are allowed for anon.
-- Orders, customers, admins, logs and newsletter have NO policies, so only the server-side
-- service-role key (used by Netlify Functions) can touch them.
alter table categories enable row level security;
alter table products enable row level security;
alter table product_images enable row level security;
alter table orders enable row level security;
alter table order_items enable row level security;
alter table order_events enable row level security;
alter table admins enable row level security;
alter table activity_log enable row level security;
alter table newsletter enable row level security;

drop policy if exists "public read categories" on categories;
create policy "public read categories" on categories for select using (active);
drop policy if exists "public read products" on products;
create policy "public read products" on products for select using (active);
drop policy if exists "public read images" on product_images;
create policy "public read images" on product_images for select
  using (exists (select 1 from products p where p.id = product_id and p.active));

-- Storage bucket for product images (public read, writes only via service role)
insert into storage.buckets (id, name, public) values ('product-images','product-images', true)
  on conflict (id) do nothing;

insert into categories (slug,name,sort_order,coming_soon,default_price,default_compare_at) values
 ('bedding','Bedding',1,false,5999,7500),
 ('nightwear','Women''s Nightwear',2,false,1999,2500),
 ('hoodies','Men''s Hoodies',3,false,2599,3300),
 ('sweatshirts','Men''s Sweatshirts',4,false,1599,2000),
 ('tracksuits','Men''s Tracksuits',5,false,3999,5000),
 ('womens-suits','Women''s Suits',6,true,null,null),
 ('mama-baby','Mama & Baby',7,true,null,null),
 ('hand-embroidery','Hand Embroidery',8,true,null,null),
 ('accessories','Accessories',9,true,null,null)
on conflict (slug) do nothing;
