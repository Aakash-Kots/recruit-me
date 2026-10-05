import { type Column, getTableName, type SQL, type Table } from "drizzle-orm";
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
  /** The columns an `onConflictDoNothing` named, or null when it named none. */
  conflictTarget: readonly string[] | null;
  /** Whether the statement ignores a conflicting row instead of failing. */
  isConflictIgnored: boolean;
  /** Whether the chain asked for the written rows back. */
  isReturning: boolean;
  /** How many `withRecordedTransaction` callbacks the query ran inside. */
  transactionDepth: number;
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

// Each recording database's view one transaction deeper, for
// `withRecordedTransaction` to hand its callback.
const nestedDatabases = new WeakMap<object, () => DbOrTransaction>();

// /////////////////////////////////////////////
/* Helpers */
// /////////////////////////////////////////////

function toConflictTarget(target: unknown): readonly string[] | null {
  if (target === undefined) return null;
  const columns = Array.isArray(target) ? target : [target];
  return columns.map((column: Column) => column.name);
}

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
    case "onConflictDoNothing":
      return {
        ...query,
        isConflictIgnored: true,
        conflictTarget: toConflictTarget(
          (first as { target?: unknown } | undefined)?.target,
        ),
      };
    case "returning":
      return { ...query, isReturning: true };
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
  transactionDepth: number,
): RecordedQuery {
  return {
    operation,
    table: table === null ? null : getTableName(table),
    values: [],
    set: null,
    where: null,
    conflictTarget: null,
    isConflictIgnored: false,
    isReturning: false,
    transactionDepth,
  };
}

function toRecordingDatabase(
  record: QueryResponder,
  transactionDepth: number,
): DbOrTransaction {
  const start = (operation: RecordedOperation, table: Table | null) =>
    toChain(startQuery(operation, table, transactionDepth), record);
  const database = {
    execute: () => start(RecordedOperation.Execute, null),
    select: () => start(RecordedOperation.Select, null),
    insert: (table: Table) => start(RecordedOperation.Insert, table),
    update: (table: Table) => start(RecordedOperation.Update, table),
    delete: (table: Table) => start(RecordedOperation.Delete, table),
  } as unknown as DbOrTransaction;
  nestedDatabases.set(database, () =>
    toRecordingDatabase(record, transactionDepth + 1),
  );
  return database;
}

/** A query-builder fake that records every awaited chain and answers it through `respond`. */
export function createRecordingDatabase(
  respond: QueryResponder,
): RecordingDatabase {
  const record = vi.fn(respond);
  return {
    database: toRecordingDatabase(record, 0),
    queries: () => record.mock.calls.map(([query]) => query),
  };
}

/** The bound parameters of a recorded query's where clause, for asserting what it filtered on. */
export function toWhereParams(query: RecordedQuery): unknown[] {
  return query.where === null ? [] : dialect.sqlToQuery(query.where).params;
}

/** The SQL text of a recorded query's where clause, for asserting a filter with no bound parameter. */
export function toWhereSql(query: RecordedQuery): string {
  return query.where === null ? "" : dialect.sqlToQuery(query.where).sql;
}

/** An insert's `returning` rows: every value it was given, stamped with an id. */
export function echoInsertedRows(query: RecordedQuery): unknown[] {
  return query.values.map((value, index) => ({
    id: `${query.table}_${index}`,
    ...value,
  }));
}

/** The recording database with `transaction` running its callback one level deeper in the same fake. */
export function withRecordedTransaction(
  database: DbOrTransaction,
): DbOrTransaction {
  const toNested = nestedDatabases.get(database);
  return {
    ...database,
    transaction: async (
      run: (transaction: DbOrTransaction) => Promise<unknown>,
    ) => run(toNested ? withRecordedTransaction(toNested()) : database),
  } as unknown as DbOrTransaction;
}
