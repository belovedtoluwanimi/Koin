import { getTableName, sql, type Column, type SQL } from "drizzle-orm";

/**
 * Fully-qualified column reference ("table"."column").
 *
 * Drizzle renders bare column names in single-table queries, which makes
 * correlated subqueries ambiguous: inside `(select … from b where "id" = …)`
 * Postgres binds "id" to the INNER table. Always use q() for both sides of a
 * correlated subquery's join condition.
 */
export function q(column: Column): SQL {
  return sql`${sql.identifier(getTableName(column.table))}.${sql.identifier(column.name)}`;
}
