import type { AccountText } from './types.ts';

export const fr: AccountText = {
  drawing: 'Dessin au trait d’un bungalow de brique',
  labels: { email: 'Courriel', password: 'Mot de passe', newPassword: 'Nouveau mot de passe', currentPassword: 'Mot de passe actuel', optional: 'facultatif', show: 'Afficher', hide: 'Masquer', passwordHint: 'Au moins 12 caractères. Une courte phrase convient bien.' },
  login: { title: 'Administration', text: 'Connectez-vous pour lire ce que les visiteurs ont envoyé. Les visiteurs n’ont pas besoin de compte.', submit: 'Se connecter', forgot: 'Mot de passe oublié?', ended: 'Votre session a pris fin. Reconnectez-vous pour continuer.', changed: 'Votre mot de passe est enregistré. Vous pouvez maintenant vous connecter.' },
  forgot: { title: 'Mot de passe oublié?', text: 'Entrez votre adresse et nous vous enverrons un lien pour en choisir un nouveau.', submit: 'Envoyer le lien', sentTitle: 'Consultez vos courriels', sent: 'Si cette adresse est celle d’un administrateur, un lien est en route. Il est valable une heure.', back: 'Retour à la connexion' },
  reset: { title: 'Choisissez un mot de passe', text: 'Tous les appareils connectés en ce moment seront déconnectés.', submit: 'Enregistrer' },
  link: { title: 'Ce lien est incomplet', text: 'Rouvrez le lien reçu par courriel ou demandez-en un nouveau.', again: 'Demander un nouveau lien' },
  account: { loading: 'Chargement', retry: 'Réessayer', password: 'Mot de passe', savePassword: 'Changer le mot de passe', passwordSaved: 'Votre mot de passe est modifié. Les autres appareils ont été déconnectés.' },
  errors: {
    NO_EMAIL: 'Cette démonstration n’envoie aucun courriel : cette action n’y fonctionne donc pas. Le mot de passe de l’administrateur se trouve dans les réglages du service d’hébergement.',
    WRONG_CREDENTIALS: 'L’adresse courriel ou le mot de passe est incorrect.', LINK_INVALID: 'Ce lien est expiré ou a déjà servi. Demandez-en un nouveau.', VALIDATION_FAILED: 'Veuillez corriger les champs indiqués.',
    UNREACHABLE: 'Notre serveur ne répond pas pour le moment. Réessayez dans un instant.', NOT_FOUND: 'Nous ne trouvons pas ce message.', OTHER: 'Un problème est survenu de notre côté. Rien n’a été enregistré. Veuillez réessayer.',
    TOO_MANY_ATTEMPTS: (m) => `Trop de tentatives. Réessayez dans ${m} ${m < 2 ? 'minute' : 'minutes'}.`,
  },
  fields: { missing: 'Veuillez remplir ce champ.', email: 'Entrez une adresse comme nom@exemple.com.', phone: 'Utilisez seulement des chiffres, des espaces et les signes + ( ) -.', password_too_short: 'Utilisez au moins 12 caractères.', password_too_long: 'Utilisez au plus 128 caractères.', password_too_common: 'Ce mot de passe est trop facile à deviner.', password_contains_email: 'N’y mettez pas votre adresse courriel.', wrong_password: 'Ce mot de passe est incorrect.', invalid: 'Cette valeur n’est pas acceptée.' },
};
