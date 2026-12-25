"""Emails about events. They name the record and link to it; what was written stays behind the sign-in."""

from datetime import date, datetime
from zoneinfo import ZoneInfo

# Pages of the website, the same as in frontend/src/i18n/paths.ts.
PAGES = {
    "en": {"project": "/portal/projects/", "request": "/portal/requests/", "complaint": "/portal/remarks/", "reservation": "/portal/appointments"},
    "fr": {"project": "/fr/portail/projets/", "request": "/fr/portail/demandes/", "complaint": "/fr/portail/remarques/", "reservation": "/fr/portail/rendez-vous"},
}  # fmt: skip
STAFF_PAGES = {
    "en": {"project": "/workspace/projects/", "request": "/workspace/requests/", "complaint": "/workspace/remarks/", "reservation": "/workspace/appointments", "task": "/workspace/tasks/", "contact": "/workspace/enquiries", "approval": "/workspace/ai-actions"},
    "fr": {"project": "/fr/bureau/projets/", "request": "/fr/bureau/demandes/", "complaint": "/fr/bureau/remarques/", "reservation": "/fr/bureau/rendez-vous", "task": "/fr/bureau/taches/", "contact": "/fr/bureau/messages-du-site", "approval": "/fr/bureau/actions-ia"},
}  # fmt: skip

