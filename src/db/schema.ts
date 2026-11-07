import {
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from "drizzle-orm/pg-core";

// A benchmark run: one prompt applied to many files across several models.
export const runs = pgTable("runs", {
  id: serial("id").primaryKey(),
  name: text("name").notNull(),
  prompt: text("prompt").notNull(),
  // Selected "provider:model" ids, in column order.
  models: jsonb("models").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true })
    .notNull()
    .defaultNow(),
});

// One file in the dataset. `data` holds base64 (image/pdf) or extracted text.
export const items = pgTable("items", {
  id: serial("id").primaryKey(),
  runId: integer("run_id")
    .notNull()
    .references(() => runs.id, { onDelete: "cascade" }),
  filename: text("filename").notNull(),
  mime: text("mime").notNull(),
  kind: text("kind").notNull(), // image | pdf | docx | text
  size: integer("size").notNull(),
  data: text("data").notNull(),
});

// One model's response for one file.
export const cells = pgTable(
  "cells",
  {
    id: serial("id").primaryKey(),
    runId: integer("run_id")
      .notNull()
      .references(() => runs.id, { onDelete: "cascade" }),
    itemId: integer("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "cascade" }),
    model: text("model").notNull(), // "provider:model-id"
    status: text("status").notNull().default("pending"), // ok | error
    output: text("output"),
    inputTokens: integer("input_tokens"),
    outputTokens: integer("output_tokens"),
    latencyMs: integer("latency_ms"),
    error: text("error"),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (t) => [uniqueIndex("cells_run_item_model_uq").on(t.runId, t.itemId, t.model)],
);
