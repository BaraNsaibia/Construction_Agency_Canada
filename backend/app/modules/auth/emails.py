"""Account emails in both languages."""

from typing import Literal

Kind = Literal["VERIFY_EMAIL", "RESET_PASSWORD", "INVITATION", "ALREADY_REGISTERED", "PASSWORD_CHANGED"]

# Pages of the website that finish each step. The token follows the #, so it never reaches a server log.
PATHS = {
    "en": {
        "VERIFY_EMAIL": "/confirm-email",
        "RESET_PASSWORD": "/reset-password",
        "INVITATION": "/reset-password",
        "ALREADY_REGISTERED": "/login",
        "PASSWORD_CHANGED": "/forgot-password",
    },
    "fr": {
        "VERIFY_EMAIL": "/fr/confirmer-courriel",
        "RESET_PASSWORD": "/fr/nouveau-mot-de-passe",
        "INVITATION": "/fr/nouveau-mot-de-passe",
        "ALREADY_REGISTERED": "/fr/connexion",
        "PASSWORD_CHANGED": "/fr/mot-de-passe-oublie",
    },
}

TEXTS: dict[str, dict[Kind, tuple[str, str]]] = {
    "en": {
        "VERIFY_EMAIL": (
            "Confirm your email address",
            "Hello {name},\n\nConfirm your address to open your {company} account:\n\n{link}\n\nThe link works for 24 hours. You will be asked for the password you chose.\n\nIf you did not create an account, ignore this message. Nothing will be opened in your name.",
        ),
        "RESET_PASSWORD": (
            "Choose a new password",
            "Hello {name},\n\nChoose a new password for your {company} account:\n\n{link}\n\nThe link works once, for one hour. If you did not ask for it, ignore this message. Your password stays the same.",
        ),
        "INVITATION": (
            "Your {company} staff account",
            "Hello {name},\n\nAn administrator created a staff account for you. Choose your password to open it:\n\n{link}\n\nThe link works once, for 72 hours.",
        ),
        "ALREADY_REGISTERED": (
            "You already have an account",
            "Hello {name},\n\nSomeone, probably you, tried to register with this address. You already have a {company} account, so nothing has changed.\n\nSign in here:\n\n{link}",
        ),
        "PASSWORD_CHANGED": (
            "Your password was changed",
            "Hello {name},\n\nThe password of your {company} account was just changed, and other devices were signed out.\n\nIf this was not you, choose a new password now:\n\n{link}",
        ),
    },
    "fr": {
        "VERIFY_EMAIL": (
            "Confirmez votre adresse courriel",
            "Bonjour {name},\n\nConfirmez votre adresse pour ouvrir votre compte {company} :\n\n{link}\n\nLe lien est valable 24 heures. Le mot de passe que vous avez choisi vous sera demandé.\n\nSi vous n’avez pas créé de compte, ignorez ce message. Rien ne sera ouvert à votre nom.",
        ),
        "RESET_PASSWORD": (
            "Choisissez un nouveau mot de passe",
            "Bonjour {name},\n\nChoisissez un nouveau mot de passe pour votre compte {company} :\n\n{link}\n\nLe lien fonctionne une seule fois, pendant une heure. Si vous n’avez rien demandé, ignorez ce message. Votre mot de passe reste le même.",
        ),
        "INVITATION": (
            "Votre compte d’employé {company}",
            "Bonjour {name},\n\nUn administrateur a créé un compte d’employé pour vous. Choisissez votre mot de passe pour l’ouvrir :\n\n{link}\n\nLe lien fonctionne une seule fois, pendant 72 heures.",
        ),
        "ALREADY_REGISTERED": (
            "Vous avez déjà un compte",
            "Bonjour {name},\n\nQuelqu’un, probablement vous, a tenté de s’inscrire avec cette adresse. Vous avez déjà un compte {company} : rien n’a changé.\n\nConnectez-vous ici :\n\n{link}",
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