TEXTS: dict[str, dict[str, tuple[str, str]]] = {
    "en": {
        "REQUEST_RECEIVED": ("We received your request {reference}", "Your request for {title} is registered as {reference}. We will read it and answer you in your account."),
        "REQUEST_STATUS.UNDER_REVIEW": ("Your request {reference} is under review", "We are now studying your request for {title}."),
        "REQUEST_STATUS.INFO_REQUESTED": ("We need more information for {reference}", "We have a question about your request for {title}. Please answer in your account so we can continue."),
        "REQUEST_STATUS.APPROVED": ("Your request {reference} is approved", "We can take on your request for {title}. The next step is in your account."),
        "REQUEST_STATUS.REJECTED": ("Our answer to your request {reference}", "We cannot take on your request for {title}. We explain why in your account."),
        "REQUEST_STATUS.CONVERTED": ("Your project is open: {title}", "Your request {reference} became a project. You can now follow it in your account."),
        "QUOTATION_ISSUED": ("Your quotation for {title}", "A quotation for your request {reference} is ready. You can read it and answer in your account."),
        "PROJECT_STATUS.PLANNING": ("{title} is in planning", "Your project {title} ({reference}) is in planning."),
        "PROJECT_STATUS.APPROVED": ("{title} is approved", "Your project {title} ({reference}) is approved and will be scheduled."),
        "PROJECT_STATUS.IN_PROGRESS": ("Work on {title} is in progress", "Construction of {title} ({reference}) is in progress."),
        "PROJECT_STATUS.ON_HOLD": ("{title} is on hold", "Work on {title} ({reference}) is on hold. Your project manager will tell you more."),
        "PROJECT_STATUS.COMPLETED": ("{title} is complete", "Your project {title} ({reference}) is complete. You can now rate it in your account."),
        "PROJECT_STATUS.CANCELLED": ("{title} is cancelled", "Your project {title} ({reference}) is cancelled."),
        "PROJECT_UPDATE": ("News from the site: {title}", "Your project manager posted news about {title}."),
        "DOCUMENT_RELEASED": ("New document for {title}", "We shared a document with you about {title} ({reference})."),
        "RESERVATION_MOVED": ("Your appointment has a new time", "{type} is now on {when}. If this does not suit you, move it in your account. Reference: {reference}."),
        "REQUEST_ASSIGNED": ("Request {reference} is yours", "You are now responsible for the request for {title}."),
        "PROJECT_ASSIGNED": ("You are on the project {title}", "You were added to the team of {title} ({reference})."),
        "TASK_ASSIGNED": ("New task: {title}", "You are now responsible for “{title}” on {project}."),
        "TASK_STATUS.UNDER_REVIEW": ("To check: {title}", "“{title}” on {project} is ready to be checked."),
        "TASK_STATUS.BLOCKED": ("Blocked: {title}", "“{title}” on {project} is blocked."),
        "TASK_DUE": ("Due soon: {title}", "“{title}” on {project} is due on {day}."),
        "TASK_LATE": ("Late: {title}", "“{title}” on {project} was due on {day}."),
        "COMPLAINT_ASSIGNED": ("Remark {reference} is yours", "You are now responsible for the client remark “{title}”."),
        "QUOTATION_ACCEPTED": ("Quotation accepted: {title}", "The client accepted the quotation for {title} ({reference})."),
        "QUOTATION_DECLINED": ("Quotation declined: {title}", "The client declined the quotation for {title} ({reference})."),
        "RESERVATION_ASSIGNED": ("New appointment: {reference}", "{type}, {when}, is now in your calendar."),
        "COMPLAINT_RECEIVED": ("We received your remark {reference}", "“{title}” is registered as {reference}. You can follow it in your account."),
        "COMPLAINT_STATUS.UNDER_REVIEW": ("Your remark {reference} is under review", "We are looking into “{title}”."),
        "COMPLAINT_STATUS.IN_PROGRESS": ("We are working on {reference}", "Work on “{title}” is in progress."),
        "COMPLAINT_STATUS.RESOLVED": ("Your remark {reference} is resolved", "We consider “{title}” resolved. If it is not, tell us in your account."),
        "COMPLAINT_STATUS.CLOSED": ("Your remark {reference} is closed", "“{title}” is now closed."),
        "RESERVATION_RECEIVED": ("Your appointment request {reference}", "You asked for {type}, {when}. We hold this time for you and will confirm it."),
        "RESERVATION_CONFIRMED": ("Your appointment is confirmed", "{type}, {when}, is confirmed. Reference: {reference}."),
        "RESERVATION_REJECTED": ("We cannot keep your appointment request", "We cannot offer {type}, {when}. Please choose another time in your account."),
        "RESERVATION_CANCELLED": ("Your appointment is cancelled", "{type}, {when}, is cancelled. Reference: {reference}."),
        "MESSAGE": ("New message about {title}", "You have a new message about {title} ({reference})."),
        "NEW_REQUEST": ("New request {reference}", "{name} sent a request for {title}. Reference: {reference}."),
        "REQUEST_WITHDRAWN": ("Request {reference} was withdrawn", "The client withdrew the request for {title}."),
        "NEW_COMPLAINT": ("New client remark {reference}", "A client wrote about “{title}”. Reference: {reference}."),
        "NEW_RESERVATION": ("Appointment to confirm: {reference}", "A client asks for {type}, {when}."),
        "CLIENT_CANCELLED": ("Appointment request {reference} was taken back", "The client no longer needs {type}, {when}. The time is free again."),
        "CANCELLATION_REQUESTED": ("Cancellation requested: {reference}", "The client asks to cancel {type}, {when}. The time stays booked until you decide."),
        "NEW_CONTACT": ("New message from the website", "{name} wrote through the contact form."),
        "AI_APPROVAL": ("Your approval is needed: {title}", "{name} asked the assistant for a change that needs an administrator: “{title}”. Nothing changes until you decide."),
        "AI_APPROVED": ("Approved: {title}", "An administrator approved what you proposed for “{title}”. The change is made."),
        "AI_REJECTED": ("Not approved: {title}", "An administrator did not approve what you proposed for “{title}”. Nothing was changed."),
        "NEW_RATING": ("Client rating for {title}: {stars} out of 5", "The client rated {title} ({reference}): {stars} out of 5 stars."),
        "RATING_PUBLISHED": ("Your rating of {title} is on our website", "Thank you for rating {title} ({reference}). As you allowed, your rating is now on our website. You can change it or take it back in your account at any time."),
        "hello": ("Hello {person},", "Open it here:"),
    },
    "fr": {
        "REQUEST_RECEIVED": ("Nous avons reçu votre demande {reference}", "Votre demande pour {title} est enregistrée sous le numéro {reference}. Nous la lirons et vous répondrons dans votre compte."),
        "REQUEST_STATUS.UNDER_REVIEW": ("Votre demande {reference} est à l’étude", "Nous étudions maintenant votre demande pour {title}."),
        "REQUEST_STATUS.INFO_REQUESTED": ("Il nous manque une information pour {reference}", "Nous avons une question sur votre demande pour {title}. Répondez-nous dans votre compte pour que nous puissions continuer."),
        "REQUEST_STATUS.APPROVED": ("Votre demande {reference} est approuvée", "Nous pouvons réaliser votre demande pour {title}. La prochaine étape est indiquée dans votre compte."),
        "REQUEST_STATUS.REJECTED": ("Notre réponse à votre demande {reference}", "Nous ne pouvons pas réaliser votre demande pour {title}. Nous expliquons pourquoi dans votre compte."),
        "REQUEST_STATUS.CONVERTED": ("Votre projet est ouvert : {title}", "Votre demande {reference} est devenue un projet. Vous pouvez maintenant le suivre dans votre compte."),
        "QUOTATION_ISSUED": ("Votre soumission pour {title}", "Une soumission pour votre demande {reference} est prête. Vous pouvez la lire et y répondre dans votre compte."),
        "PROJECT_STATUS.PLANNING": ("{title} est en planification", "Votre projet {title} ({reference}) est en planification."),
        "PROJECT_STATUS.APPROVED": ("{title} est approuvé", "Votre projet {title} ({reference}) est approuvé et sera mis au calendrier."),
        "PROJECT_STATUS.IN_PROGRESS": ("Les travaux de {title} sont en cours", "La construction de {title} ({reference}) est en cours."),
        "PROJECT_STATUS.ON_HOLD": ("{title} est en pause", "Les travaux de {title} ({reference}) sont en pause. Votre chargé de projet vous en dira plus."),
        "PROJECT_STATUS.COMPLETED": ("{title} est terminé", "Votre projet {title} ({reference}) est terminé. Vous pouvez maintenant l’évaluer dans votre compte."),
        "PROJECT_STATUS.CANCELLED": ("{title} est annulé", "Votre projet {title} ({reference}) est annulé."),
        "PROJECT_UPDATE": ("Nouvelles du chantier : {title}", "Votre chargé de projet a publié des nouvelles de {title}."),
        "DOCUMENT_RELEASED": ("Nouveau document pour {title}", "Nous avons partagé avec vous un document au sujet de {title} ({reference})."),
        "RESERVATION_MOVED": ("Votre rendez-vous change d’heure", "{type} : le nouveau moment est {when}. S’il ne vous convient pas, déplacez-le dans votre compte. Référence : {reference}."),
        "REQUEST_ASSIGNED": ("La demande {reference} vous est confiée", "Vous êtes maintenant responsable de la demande pour {title}."),
        "PROJECT_ASSIGNED": ("Vous faites partie du projet {title}", "Vous avez été ajouté à l’équipe de {title} ({reference})."),
        "TASK_ASSIGNED": ("Nouvelle tâche : {title}", "Vous êtes maintenant responsable de « {title} » pour {project}."),
        "TASK_STATUS.UNDER_REVIEW": ("À vérifier : {title}", "« {title} » pour {project} est prête à être vérifiée."),
        "TASK_STATUS.BLOCKED": ("Bloquée : {title}", "« {title} » pour {project} est bloquée."),
        "TASK_DUE": ("Échéance proche : {title}", "« {title} » pour {project} est à terminer le {day}."),
        "TASK_LATE": ("En retard : {title}", "« {title} » pour {project} devait être terminée le {day}."),
        "COMPLAINT_ASSIGNED": ("La remarque {reference} vous est confiée", "Vous êtes maintenant responsable de la remarque « {title} »."),
        "QUOTATION_ACCEPTED": ("Soumission acceptée : {title}", "Le client a accepté la soumission pour {title} ({reference})."),
        "QUOTATION_DECLINED": ("Soumission refusée : {title}", "Le client a refusé la soumission pour {title} ({reference})."),
        "RESERVATION_ASSIGNED": ("Nouveau rendez-vous : {reference}", "{type}, {when} : ce rendez-vous est maintenant dans votre calendrier."),
        "COMPLAINT_RECEIVED": ("Nous avons reçu votre remarque {reference}", "« {title} » est enregistrée sous le numéro {reference}. Vous pouvez la suivre dans votre compte."),
        "COMPLAINT_STATUS.UNDER_REVIEW": ("Votre remarque {reference} est à l’étude", "Nous examinons « {title} »."),
        "COMPLAINT_STATUS.IN_PROGRESS": ("Nous nous occupons de {reference}", "Le travail sur « {title} » est en cours."),
        "COMPLAINT_STATUS.RESOLVED": ("Votre remarque {reference} est résolue", "Nous considérons « {title} » comme résolue. Si ce n’est pas le cas, dites-le-nous dans votre compte."),
        "COMPLAINT_STATUS.CLOSED": ("Votre remarque {reference} est fermée", "« {title} » est maintenant fermée."),
        "RESERVATION_RECEIVED": ("Votre demande de rendez-vous {reference}", "Vous avez demandé {type}, {when}. Nous vous réservons ce moment et le confirmerons."),
        "RESERVATION_CONFIRMED": ("Votre rendez-vous est confirmé", "{type}, {when} : c’est confirmé. Référence : {reference}."),
        "RESERVATION_REJECTED": ("Nous ne pouvons pas retenir votre rendez-vous", "Nous ne pouvons pas vous proposer {type}, {when}. Choisissez un autre moment dans votre compte."),
        "RESERVATION_CANCELLED": ("Votre rendez-vous est annulé", "{type}, {when} : ce rendez-vous est annulé. Référence : {reference}."),
        "MESSAGE": ("Nouveau message au sujet de {title}", "Vous avez un nouveau message au sujet de {title} ({reference})."),
        "NEW_REQUEST": ("Nouvelle demande {reference}", "{name} a envoyé une demande pour {title}. Référence : {reference}."),
        "REQUEST_WITHDRAWN": ("La demande {reference} a été retirée", "Le client a retiré sa demande pour {title}."),
        "NEW_COMPLAINT": ("Nouvelle remarque d’un client {reference}", "Un client a écrit au sujet de « {title} ». Référence : {reference}."),
        "NEW_RESERVATION": ("Rendez-vous à confirmer : {reference}", "Un client demande {type}, {when}."),
        "CLIENT_CANCELLED": ("La demande de rendez-vous {reference} a été retirée", "Le client n’a plus besoin de {type}, {when}. Le moment est de nouveau libre."),
        "CANCELLATION_REQUESTED": ("Annulation demandée : {reference}", "Le client demande d’annuler {type}, {when}. Le moment reste réservé jusqu’à votre décision."),
        "NEW_CONTACT": ("Nouveau message du site web", "{name} a écrit au moyen du formulaire de contact."),
        "AI_APPROVAL": ("Votre approbation est demandée : {title}", "{name} a demandé à l’assistant une modification qui revient à un administrateur : « {title} ». Rien ne change avant votre décision."),
        "AI_APPROVED": ("Approuvé : {title}", "Un administrateur a approuvé votre proposition pour « {title} ». La modification est faite."),
        "AI_REJECTED": ("Non approuvé : {title}", "Un administrateur n’a pas approuvé votre proposition pour « {title} ». Rien n’a été modifié."),
        "NEW_RATING": ("Évaluation du client pour {title} : {stars} sur 5", "Le client a évalué {title} ({reference}) : {stars} étoiles sur 5."),
        "RATING_PUBLISHED": ("Votre évaluation de {title} est sur notre site web", "Merci d’avoir évalué {title} ({reference}). Comme vous l’avez permis, votre évaluation est maintenant sur notre site web. Vous pouvez la modifier ou la retirer dans votre compte à tout moment."),
        "hello": ("Bonjour {person},", "Ouvrez-le ici :"),
    },
}  # fmt: skip

