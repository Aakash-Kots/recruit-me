import { getTableName, type SQL, type Table } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { vi } from "vitest";
import type { DbOrTransaction } from "@/server/db/client";

// /////////////////////////////////////////////
/* Enums */
// /////////////////////////////////////////////

/** The kind of statement one awaited query-builder chain sends. */
export enum RecordedOperation {
  Execute = "execute",
  Select = "select",
  Insert = "insert",
  Update = "update",
  Delete = "delete",
}

// /////////////////////////////////////////////
/* Types */
// /////////////////////////////////////////////

/** One round trip the fake saw, with the parts of its chain a test asserts on. */
export type RecordedQuery = {
  operation: RecordedOperation;
  /** The table it reads or writes, or null for a raw `execute`. */
  table: string | null;
  /** The rows an insert was given. */
  values: readonly Record<string, unknown>[];
  /** The columns an update sets. */
  set: Record<string, unknown> | null;
  where: SQL | null;
};

/** Answers one recorded query with the rows its awaited chain resolves to. */
export type QueryResponder = (query: RecordedQuery) => unknown[];

/** A fake database and the queries sent through it, in order. */
export type RecordingDatabase = {
  database: DbOrTransaction;
  queries: () => RecordedQuery[];
};

// /////////////////////////////////////////////
/* Constants */
// /////////////////////////////////////////////

const dialect = new PgDialect();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toNextQuery(
  query: RecordedQuery,
  method: string,
  args: unknown[],
): RecordedQuery {
  const [first] = args;
  switch (method) {
    case "from":
      return { ...query, table: getTableName(first as Table) };
    case "values":
      return {
        ...query,
        values: Array.isArray(first)
          ? (first as Record<string, unknown>[])
          : [first as Record<string, unknown>],
      };
    case "set":
      return { ...query, set: first as Record<string, unknown> };
    case "where":
      return { ...query, where: (first as SQL | undefined) ?? null };
    default:
      return query;
  }
}

// Every builder method returns a new link; awaiting any link records the query
// once and resolves it through the responder.
function toChain(
  query: RecordedQuery,
  record: QueryResponder,
): PromiseLike<unknown[]> {
  return new Proxy({} as PromiseLike<unknown[]>, {
    get: (_target, property) => {
      if (property === "then") {
        return (
          resolve: (rows: unknown[]) => void,
          reject: (error: unknown) => void,
        ) => {
          try {
            resolve(record(query));
          } catch (error) {
            reject(error);
          }
        };
      }
      return (...args: unknown[]) =>
        toChain(toNextQuery(query, String(property), args), record);
    },
  });
}

function startQuery(
  operation: RecordedOperation,
  table: Table | null,
): RecordedQuery {
  return {
    operation,
    table: table === null ? null : getTableName(table),
    values: [],
    set: null,
    where: null,
  };
}

/** A query-builder fake that records every awaited chain and answers it through `respond`. */
export function createRecordingDatabase(respond: QueryResponder): RecordingDatabase {
  const record = vi.fn(respond);
  const database = {
    execute: () =>
      toChain(startQuery(RecordedOperation.Execute, null), record),
    select: () => toChain(startQuery(RecordedOperation.Select, null), record),
    insert: (table: Table) =>
      toChain(startQuery(RecordedOperation.Insert, table), record),
    update: (table: Table) =>
      toChain(startQuery(RecordedOperation.Update, table), record),
    delete: (table: Table) =>
      toChain(startQuery(RecordedOperation.Delete, table), record),
  } as unknown as DbOrTransaction;
  return {
    database,
    queries: () => record.mock.calls.map(([query]) => query),
  };
}

/** The bound parameters of a recorded query's where clause, for asserting what it filtered on. */
export function toWhereParams(query: RecordedQuery): unknown[] {
  return query.where === null ? [] : dialect.sqlToQuery(query.where).params;
}

/** An insert's `returning` rows: every value it was given, stamped with an id. */
export function echoInsertedRows(query: RecordedQuery): unknown[] {
  return query.values.map((value, index) => ({
    id: `${query.table}_${index}`,
    ...value,
  }));
}

/** The recording database with `transaction` running its callback against the same fake. */
export function withRecordedTransaction(database: DbOrTransaction): DbOrTransaction {
  return {
    ...database,
    transaction: async (run: (transaction: DbOrTransaction) => Promise<unknown>) =>
      run(database),
  } as unknown as DbOrTransaction;
}
