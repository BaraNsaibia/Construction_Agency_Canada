"""Conversations with the assistants, everything the assistants did, and what waits for a person."""

from datetime import date, datetime
from typing import Any

from sqlalchemy import ForeignKey, Identity, func
from sqlalchemy.dialects.postgresql import JSON, JSONB
from sqlalchemy.orm import Mapped, mapped_column

from app.core.db import Base, Timestamp


class AiConversation(Base):
    __tablename__ = "ai_conversations"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    agent: Mapped[str]
    title: Mapped[str | None]
    busy_until: Mapped[datetime | None] = mapped_column(Timestamp)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class AiMessage(Base):
    __tablename__ = "ai_messages"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    conversation_id: Mapped[int] = mapped_column(ForeignKey("ai_conversations.id"))
    role: Mapped[str]
    content: Mapped[list[dict[str, Any]]] = mapped_column(JSON)
    problem: Mapped[str | None]
    model: Mapped[str | None]
    input_tokens: Mapped[int | None]
    cached_tokens: Mapped[int | None]
    output_tokens: Mapped[int | None]
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class AiAction(Base):
    __tablename__ = "ai_action_logs"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    conversation_id: Mapped[int | None] = mapped_column(ForeignKey("ai_conversations.id"))
    acting_user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    agent: Mapped[str]
    tool: Mapped[str]
    tool_use_id: Mapped[str | None]
    risk: Mapped[str]
    arguments: Mapped[dict[str, Any]] = mapped_column(JSONB)
    summary: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    outcome: Mapped[str]
    result: Mapped[dict[str, Any] | None] = mapped_column(JSONB(none_as_null=True))
    error: Mapped[str | None]
    duration_ms: Mapped[int | None]
    decided_at: Mapped[datetime | None] = mapped_column(Timestamp)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class AiApproval(Base):
    __tablename__ = "ai_approvals"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    action_id: Mapped[int] = mapped_column(ForeignKey("ai_action_logs.id"))
    preview: Mapped[dict[str, Any]] = mapped_column(JSONB)
    expected_version: Mapped[int | None]
    decision: Mapped[str] = mapped_column(default="PENDING")
    decided_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    decided_at: Mapped[datetime | None] = mapped_column(Timestamp)
    expires_at: Mapped[datetime] = mapped_column(Timestamp)
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())


class AiReport(Base):
    __tablename__ = "ai_reports"
    id: Mapped[int] = mapped_column(Identity(always=True), primary_key=True)
    kind: Mapped[str]
    title: Mapped[str]
    commentary: Mapped[str]
    figures: Mapped[dict[str, Any]] = mapped_column(JSONB)
    project_id: Mapped[int | None] = mapped_column(ForeignKey("projects.id"))
    request_id: Mapped[int | None] = mapped_column(ForeignKey("service_requests.id"))
    period_start: Mapped[date | None]
    period_end: Mapped[date | None]
    created_by: Mapped[int] = mapped_column(ForeignKey("users.id"))
    created_at: Mapped[datetime] = mapped_column(Timestamp, server_default=func.now())
