"""Emails about messages from the website, in both languages."""

# The page of the workspace, the same as in frontend/src/i18n/paths.ts.
PAGES = {"en": "/workspace/messages/", "fr": "/fr/bureau/messages/"}

NEW = {
    "en": {
        "REQUEST": ("New quote request {reference}", "{name} asks for a quote."),
        "QUESTION": ("New question from the website", "{name} asked a question."),
        "open": "Read it and answer here:",
    },
    "fr": {
        "REQUEST": ("Nouvelle demande de soumission {reference}", "{name} demande une soumission."),
        "QUESTION": ("Nouvelle question du site web", "{name} a posé une question."),
        "open": "Lisez le message et répondez ici :",
    },
}

RECEIPT = {
    "en": (
        "We received your request {reference}",
        "Hello,\n\n{company} received a request with this email address. Its reference is {reference}. We will read it and answer you by email or phone.\n\nIf you did not send a request, ignore this message.\n\n{company}\n",
    ),
    "fr": (
        "Nous avons reçu votre demande {reference}",
        "Bonjour,\n\n{company} a reçu une demande avec cette adresse courriel. Sa référence est {reference}. Nous la lirons et vous répondrons par courriel ou par téléphone.\n\nSi vous n’avez pas envoyé de demande, ignorez ce message.\n\n{company}\n",
    ),
}


def safe(value: str) -> str:
    """Words typed by a stranger: one line, and never a link."""
    return " ".join(value.split()).replace("://", " ").replace("www.", " ")[:80]


def new_message(reference: str, language: str, sender: str, company: str, public_url: str) -> tuple[str, str]:
    texts = NEW[language]
    subject, body = texts["QUESTION" if reference.startswith("Q-") else "REQUEST"]
    link = public_url.rstrip("/") + PAGES[language] + reference
    parts = (body.format(name=safe(sender)), f"{texts['open']}\n\n{link}", company)
    return subject.format(reference=reference), "\n\n".join(parts) + "\n"


def receipt(reference: str, language: str, company: str) -> tuple[str, str]:
    subject, body = RECEIPT[language]
    return subject.format(reference=reference), body.format(company=company, reference=reference)
