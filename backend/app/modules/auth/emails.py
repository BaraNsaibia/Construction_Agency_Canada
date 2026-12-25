"""Account emails in both languages."""

from typing import Literal

Kind = Literal["RESET_PASSWORD", "INVITATION", "PASSWORD_CHANGED"]

# Pages of the website that finish each step. The token follows the #, so it never reaches a server log.
PATHS = {
    "en": {
        "RESET_PASSWORD": "/reset-password",
        "INVITATION": "/reset-password",
        "PASSWORD_CHANGED": "/forgot-password",
    },
    "fr": {
        "RESET_PASSWORD": "/fr/nouveau-mot-de-passe",
        "INVITATION": "/fr/nouveau-mot-de-passe",
        "PASSWORD_CHANGED": "/fr/mot-de-passe-oublie",
    },
}

TEXTS: dict[str, dict[Kind, tuple[str, str]]] = {
    "en": {
        "RESET_PASSWORD": (
            "Choose a new password",
            "Hello {name},\n\nChoose a new password for your {company} account:\n\n{link}\n\nThe link works once, for one hour. If you did not ask for it, ignore this message. Your password stays the same.",
        ),
        "INVITATION": (
            "Your {company} administrator account",
            "Hello {name},\n\nAn administrator account was created for you. Choose your password to open it:\n\n{link}\n\nThe link works once, for 72 hours.",
        ),
        "PASSWORD_CHANGED": (
            "Your password was changed",
            "Hello {name},\n\nThe password of your {company} account was just changed, and other devices were signed out.\n\nIf this was not you, choose a new password now:\n\n{link}",
        ),
    },
    "fr": {
        "RESET_PASSWORD": (
            "Choisissez un nouveau mot de passe",
            "Bonjour {name},\n\nChoisissez un nouveau mot de passe pour votre compte {company} :\n\n{link}\n\nLe lien fonctionne une seule fois, pendant une heure. Si vous n’avez rien demandé, ignorez ce message. Votre mot de passe reste le même.",
        ),
        "INVITATION": (
            "Votre compte d’administration {company}",
            "Bonjour {name},\n\nUn compte d’administration a été créé pour vous. Choisissez votre mot de passe pour l’ouvrir :\n\n{link}\n\nLe lien fonctionne une seule fois, pendant 72 heures.",
        ),
        "PASSWORD_CHANGED": (
            "Votre mot de passe a été modifié",
            "Bonjour {name},\n\nLe mot de passe de votre compte {company} vient d’être modifié et les autres appareils ont été déconnectés.\n\nSi ce n’était pas vous, choisissez un nouveau mot de passe maintenant :\n\n{link}",
        ),
    },
}


def compose(kind: Kind, language: str, name: str, company: str, public_url: str, token: str | None) -> tuple[str, str]:
    link = public_url.rstrip("/") + PATHS[language][kind] + (f"#{token}" if token else "")
    subject, body = TEXTS[language][kind]
    # A name is typed by a stranger: keep it on one line and never let it form a link.
    safe = " ".join(name.split()).replace("://", " ").replace("www.", " ")[:60]
    return subject.format(company=company), body.format(name=safe, company=company, link=link) + f"\n\n{company}\n"