VISITOR_RECEIPT = {
    "en": (
        "We received your request {reference}",
        "Hello,\n\n{company} received a request with this email address. Its reference is {reference}. We will read it and answer you.\n\nTo follow it online and add plans or photos, create an account with this same address:\n\n{link}\n\nIf you did not send a request, you can ignore this message.\n\n{company}\n",
    ),
    "fr": (
        "Nous avons reçu votre demande {reference}",
        "Bonjour,\n\n{company} a reçu une demande avec cette adresse courriel. Sa référence est {reference}. Nous la lirons et vous répondrons.\n\nPour la suivre en ligne et ajouter des plans ou des photos, créez un compte avec cette même adresse :\n\n{link}\n\nSi vous n’avez pas envoyé de demande, ignorez ce message.\n\n{company}\n",
    ),
}

_DAYS = {
    "en": ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"],
    "fr": ["lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"],
}
_MONTHS = {
    "en": [
        "January",
        "February",
        "March",
        "April",
        "May",
        "June",
        "July",
        "August",
        "September",
        "October",
        "November",
        "December",
    ],
    "fr": [
        "janvier",
        "février",
        "mars",
        "avril",
        "mai",
        "juin",
        "juillet",
        "août",
        "septembre",
        "octobre",
        "novembre",
        "décembre",
    ],
}


