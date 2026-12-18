-- CampusDrive (Problem 3) PostgreSQL Schema for Supabase
-- Run this entire script once in Supabase Dashboard -> SQL Editor

create extension if not exists "pgcrypto";

-- 1. Tenants (Clubs & Departments)
create table if not exists tenants (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  invite_code text unique not null,
  created_at timestamptz not null default now()
);

-- 2. Users (Owner or Member of a Tenant)
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  email text unique not null,
  password_hash text not null,
  role text not null check (role in ('owner', 'member')),
  created_at timestamptz not null default now()
);

-- 3. Logical Files (Unique per tenant + filename)
create table if not exists files (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  name text not null,
  extension text not null,
  mime_type text not null,
  current_version_id uuid,
  created_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (tenant_id, name)
);

-- 4. File Versions (Up to MAX_VERSIONS=3 kept per file)
create table if not exists file_versions (
  id uuid primary key default gen_random_uuid(),
  file_id uuid not null references files(id) on delete cascade,
  tenant_id uuid not null references tenants(id) on delete cascade,
  version_number integer not null,
  storage_path text not null,
  size_bytes bigint not null,
  content_hash text not null,
  uploaded_by uuid references users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (file_id, version_number)
);

-- 5. Expiring Share Links
create table if not exists share_links (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  file_id uuid not null references files(id) on delete cascade,
  token text unique not null,
  created_by uuid references users(id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

-- 6. Activity Logs (Upload, Download, Share, Restore, Delete + usage snapshot)
create table if not exists activity_logs (
  id uuid primary key default gen_random_uuid(),
  tenant_id uuid not null references tenants(id) on delete cascade,
  user_id uuid references users(id) on delete set null,
  user_name text not null,
  action text not null check (action in ('upload', 'download', 'share', 'restore', 'delete')),
  file_name text not null,
  details text,
  used_bytes_after bigint not null default 0,
  created_at timestamptz not null default now()
);

-- Helpful indexes for fast queries and tenant isolation
create index if not exists idx_users_tenant on users(tenant_id);
create index if not exists idx_files_tenant on files(tenant_id);
create index if not exists idx_versions_file on file_versions(file_id);
create index if not exists idx_versions_tenant_hash on file_versions(tenant_id, content_hash);
create index if not exists idx_share_token on share_links(token);
create index if not exists idx_logs_tenant_time on activity_logs(tenant_id, created_at desc);

-- 7. Security & Permissions: enable RLS (blocks anon/public direct access) and grant full access to service_role (backend)
alter table tenants enable row level security;
alter table users enable row level security;
alter table files enable row level security;
alter table file_versions enable row level security;
alter table share_links enable row level security;
alter table activity_logs enable row level security;

grant usage on schema public to service_role;
grant all on all tables in schema public to service_role;
grant all on all routines in schema public to service_role;
grant all on all sequences in schema public to service_role;
alter default privileges for role postgres in schema public grant all on tables to service_role;

