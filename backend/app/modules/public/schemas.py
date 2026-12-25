from app.core.inputs import Body, Email, Input, Name, Phone


class ContactInput(Input):
    name: Name
    email: Email
    phone: Phone | None = None
    message: Body
