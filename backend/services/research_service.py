"""Run existing synchronous research and persist the returned artifacts."""

import logging
from collections.abc import Callable
from uuid import UUID
import traceback
from pathlib import Path

from backend.repositories import research_repository as research

logger = logging.getLogger(__name__)


def _default_pipeline(topic: str) -> dict:
    # Lazy import keeps service imports independent of AI credentials.
    from backend.src.pipeline import run_research_pipeline
    return run_research_pipeline(topic)


def run_research(
    user_id: str,
    assistant_message_id: UUID | str,
    topic: str,
    *,
    pipeline: Callable[[str], dict] | None = None,
) -> dict:

    run = research.create_research_run(
        user_id,
        assistant_message_id,
        topic,
    )

    stage = "pipeline_execution"

    try:
        logger.warning(
            "[Research] Run %s: Starting pipeline",
            run["id"],
        )

        result = (pipeline or _default_pipeline)(topic)

        stage = "output_validation"

        if not isinstance(result, dict):
            raise ValueError(
                "Research pipeline did not return a dictionary"
            )

        logger.warning(
            "[Research] Run %s: Pipeline completed. Output types: %s",
            run["id"],
            {
                key: type(result.get(key)).__name__
                for key in (
                    "search_results",
                    "scraped_content",
                    "report",
                    "feedback",
                )
            },
        )

        stage = "artifact_persistence"

        logger.warning(
            "[Research] Run %s: Saving research artifacts",
            run["id"],
        )

        completed = research.complete_research_run(
            user_id,
            run["id"],
            result,
        )

        logger.warning(
            "[Research] Run %s: Persistence completed successfully",
            run["id"],
        )

        return completed

    except (Exception, KeyboardInterrupt) as exc:

        logger.error(
            "[Research] Run %s failed at stage=%s, exception=%s",
            run["id"],
            stage,
            type(exc).__name__,
        )

        for frame in traceback.extract_tb(exc.__traceback__):
            logger.error(
                "[Research Trace] %s:%d in %s",
                Path(frame.filename).name,
                frame.lineno,
                frame.name,
            )

        try:
            research.fail_research_run(
                user_id,
                run["id"],
                interrupted=isinstance(exc, KeyboardInterrupt),
                metadata={
                    "error": (
                        "research_interrupted"
                        if isinstance(exc, KeyboardInterrupt)
                        else "research_failed"
                    )
                },
            )

        except Exception as cleanup_error:
            logger.error(
                "Could not finalize failed research run %s (%s)",
                run["id"],
                type(cleanup_error).__name__,
            )

        raise

        
def get_research_run(user_id: str, run_id: UUID | str) -> dict:
    return research.get_research_run(user_id, run_id)


def list_research_runs(user_id: str, message_id: UUID | str) -> list[dict]:
    return research.list_research_runs(user_id, message_id)
