"""Offline operator recovery. Stop ALL writers/servers before executing --apply."""
import argparse
import json
from datetime import datetime, timedelta, timezone

from backend.repositories.conversation_repository import repository_connection, utc_now, touch_conversation


def recover(*, min_age_minutes=30, apply=False, owner_id=None):
    if min_age_minutes < 1:
        raise ValueError("Minimum age is one minute")
    cutoff = (datetime.now(timezone.utc) - timedelta(minutes=min_age_minutes)).strftime("%Y-%m-%d %H:%M:%S.%f")
    with repository_connection(write=apply) as conn:
        sql = """SELECT m.id, m.conversation_id, m.metadata FROM messages m
                 JOIN conversations c ON c.id=m.conversation_id
                 WHERE m.role='assistant' AND m.status IN ('pending','streaming')
                 AND m.updated_at <= ?"""
        params = [cutoff]
        if owner_id is not None:
            sql += " AND c.user_id=?"
            params.append(owner_id)
        rows = conn.execute(sql, tuple(params)).fetchall()
        run_count = 0
        for mid, cid, old_metadata in rows:
            active_runs = conn.execute(
                "SELECT id FROM research_runs WHERE message_id=? AND status IN ('pending','running')", (mid,)
            ).fetchall()
            run_count += len(active_runs)
            if not apply:
                continue
            now = utc_now()
            metadata = json.loads(old_metadata)
            metadata["error"] = "interrupted_by_operator_recovery"
            for (rid,) in active_runs:
                conn.execute(
                    "UPDATE research_runs SET status='interrupted', completed_at=? WHERE id=?",
                    (now, rid),
                )
            conn.execute(
                """UPDATE messages SET status='interrupted', metadata=?, updated_at=?
                   WHERE id=? AND status IN ('pending','streaming')""",
                (json.dumps(metadata, ensure_ascii=False), now, mid),
            )
            touch_conversation(conn, cid)
        return {"assistant_messages": len(rows), "research_runs": run_count, "applied": apply}


def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--min-age-minutes", type=int, default=30)
    p.add_argument("--owner-id")
    p.add_argument("--apply", action="store_true")
    p.add_argument("--confirm-all-writers-stopped", action="store_true")
    args = p.parse_args()
    if args.apply and not args.confirm_all_writers_stopped:
        p.error("Stop all workers and confirm with --confirm-all-writers-stopped")
    print(json.dumps(recover(min_age_minutes=args.min_age_minutes, apply=args.apply, owner_id=args.owner_id)))


if __name__ == "__main__":
    main()
