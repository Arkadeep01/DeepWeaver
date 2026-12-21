"""Build authorized Markdown, Word and plain-text exports from persisted conversations."""

import re
from dataclasses import dataclass
from io import BytesIO
from typing import Literal
from uuid import UUID

from backend.repositories import conversation_repository as conversations
from backend.repositories import message_repository as messages
from backend.repositories import research_repository as research


@dataclass(frozen=True)
class MarkdownExport:
    filename: str
    content: str
    media_type: str = "text/markdown; charset=utf-8"


def _single_line(value: str) -> str:
    return " ".join(value.splitlines()).strip()


def _filename(title: str, conversation_id: UUID) -> str:
    slug = re.sub(r"[^A-Za-z0-9]+", "-", title)
    slug = slug.strip("-").lower()[:64].rstrip("-")

    reserved_names = {
        "con", "prn", "aux", "nul",
        *(f"com{i}" for i in range(1, 10)),
        *(f"lpt{i}" for i in range(1, 10)),
    }

    if not slug or slug in reserved_names:
        slug = f"conversation-{str(conversation_id)[:8]}"

    return f"{slug}.md"

def export_conversation(user_id: str, conversation_id: UUID | str, *,
                        include_research_artifacts: bool = True,
                        include_raw_sources: bool = False) -> MarkdownExport:
    """Return Markdown; no filesystem writes and no AI execution.

    Uses existing paginated repository reads, not a single DB snapshot.
    """
    conversation = conversations.get_conversation(user_id, conversation_id)
    title = _single_line(conversation.title)
    lines = [f"# {title}", "", f"Conversation ID: {conversation.id}",
             f"Created: {conversation.created_at.isoformat()}",
             f"Updated: {conversation.updated_at.isoformat()}", ""]
    offset = 0
    initial_total = None
    while True:
        page = messages.list_messages(user_id, conversation.id, limit=100, offset=offset)
        if initial_total is None:
            initial_total = page.total
        if not page.items:
            break
        for message in page.items[:max(0, initial_total - offset)]:
            lines.extend([
                f"## {message.role.value.title()} — {message.sequence}",
                "", f"Status: {message.status.value}",
                f"Timestamp: {message.created_at.isoformat()}", "",
                message.content or "[No saved content]", "",
            ])
            if include_research_artifacts and message.role.value == "assistant":
                for run in research.list_research_runs(user_id, message.id):
                    lines.extend([
                        "### Research run", "", f"Run ID: {run['id']}",
                        f"Topic: {_single_line(run['topic'])}",
                        f"Status: {run['status']}", "",
                    ])
                    if run["report"] and run["report"] != message.content:
                        lines.extend(["#### Research report", "", run["report"], ""])
                    if run["feedback"]:
                        lines.extend(["#### Critic feedback", "", run["feedback"], ""])
                    if include_raw_sources:
                        if run["search_results"]:
                            lines.extend(["#### Search results", "", run["search_results"], ""])
                        if run["scraped_content"]:
                            lines.extend(["#### Scraped content", "", run["scraped_content"], ""])
        offset += len(page.items)
        if offset >= initial_total:
            break

    # Recheck ownership after reading. Do not return a deleted conversation.
    conversations.get_conversation(user_id, conversation.id)
    return MarkdownExport(_filename(title, conversation.id), "\n".join(lines).rstrip() + "\n")


ExportFormat = Literal["md", "docx", "word", "txt"]


@dataclass(frozen=True)
class ExportFile:
    filename: str
    content: bytes
    media_type: str


def _plain_inline(text: str) -> str:
    """Convert common inline Markdown syntax without dropping link URLs."""
    text = re.sub(r"!\[([^\]]*)\]\(([^)]+)\)", r"[Image: \1] (\2)", text)
    text = re.sub(r"\[([^\]]+)\]\(([^)]+)\)", r"\1 (\2)", text)
    text = re.sub(r"\*\*(.+?)\*\*|__(.+?)__", lambda m: m.group(1) or m.group(2), text)
    text = re.sub(r"(?<!\w)\*([^*\n]+)\*(?!\w)", r"\1", text)
    text = re.sub(r"(?<!\w)_([^_\n]+)_(?!\w)", r"\1", text)
    text = re.sub(r"`([^`]+)`", r"\1", text)
    return text


