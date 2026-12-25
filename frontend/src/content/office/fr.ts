import type { OfficeText } from './types.ts';

export const fr: OfficeText = {
  signOut: 'Se déconnecter', demonstration: 'Compte de démonstration.',
  title: 'Messages', count: (total, waiting) => `${total < 2 ? `${total} message` : `${total} messages`}, ${waiting} à traiter`, found: (n) => (n < 2 ? `${n} résultat` : `${n} résultats`),
  search: 'Rechercher', kind: 'Type', kinds: { all: 'Tous les types', REQUEST: 'Demandes de soumission', QUESTION: 'Questions' },
  show: 'Afficher', shows: { all: 'Tous', waiting: 'À traiter', answered: 'Traités' },
  one: { REQUEST: 'Demande de soumission', QUESTION: 'Question' },
  waiting: 'À traiter', sample: 'Exemple', none: 'Rien pour le moment. Ce que les gens envoient avec le formulaire du site apparaît ici.', noMatch: 'Aucun message ne correspond.', reset: 'Afficher tous les messages',
  pages: 'Pages', page: (n, of) => `Page ${n} sur ${of}`, newer: 'Plus récents', older: 'Plus anciens',
  back: 'Tous les messages', message: 'Message', received: (when) => `Reçu ${when}`, reference: 'Référence', email: 'Courriel', phone: 'Téléphone', noPhone: 'Non indiqué', place: 'Lieu du projet', service: 'Service',
  write: 'Répondre par courriel', call: 'Appeler', subject: { REQUEST: (reference) => `Votre demande de soumission ${reference}`, QUESTION: 'Votre question' }, greeting: (name) => `Bonjour ${name},`,
  answered: 'Marquer comme traité', answeredBy: (who, when) => (who ? `Marqué comme traité par ${who}, ${when}.` : `Marqué comme traité, ${when}.`), reopen: 'Remettre à traiter',
};