def safe(value: str) -> str:
    """Words typed by a stranger: one line, and never a link."""
    return " ".join(value.split()).replace("://", " ").replace("www.", " ")[:80]


def moment(value: datetime, language: str, zone: ZoneInfo) -> str:
    at = value.astimezone(zone)
    day = calendar_day(at.date(), language)
    if language == "fr":
        return f"{day}, {at.hour} h {at.minute:02}"
    return f"{day}, {at.hour % 12 or 12}:{at.minute:02} {'a.m.' if at.hour < 12 else 'p.m.'}"


def calendar_day(value: date, language: str) -> str:
    day, month = _DAYS[language][value.weekday()], _MONTHS[language][value.month - 1]
    return (
        f"{day} {value.day} {month} {value.year}" if language == "fr" else f"{day}, {month} {value.day}, {value.year}"
    )


def compose(
    kind: str, params: dict[str, str], language: str, person: str, company: str, link: str | None, zone: ZoneInfo
) -> tuple[str, str]:
    """`params["type"]` is the appointment name in the reader's language."""
    texts = TEXTS[language]
    subject, body = texts[f"{kind}.{params['status']}"] if "status" in params else texts[kind]
    values = {key: safe(value) for key, value in params.items()} | {"person": safe(person)}
    if "start" in params:
        values["when"] = moment(datetime.fromisoformat(params["start"]), language, zone)
    if "deadline" in params:
        values["day"] = calendar_day(date.fromisoformat(params["deadline"]), language)
    hello, here = texts["hello"]
    parts = [hello, body, f"{here}\n\n{link}" if link else None, company]
    return subject.format(**values), "\n\n".join(
        p.format(**values) if p in (hello, body) else p for p in parts if p
    ) + "\n"


def page(entity: str | None, reference: str | None, language: str, staff: bool) -> str | None:
    path = (STAFF_PAGES if staff else PAGES)[language].get(entity or "")
    return path and (path + (reference or "") if path.endswith("/") else path)