def _markdown_blocks(markdown: str):
    """Line-based common Markdown formatting; preserve code and source text."""
    fence = None
    for line in markdown.splitlines():
        marker = re.match(r"^\s*(`{3,}|~{3,})(.*)$", line)
        if fence is not None:
            if (marker and marker.group(1)[0] == fence[0]
                    and len(marker.group(1)) >= len(fence)
                    and not marker.group(2).strip()):
                fence = None
            else:
                yield "code", line, 0
            continue
        if marker:
            fence = marker.group(1)
            continue
        heading = re.match(r"^\s{0,3}(#{1,6})\s+(.+)$", line)
        if heading:
            yield "heading", _plain_inline(heading.group(2)), len(heading.group(1))
            continue
        bullet = re.match(r"^(\s*)[-+*]\s+(.+)$", line)
        if bullet:
            yield "bullet", _plain_inline(bullet.group(2)), len(bullet.group(1))
            continue
        ordered = re.match(r"^(\s*)(\d+[.)])\s+(.+)$", line)
        if ordered:
            yield "ordered", ordered.group(2) + " " + _plain_inline(ordered.group(3)), len(ordered.group(1))
            continue
        if re.fullmatch(r"\s*(?:-{3,}|\*{3,}|_{3,})\s*", line):
            yield "rule", "", 0
            continue
        # Keep tables, blockquotes, HTML and other unsupported syntax as text.
        yield "text", _plain_inline(line), 0


def _to_plain_text(markdown: str) -> str:
    lines = []
    for kind, text, level in _markdown_blocks(markdown):
        if kind == "bullet":
            lines.append(" " * level + "- " + text)
        elif kind == "ordered":
            lines.append(" " * level + text)
        elif kind == "rule":
            lines.append("----------------------------------------")
        else:
            lines.append(text)
    return "\n".join(lines).rstrip() + "\n"


def _xml_text(text: str) -> str:
    """Replace characters that are invalid in a Word XML document."""
    return re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\ud800-\udfff\ufffe\uffff]", "\ufffd", text)


def _to_word(markdown: str) -> bytes:
    # Lazy import keeps Markdown and TXT available without python-docx.
    from docx import Document
    from docx.shared import Inches, Pt

    document = Document()
    normal = document.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(6)

    for kind, value, level in _markdown_blocks(markdown):
        text = _xml_text(value)
        if kind == "heading":
            document.add_heading(text, level=min(level, 6))
        elif kind == "bullet":
            paragraph = document.add_paragraph(text, style="List Bullet")
            if level:
                paragraph.paragraph_format.left_indent = Inches(min(level, 12) * 0.12 + 0.25)
        elif kind == "ordered":
            # Preserve the actual list number instead of renumbering it.
            paragraph = document.add_paragraph(text)
            paragraph.paragraph_format.left_indent = Inches(0.25 + min(level, 12) * 0.12)
        elif kind == "code":
            paragraph = document.add_paragraph()
            paragraph.paragraph_format.space_after = Pt(0)
            run = paragraph.add_run(text)
            run.font.name = "Consolas"
            run.font.size = Pt(10)
        elif kind == "rule":
            document.add_paragraph("────────────────────")
        elif text:
            document.add_paragraph(text)
        # Empty Markdown separator lines are represented by paragraph spacing.

    output = BytesIO()
    document.save(output)
    return output.getvalue()


def export_conversation_file(
    user_id: str,
    conversation_id: UUID | str,
    *,
    format: ExportFormat = "md",
    include_research_artifacts: bool = True,
    include_raw_sources: bool = False,
) -> ExportFile:
    """Generate an authorized download in MD, DOCX or UTF-8 TXT."""
    if format not in ("md", "docx", "word", "txt"):
        raise ValueError("Unsupported export format")

    # Reuse existing ownership checks, pagination and artifact selection.
    result = export_conversation(
        user_id,
        conversation_id,
        include_research_artifacts=include_research_artifacts,
        include_raw_sources=include_raw_sources,
    )
    stem = result.filename.removesuffix(".md")

    if format == "md":
        return ExportFile(result.filename, result.content.encode("utf-8"), result.media_type)
    if format == "txt":
        return ExportFile(
            stem + ".txt",
            _to_plain_text(result.content).encode("utf-8"),
            "text/plain; charset=utf-8",
        )
    return ExportFile(
        stem + ".docx",
        _to_word(result.content),
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    )
