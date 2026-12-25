"""Members of staff as other records refer to them."""

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.errors import AppError
from app.modules.users.models import Employee, User


async def working(db: AsyncSession, employee_id: int, field: str, *roles: str) -> User:
    """The account behind an employee who can be given work. The field names the form input for the answer."""
    user = await db.scalar(
        select(User).join(Employee, Employee.user_id == User.id).where(Employee.id == employee_id, User.is_active)
    )
    if user is None:
        raise AppError(422, "VALIDATION_FAILED", "This person cannot be given work.", {field: "unknown"})
    if roles and user.role.code not in roles:
        raise AppError(422, "VALIDATION_FAILED", "This person does not have the role for it.", {field: "wrong_role"})
    return user


def name_of(employee_id: object) -> object:
    """A column with the name behind an employee id, for use inside other queries."""
    return (
        select(User.full_name)
        .join(Employee, Employee.user_id == User.id)
        .where(Employee.id == employee_id)
        .scalar_subquery()
    )


async def employee_user(db: AsyncSession, employee_id: int | None) -> int | None:
    return await db.scalar(select(Employee.user_id).where(Employee.id == employee_id)) if employee_id else None


MANAGERS = ("ADMIN", "PROJECT_MANAGER")
