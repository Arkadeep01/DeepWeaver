import os
from pathlib import Path

import libsql
from dotenv import load_dotenv

# Load environment variables
ENV_PATH = Path(__file__).resolve().parents[1] / ".env"
loaded = load_dotenv(dotenv_path=ENV_PATH, override=False)

DATABASE_URL = os.getenv("TURSO_DATABASE_URL")
AUTH_TOKEN = os.getenv("TURSO_AUTH_TOKEN")


def get_connection():
    """Establish a connection to the Turso database."""

    if not DATABASE_URL:
        raise ValueError("TURSO_DATABASE_URL is missing")

    if not AUTH_TOKEN:
        raise ValueError("TURSO_AUTH_TOKEN is missing")

    if not DATABASE_URL.startswith(("libsql://", "https://")):
        raise ValueError("Invalid remote database URL")

    return libsql.connect(
        database=DATABASE_URL,
        auth_token=AUTH_TOKEN,
    )


def test_connection():
    """Verify database connectivity."""

    conn = None

    try:
        conn = get_connection()
        result = conn.execute("SELECT 1").fetchone()

        if result is None or result[0] != 1:
            raise RuntimeError("Unexpected database test result")

        print("Turso database connection successful.")
        print(f"SELECT 1 returned: {result[0]}")
        return True

    except Exception as exc:
        detail = str(exc)

        for secret in (AUTH_TOKEN, DATABASE_URL):
            if secret:
                detail = detail.replace(secret, "[REDACTED]")

        print(f"Database connection failed: {detail}")
        return False

    finally:
        if conn is not None:
            conn.close()


if __name__ == "__main__":
    raise SystemExit(0 if test_connection() else 1)