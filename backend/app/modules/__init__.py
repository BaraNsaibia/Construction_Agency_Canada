"""Loads every table model, so foreign keys resolve whichever module a program starts from."""

from app.modules.audit import models as _audit  # noqa: F401
from app.modules.auth import models as _auth  # noqa: F401
from app.modules.inbox import models as _inbox  # noqa: F401
from app.modules.users import models as _users  # noqa: F401
from app.modules.website import models as _website  # noqa: F401
