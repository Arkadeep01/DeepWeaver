from datetime import datetime
from typing import Annotated, Literal
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    StrictBool,
    StringConstraints,
    field_validator,
)


Title = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]
MemoryWindow = Annotated[int, Field(strict=True, ge=1, le=100)]


class ConversationCreate(BaseModel):
    """Request to create a new conversation."""

    model_config = ConfigDict(extra="forbid")

    title: Title = "New conversation"
    scope: dict[str, JsonValue] = Field(default_factory=dict)
    memory_enabled: StrictBool = True
    memory_window: MemoryWindow | None = 10
    memory_scope: Literal["thread"] = "thread"
    summarize_history: StrictBool = False


class ConversationUpdate(BaseModel):
    """Partial update to conversation details."""

    model_config = ConfigDict(extra="forbid")

    title: Title | None = None
    scope: dict[str, JsonValue] | None = None
    is_archived: StrictBool | None = None

    @field_validator("title", "scope", "is_archived")
    @classmethod
    def reject_explicit_null(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value


class MemorySettingsUpdate(BaseModel):
    """Partial update to thread-local memory settings."""

    model_config = ConfigDict(extra="forbid")

    memory_enabled: StrictBool | None = None
    memory_window: MemoryWindow | None = None
    memory_scope: Literal["thread"] | None = None
    summarize_history: StrictBool | None = None

    @field_validator("memory_enabled", "memory_scope", "summarize_history")
    @classmethod
    def reject_explicit_null(cls, value):
        if value is None:
            raise ValueError("This field cannot be null")
        return value


class ConversationResponse(BaseModel):
    """Public representation of an authorized conversation."""

    id: UUID
    title: str
    scope: dict[str, JsonValue]
    memory_enabled: bool
    memory_window: int | None
    memory_scope: Literal["thread"]
    summarize_history: bool
    is_archived: bool
    created_at: datetime
    updated_at: datetime


class ConversationListResponse(BaseModel):
    """Paginated conversation history."""

    items: list[ConversationResponse]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)
