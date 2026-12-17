import { Hono } from "hono";
import { bearerAuth } from "hono/bearer-auth";
import { validator } from "hono/validator";
import { object, string, number, boolean, enum as zEnum, coerce } from "zod";

const PAGE_SIZE = 20;
const MAX_AGE = 15;
const BIKE_KINDS = ["міський", "гірський", "електро", "дитячий"];

const Bike = object({
  code: string().min(1),
  kind: zEnum(BIKE_KINDS),
  frame_cm: number().int().min(30).max(65),
  hourly_rate: number().min(20).max(400),
  in_service: boolean(),
  last_service: string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

const Rental = object({
  started_at: string().min(10),
  minutes: number().int().min(1).max(1440),
  amount: number().min(0).max(10000),
});

const ListQuery = object({
  kind: zEnum(BIKE_KINDS),
  limit: coerce.number().int().min(1).max(100).default(PAGE_SIZE),
  offset: coerce.number().int().min(0).default(0),
});

const StatsQuery = object({
  bike_id: string().min(1),
  month: string().regex(/^\d{4}-\d{2}$/),
});

const RentalsQuery = object({
  min_minutes: coerce.number().default(0),
});

const valid = (target, schema) =>
  validator(target, (value, c) => {
    const result = schema.safeParse(value);
    if (!result.success) {
      const issue = result.error.issues[0];
      return c.json({ error: `${issue.path.join(".")}: ${issue.message}` }, 400);
    }
    return result.data;
  });

const app = new Hono();

app.use("*", async (c, next) => {
  await next();
  if (c.req.method === "GET" && c.res.status === 200) {
    c.res.headers.set("cache-control", `max-age=${MAX_AGE}`);
  }
});

app.post(
  "/api/*",
  bearerAuth({
    verifyToken: (token, c) => !!c.env.ADMIN_TOKEN && token === c.env.ADMIN_TOKEN,
  })
);

// Запит 1: доступні (не на обслуговуванні) велосипеди заданого типу, за hourly_rate за зростанням
app.get("/api/bikes", valid("query", ListQuery), async (c) => {
  const q = c.req.valid("query");
  const r = await c.env.DB.prepare(
    `SELECT * FROM bikes WHERE in_service = 0 AND kind = ?
     ORDER BY hourly_rate ASC, id ASC LIMIT ? OFFSET ?`
  )
    .bind(q.kind, q.limit, q.offset)
    .all();
  c.header("x-read-count", String(r.meta.rows_read));
  return c.json({
    items: r.results,
    next_offset: r.results.length === q.limit ? q.offset + q.limit : null,
  });
});

// Запит 2: сума оренд велосипеда за заданий місяць
app.get("/api/bikes/stats", valid("query", StatsQuery), async (c) => {
  const q = c.req.valid("query");
  const row = await c.env.DB.prepare(
    `SELECT COALESCE(SUM(amount), 0) AS total_amount, COUNT(*) AS rentals_count
     FROM rentals
     WHERE bike_id = ? AND started_at >= ? AND started_at < date(? || '-01', '+1 month')`
  )
    .bind(q.bike_id, q.month, q.month)
    .first();
  return c.json(row);
});

const getBike = (c) =>
  c.env.DB.prepare("SELECT * FROM bikes WHERE id = ?")
    .bind(c.req.param("id"))
    .first();

app.get("/api/bikes/:id", async (c) => {
  const bike = await getBike(c);
  return bike ? c.json(bike) : c.json({ error: "велосипеда немає" }, 404);
});

// Запит 3: оренди велосипеда довші за задану кількість хвилин
app.get("/api/bikes/:id/rentals", valid("query", RentalsQuery), async (c) => {
  if (!(await getBike(c))) return c.json({ error: "велосипеда немає" }, 404);
  const r = await c.env.DB.prepare(
    `SELECT * FROM rentals WHERE bike_id = ? AND minutes > ? ORDER BY started_at DESC`
  )
    .bind(c.req.param("id"), c.req.valid("query").min_minutes)
    .all();
  return c.json({ items: r.results });
});

app.post("/api/bikes", valid("json", Bike), async (c) => {
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    `INSERT INTO bikes (code, kind, frame_cm, hourly_rate, in_service, last_service)
     VALUES (?, ?, ?, ?, ?, ?) RETURNING *`
  )
    .bind(b.code, b.kind, b.frame_cm, b.hourly_rate, b.in_service ? 1 : 0, b.last_service)
    .first();
  return c.json(row, 201);
});

app.post("/api/bikes/:id/rentals", valid("json", Rental), async (c) => {
  if (!(await getBike(c))) return c.json({ error: "велосипеда немає" }, 404);
  const b = c.req.valid("json");
  const row = await c.env.DB.prepare(
    `INSERT INTO rentals (bike_id, started_at, minutes, amount)
     VALUES (?, ?, ?, ?) RETURNING *`
  )
    .bind(c.req.param("id"), b.started_at, b.minutes, b.amount)
    .first();
  return c.json(row, 201);
});

app.on(["PUT", "PATCH", "DELETE"], "/api/*", (c) =>
  c.json({ error: "метод не підтримується" }, 405)
);

export default app;