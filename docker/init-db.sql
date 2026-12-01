-- Creates the application role (non-superuser, owns its databases) and
-- the development + test databases.
CREATE ROLE koin_app WITH LOGIN PASSWORD 'koin_dev_password' NOSUPERUSER NOCREATEDB NOCREATEROLE;
CREATE DATABASE koin OWNER koin_app;
CREATE DATABASE koin_test OWNER koin_app;
\connect koin
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;
\connect koin_test
CREATE EXTENSION IF NOT EXISTS pg_trgm;
CREATE EXTENSION IF NOT EXISTS citext;
