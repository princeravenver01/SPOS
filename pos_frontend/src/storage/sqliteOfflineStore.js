export const POS_SQLITE_DATABASE = 'silingan_pos_local';
export const POS_SQLITE_VERSION = 1;

export const SQLITE_DURABILITY_PRAGMAS = `
PRAGMA journal_mode = WAL;
PRAGMA synchronous = FULL;
PRAGMA busy_timeout = 5000;
PRAGMA foreign_keys = ON;
`;

export const SQLITE_SCHEMA = `

CREATE TABLE IF NOT EXISTS offline_order_queue (
  client_order_uuid TEXT PRIMARY KEY NOT NULL,
  payload_json TEXT NOT NULL,
  offline_created_at TEXT NOT NULL,
  sync_attempts INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_offline_order_queue_created
  ON offline_order_queue (offline_created_at);

CREATE TABLE IF NOT EXISTS offline_entity_cache (
  key TEXT PRIMARY KEY NOT NULL,
  data_json TEXT NOT NULL,
  cached_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_orders (
  client_order_uuid TEXT PRIMARY KEY NOT NULL,
  server_order_id INTEGER,
  status TEXT NOT NULL DEFAULT 'pending_sync',
  total_amount REAL NOT NULL DEFAULT 0,
  payload_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  synced_at TEXT
);

CREATE TABLE IF NOT EXISTS sync_metadata (
  key TEXT PRIMARY KEY NOT NULL,
  value TEXT,
  updated_at TEXT NOT NULL
);
`;

function parseJson(value, fallback = null) {
  try {
    return JSON.parse(value);
  } catch {
    return fallback;
  }
}

export function createSqliteOfflineStore({ openDatabase, now = () => new Date().toISOString() }) {
  if (typeof openDatabase !== 'function') {
    throw new TypeError('openDatabase must be a function');
  }

  let databasePromise = null;

  async function getDatabase() {
    if (!databasePromise) {
      databasePromise = (async () => {
        const database = await openDatabase();
        // PRAGMA durability settings must run outside the schema transaction.
        await database.execute(SQLITE_DURABILITY_PRAGMAS, false);
        await database.execute(SQLITE_SCHEMA);
        return database;
      })().catch((error) => {
        databasePromise = null;
        throw error;
      });
    }
    return databasePromise;
  }

  return {
    kind: 'sqlite',

    async initialize() {
      await getDatabase();
    },

    async putOrder(order) {
      if (!order?.client_order_uuid) {
        throw new Error('client_order_uuid is required for an offline order');
      }
      const database = await getDatabase();
      const createdAt = order.offline_created_at || now();
      await database.run(
        `INSERT INTO offline_order_queue
          (client_order_uuid, payload_json, offline_created_at, sync_attempts, updated_at)
         VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(client_order_uuid) DO UPDATE SET
          payload_json = excluded.payload_json,
          offline_created_at = excluded.offline_created_at,
          sync_attempts = excluded.sync_attempts,
          updated_at = excluded.updated_at`,
        [
          order.client_order_uuid,
          JSON.stringify({ ...order, offline_created_at: createdAt }),
          createdAt,
          Number(order.sync_attempts || 0),
          now(),
        ]
      );
    },

    async listOrders() {
      const database = await getDatabase();
      const result = await database.query(
        'SELECT payload_json FROM offline_order_queue ORDER BY offline_created_at ASC'
      );
      return (result.values || [])
        .map((row) => parseJson(row.payload_json))
        .filter(Boolean);
    },

    async removeOrder(clientUuid) {
      const database = await getDatabase();
      await database.run(
        'DELETE FROM offline_order_queue WHERE client_order_uuid = ?',
        [clientUuid]
      );
    },

    async putEntity(key, data) {
      const database = await getDatabase();
      await database.run(
        `INSERT INTO offline_entity_cache (key, data_json, cached_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
          data_json = excluded.data_json,
          cached_at = excluded.cached_at`,
        [key, JSON.stringify(data), now()]
      );
    },

    async getEntity(key) {
      const database = await getDatabase();
      const result = await database.query(
        'SELECT data_json FROM offline_entity_cache WHERE key = ? LIMIT 1',
        [key]
      );
      const row = result.values?.[0];
      return row ? parseJson(row.data_json) : null;
    },

    async setMetadata(key, value) {
      const database = await getDatabase();
      await database.run(
        `INSERT INTO sync_metadata (key, value, updated_at)
         VALUES (?, ?, ?)
         ON CONFLICT(key) DO UPDATE SET
          value = excluded.value,
          updated_at = excluded.updated_at`,
        [key, value == null ? null : String(value), now()]
      );
    },

    async getMetadata(key) {
      const database = await getDatabase();
      const result = await database.query(
        'SELECT value FROM sync_metadata WHERE key = ? LIMIT 1',
        [key]
      );
      return result.values?.[0]?.value ?? null;
    },
  };
}

export async function openNativePosDatabase() {
  const [{ Capacitor }, { CapacitorSQLite, SQLiteConnection }] = await Promise.all([
    import('@capacitor/core'),
    import('@capacitor-community/sqlite'),
  ]);

  if (!Capacitor.isNativePlatform()) {
    throw new Error('Native SQLite is only available inside the installed POS app');
  }

  const sqlite = new SQLiteConnection(CapacitorSQLite);
  await sqlite.checkConnectionsConsistency();
  const existing = await sqlite.isConnection(POS_SQLITE_DATABASE, false);
  const database = existing.result
    ? await sqlite.retrieveConnection(POS_SQLITE_DATABASE, false)
    : await sqlite.createConnection(
        POS_SQLITE_DATABASE,
        false,
        'no-encryption',
        POS_SQLITE_VERSION,
        false
      );

  const consistency = await database.isDBOpen();
  if (!consistency.result) await database.open();
  return database;
}

export function createNativeSqliteOfflineStore(options = {}) {
  return createSqliteOfflineStore({
    ...options,
    openDatabase: options.openDatabase || openNativePosDatabase,
  });
}
