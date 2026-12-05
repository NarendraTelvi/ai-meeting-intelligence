# Supabase database setup

The API uses SQLAlchemy to create `meetings` and `tasks` tables on startup. You do not need to paste a schema manually. Create a Supabase project, copy its PostgreSQL connection string, and add it to the backend as `DATABASE_URL`.

For a public multi-user production product, add Supabase Auth, tenant/workspace membership, and row-level security before allowing different companies to share the same database. This starter uses a server-side database connection and a single shared app password; it is a portfolio MVP, not a production multi-tenant security design.
