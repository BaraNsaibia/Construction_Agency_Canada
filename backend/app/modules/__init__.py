"""Loads every table model, so foreign keys resolve whichever module a program starts from."""

from app.modules.audit import models as _audit  # noqa: F401
from app.modules.auth import models as _auth  # noqa: F401
from app.modules.complaints import models as _complaints  # noqa: F401
from app.modules.conversations import models as _conversations  # noqa: F401
from app.modules.documents import models as _documents  # noqa: F401
from app.modules.notifications import models as _notifications  # noqa: F401
from app.modules.projects import models as _projects  # noqa: F401
from app.modules.public import models as _public  # noqa: F401
from app.modules.requests import models as _requests  # noqa: F401
from app.modules.reservations import models as _reservations  # noqa: F401
from app.modules.users import models as _users  # noqa: F401
