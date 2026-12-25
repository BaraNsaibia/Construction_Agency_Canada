"""The tables of the records explorer, and exactly which columns of each may be shown. Nothing else can be asked for."""

from dataclasses import dataclass
from typing import Any, Literal

from sqlalchemy import Select, func, select
from sqlalchemy.orm import aliased

from app.modules.assistant.models import AiAction, AiApproval
from app.modules.complaints.models import Complaint
from app.modules.documents.models import Document
from app.modules.notifications.models import Notification
from app.modules.projects.models import Project, Task
from app.modules.ratings.models import Rating
from app.modules.requests.models import Service, ServiceRequest
from app.modules.reservations.models import AppointmentType, Reservation
from app.modules.users.models import Client, Employee, Role, User

Kind = Literal["number", "text", "code", "date", "time", "money", "flag", "percent", "json"]


@dataclass(frozen=True)
class Column:
    name: str
    kind: Kind
    value: Any
    # Long columns appear in the detail view and the export only.
    listed: bool = True


@dataclass(frozen=True)
class Table:
    source: Select[Any]
    key: Any
    columns: tuple[Column, ...]
    search: tuple[Any, ...]
    # One column with a fixed set of values.
    filter: Any
    options: tuple[str, ...]


ClientUser, Person = aliased(User, name="client_user"), aliased(User, name="person")
C = Column


def _people(model: Any, foreign: Any) -> Select[Any]:
    """Joins the name behind a client_id."""
    return select(model).outerjoin(Client, Client.id == foreign).outerjoin(ClientUser, ClientUser.id == Client.user_id)


