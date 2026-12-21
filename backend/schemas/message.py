from datetime import datetime
from enum import Enum
from uuid import UUID

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    JsonValue,
    field_validator,
)


class MessageRole(str, Enum):
    USER = "user"
    ASSISTANT = "assistant"


class MessageStatus(str, Enum):
    PENDING = "pending"
    STREAMING = "streaming"
    COMPLETED = "completed"
    FAILED = "failed"
    INTERRUPTED = "interrupted"


class MessageCreate(BaseModel):
    """Client request to submit a user message to an existing thread."""

    model_config = ConfigDict(extra="forbid")

    content: str = Field(min_length=1, max_length=20_000)
    request_id: UUID

    @field_validator("content")
    @classmethod
    def reject_blank_content(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("Message content cannot be blank")
        return value


class MessageResponse(BaseModel):
    """Public persisted message, including streaming state."""

    id: UUID
    conversation_id: UUID
    role: MessageRole
    content: str
    sequence: int = Field(ge=1)
    status: MessageStatus
    metadata: dict[str, JsonValue]
    request_id: UUID
    created_at: datetime
    updated_at: datetime


class MessageListResponse(BaseModel):
    """Paginated messages within an authorized conversation."""

    items: list[MessageResponse]
    total: int = Field(ge=0)
    limit: int = Field(ge=1)
    offset: int = Field(ge=0)
