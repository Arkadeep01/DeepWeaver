from .connection import get_connection


# Initial schema for DeepWeaver's persistent chat history.
SCHEMA = (
    """
    CREATE TABLE IF NOT EXISTS conversations (
        id TEXT PRIMARY KEY NOT NULL,
        user_id TEXT NOT NULL,
        title TEXT NOT NULL DEFAULT 'New conversation',
        scope TEXT NOT NULL DEFAULT '{}',
        memory_enabled INTEGER NOT NULL DEFAULT 1
            CHECK (memory_enabled IN (0, 1)),
        memory_window INTEGER DEFAULT 10
            CHECK (memory_window IS NULL OR memory_window > 0),
        memory_scope TEXT NOT NULL DEFAULT 'thread'
            CHECK (memory_scope = 'thread'),
        summarize_history INTEGER NOT NULL DEFAULT 0
            CHECK (summarize_history IN (0, 1)),
        memory_summary TEXT,
        summary_through_sequence INTEGER
            CHECK (summary_through_sequence IS NULL OR summary_through_sequence > 0),
        is_archived INTEGER NOT NULL DEFAULT 0
            CHECK (is_archived IN (0, 1)),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS messages (
        id TEXT PRIMARY KEY NOT NULL,
        conversation_id TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
        content TEXT NOT NULL DEFAULT '',
        sequence INTEGER NOT NULL CHECK (sequence > 0),
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'streaming', 'completed',
                              'failed', 'interrupted')),
        metadata TEXT NOT NULL DEFAULT '{}',
        request_id TEXT NOT NULL,
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,

        FOREIGN KEY (conversation_id)
            REFERENCES conversations(id) ON DELETE CASCADE,
        UNIQUE (conversation_id, sequence),
        UNIQUE (conversation_id, request_id, role)
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS research_runs (
        id TEXT PRIMARY KEY NOT NULL,
        message_id TEXT NOT NULL,
        topic TEXT NOT NULL,
        search_results TEXT,
        scraped_content TEXT,
        report TEXT,
        feedback TEXT,
        status TEXT NOT NULL DEFAULT 'pending'
            CHECK (status IN ('pending', 'running', 'completed',
                              'failed', 'interrupted')),
        created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
        completed_at TEXT,

        FOREIGN KEY (message_id)
            REFERENCES messages(id) ON DELETE CASCADE
    )
    """,
    """
    CREATE TABLE IF NOT EXISTS api_tokens (
        id TEXT PRIMARY KEY NOT NULL,
        owner_id TEXT NOT NULL UNIQUE,
        token_hash TEXT NOT NULL UNIQUE,
        created_at TEXT NOT NULL,
        last_used_at TEXT,
        is_active INTEGER NOT NULL DEFAULT 1
            CHECK (is_active IN (0, 1))
    )
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_conversations_owner_activity
    ON conversations(user_id, is_archived, updated_at DESC, id)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_research_runs_message
    ON research_runs(message_id, created_at DESC)
    """,
    """
    CREATE INDEX IF NOT EXISTS idx_api_tokens_hash_active
    ON api_tokens(token_hash, is_active)
    """,
)

EXPECTED_TABLES = {"conversations", "messages", "research_runs", "api_tokens"}


def initialize_schema():
    conn = get_connection()

    try:
        # Foreign-key enforcement must also be enabled on future connections.
        conn.execute("PRAGMA foreign_keys = ON")

        if conn.execute("PRAGMA foreign_keys").fetchone()[0] != 1:
            raise RuntimeError("Foreign-key enforcement is not enabled.")

        conn.execute("BEGIN")

        try:
            # Do not use executescript(); execute one statement at a time.
            for statement in SCHEMA:
                conn.execute(statement)
            conn.commit()
        except Exception:
            conn.rollback()
            raise

        rows = conn.execute(
            "SELECT name FROM sqlite_master WHERE type = 'table'"
        ).fetchall()
        existing_tables = {row[0] for row in rows}

        if not EXPECTED_TABLES.issubset(existing_tables):
            raise RuntimeError("One or more required tables are missing.")

        print("Database schema initialized successfully.")
        for table in sorted(EXPECTED_TABLES):
            print(f"  [OK] {table}")

    finally:
        conn.close()


if __name__ == "__main__":
    initialize_schema()