TABLES: dict[str, Table] = {
    "users": Table(
        select(User).join(Role, Role.id == User.role_id),
        User.id,
        (
            C("name", "text", User.full_name),
            C("email", "text", User.email),
            C("role", "code", Role.code),
            C("language", "code", User.language),
            C("active", "flag", User.is_active),
            C("confirmed_at", "time", User.email_verified_at),
            C("demonstration", "flag", User.is_demonstration, False),
            C("created_at", "time", User.created_at),
        ),
        (User.full_name, User.email),
        Role.code,
        ("ADMIN", "PROJECT_MANAGER", "EMPLOYEE", "CLIENT"),
    ),
    "clients": Table(
        select(Client).join(ClientUser, ClientUser.id == Client.user_id),
        Client.id,
        (
            C("name", "text", ClientUser.full_name),
            C("company", "text", Client.company_name),
            C("email", "text", ClientUser.email),
            C("phone", "text", Client.phone),
            C("address", "text", Client.address, False),
            C("active", "flag", ClientUser.is_active),
            C("created_at", "time", Client.created_at),
        ),
        (ClientUser.full_name, ClientUser.email, Client.company_name, Client.phone),
        ClientUser.language,
        ("en", "fr"),
    ),
    "employees": Table(
        select(Employee).join(Person, Person.id == Employee.user_id).join(Role, Role.id == Person.role_id),
        Employee.id,
        (
            C("name", "text", Person.full_name),
            C("job_title", "text", Employee.job_title),
            C("role", "code", Role.code),
            C("email", "text", Person.email),
            C("phone", "text", Employee.phone),
            C("skills", "text", func.array_to_string(Employee.skills, ", "), False),
            C("weekly_hours", "number", Employee.weekly_capacity_hours),
            C("active", "flag", Person.is_active),
        ),
        (Person.full_name, Person.email, Employee.job_title),
        Role.code,
        ("ADMIN", "PROJECT_MANAGER", "EMPLOYEE"),
    ),
    "projects": Table(
        _people(Project, Project.client_id),
        Project.id,
        (
            C("reference", "text", Project.reference),
            C("title", "text", Project.title),
            C("client", "text", ClientUser.full_name),
            C("category", "code", Project.category),
            C("status", "code", Project.status),
            C("location", "text", Project.location, False),
            C("budget", "money", Project.budget),
            C("progress", "percent", Project.progress_pct),
            C("start_date", "date", Project.start_date),
            C("deadline", "date", Project.deadline),
            C("completed_on", "date", Project.completed_on, False),
            C("public", "flag", Project.is_public, False),
            C("archived_at", "time", Project.archived_at, False),
            C("created_at", "time", Project.created_at, False),
        ),
        (Project.reference, Project.title, Project.location, ClientUser.full_name),
        Project.status,
        ("PLANNING", "APPROVED", "IN_PROGRESS", "ON_HOLD", "COMPLETED", "CANCELLED"),
    ),
    "tasks": Table(
        select(Task)
        .join(Project, Project.id == Task.project_id)
        .outerjoin(Employee, Employee.id == Task.assignee_id)
        .outerjoin(Person, Person.id == Employee.user_id),
        Task.id,
        (
            C("name", "text", Task.name),
            C("project", "text", Project.title),
            C("assignee", "text", Person.full_name),
            C("status", "code", Task.status),
            C("priority", "code", Task.priority),
            C("start_date", "date", Task.start_date),
            C("deadline", "date", Task.deadline),
            C("completion", "percent", Task.completion_pct),
            C("estimated_hours", "number", Task.estimated_hours, False),
            C("blocked_reason", "text", Task.blocked_reason, False),
            C("completed_on", "date", Task.completed_on, False),
            C("created_at", "time", Task.created_at, False),
        ),
        (Task.name, Project.title, Person.full_name),
        Task.status,
        ("TODO", "IN_PROGRESS", "UNDER_REVIEW", "COMPLETED", "BLOCKED"),
    ),
    "requests": Table(
        select(ServiceRequest).join(Service, Service.id == ServiceRequest.service_id),
        ServiceRequest.id,
        (
            C("reference", "text", ServiceRequest.reference),
            C("contact", "text", ServiceRequest.contact_name),
            C("email", "text", ServiceRequest.contact_email),
            C("phone", "text", ServiceRequest.contact_phone, False),
            C("service", "code", Service.code),
            C("location", "text", ServiceRequest.location),
            C("budget", "money", ServiceRequest.estimated_budget),
            C("status", "code", ServiceRequest.status),
            C("description", "text", ServiceRequest.description, False),
            C("desired_start", "date", ServiceRequest.desired_start, False),
            C("created_at", "time", ServiceRequest.created_at),
        ),
        (ServiceRequest.reference, ServiceRequest.contact_name, ServiceRequest.contact_email, ServiceRequest.location),
        ServiceRequest.status,
        ("NEW", "UNDER_REVIEW", "INFO_REQUESTED", "APPROVED", "REJECTED", "CONVERTED", "CANCELLED"),
    ),
    "reservations": Table(
        _people(Reservation, Reservation.client_id)
        .join(AppointmentType, AppointmentType.id == Reservation.appointment_type_id)
        .join(Employee, Employee.id == Reservation.host_employee_id)
        .join(Person, Person.id == Employee.user_id),
        Reservation.id,
        (
            C("reference", "text", Reservation.reference),
            C("appointment", "code", AppointmentType.code),
            C("client", "text", ClientUser.full_name),
            C("host", "text", Person.full_name),
            C("start", "time", func.lower(Reservation.during)),
            C("end", "time", func.upper(Reservation.during), False),
            C("location", "text", Reservation.location, False),
            C("status", "code", Reservation.status),
            C("created_at", "time", Reservation.created_at, False),
        ),
        (Reservation.reference, ClientUser.full_name, Person.full_name),
        Reservation.status,
        ("PENDING", "CONFIRMED", "REJECTED", "CANCELLED", "COMPLETED"),
    ),
    "complaints": Table(
        _people(Complaint, Complaint.client_id)
        .outerjoin(Employee, Employee.id == Complaint.assignee_id)
        .outerjoin(Person, Person.id == Employee.user_id),
        Complaint.id,
        (
            C("reference", "text", Complaint.reference),
            C("subject", "text", Complaint.subject),
            C("category", "code", Complaint.category),
            C("client", "text", ClientUser.full_name),
            C("assignee", "text", Person.full_name),
            C("status", "code", Complaint.status),
            C("description", "text", Complaint.description, False),
            C("created_at", "time", Complaint.created_at),
        ),
        (Complaint.reference, Complaint.subject, ClientUser.full_name),
        Complaint.status,
        ("NEW", "UNDER_REVIEW", "IN_PROGRESS", "RESOLVED", "CLOSED"),
    ),
    "ratings": Table(
        _people(Rating, Rating.client_id).join(Project, Project.id == Rating.project_id),
        Rating.id,
        (
            C("project", "text", Project.title),
            C("client", "text", ClientUser.full_name),
            C("stars", "number", Rating.stars),
            C("comment", "text", Rating.comment, False),
            C("public_name", "text", Rating.public_name, False),
            C("may_publish", "flag", Rating.may_publish),
            C("published_at", "time", Rating.published_at),
            C("rated_at", "time", Rating.rated_at),
        ),
        (Project.title, Project.reference, ClientUser.full_name, Rating.comment),
        Rating.language,
        ("en", "fr"),
    ),
    "documents": Table(
        select(Document).outerjoin(Person, Person.id == Document.uploaded_by),
        Document.id,
        (
            C("title", "text", Document.title),
            C("category", "code", Document.category),
            C("file_name", "text", Document.original_name, False),
            C("type", "text", Document.mime_type),
            C("bytes", "number", Document.size_bytes),
            C("uploaded_by", "text", Person.full_name),
            C("shared_at", "time", Document.released_to_client_at),
            C("created_at", "time", Document.created_at),
        ),
        (Document.title, Document.original_name, Person.full_name),
        Document.category,
        (
            "PLAN",
            "DRAWING",
            "CONTRACT",
            "QUOTATION",
            "INVOICE",
            "PROGRESS_REPORT",
            "INSPECTION",
            "PHOTOGRAPH",
            "ATTACHMENT",
        ),
    ),
    "notifications": Table(
        select(Notification).join(Person, Person.id == Notification.user_id),
        Notification.id,
        (
            C("reader", "text", Person.full_name),
            C("kind", "code", Notification.kind),
            C("about", "code", Notification.entity_type),
            C("details", "json", Notification.params, False),
            C("read_at", "time", Notification.read_at),
            C("created_at", "time", Notification.created_at),
        ),
        (Person.full_name, Notification.kind),
        Notification.entity_type,
        ("project", "request", "complaint", "reservation", "contact", "task", "approval"),
    ),
    "ai_actions": Table(
        select(AiAction)
        .join(Person, Person.id == AiAction.acting_user_id)
        .outerjoin(AiApproval, AiApproval.action_id == AiAction.id),
        AiAction.id,
        (
            C("agent", "code", AiAction.agent),
            C("tool", "text", AiAction.tool),
            C("for", "text", Person.full_name),
            C("risk", "code", AiAction.risk),
            C("outcome", "code", AiAction.outcome),
            C("decision", "code", AiApproval.decision, False),
            C("arguments", "json", AiAction.arguments, False),
            C("result", "json", AiAction.result, False),
            C("error", "text", AiAction.error, False),
            C("milliseconds", "number", AiAction.duration_ms, False),
            C("created_at", "time", AiAction.created_at),
        ),
        (AiAction.tool, AiAction.agent, Person.full_name),
        AiAction.outcome,
        (
            "SUCCEEDED",
            "FAILED",
            "REFUSED",
            "AWAITING_APPROVAL",
            "REJECTED",
            "EXPIRED",
            "AWAITING_CONFIRMATION",
            "DECLINED",
        ),
    ),
}
