import type { AccountText } from './types.ts';

export const fr: AccountText = {
  drawing: 'Dessin au trait d’un bungalow de brique',
  labels: { fullName: 'Nom complet', email: 'Courriel', password: 'Mot de passe', newPassword: 'Nouveau mot de passe', currentPassword: 'Mot de passe actuel', phone: 'Téléphone', company: 'Entreprise', language: 'Langue de nos courriels', optional: 'facultatif', show: 'Afficher', hide: 'Masquer', passwordHint: 'Au moins 12 caractères. Une courte phrase convient bien.' },
  login: { title: 'Connexion', text: 'Pour les clients et les employés.', submit: 'Se connecter', forgot: 'Mot de passe oublié?', noAccount: 'Nouveau client?', register: 'Créer un compte', ended: 'Votre session a pris fin. Reconnectez-vous pour continuer.', changed: 'Votre mot de passe est enregistré. Vous pouvez maintenant vous connecter.' },
  register: { title: 'Créez votre compte', text: 'Suivez vos demandes et votre projet au même endroit.', submit: 'Créer le compte', haveAccount: 'Vous avez déjà un compte?', login: 'Se connecter', sentTitle: 'Consultez vos courriels', sent: 'Nous avons envoyé un message à l’adresse indiquée. Ouvrez le lien qu’il contient pour terminer. Si rien n’arrive d’ici quelques minutes, regardez dans les indésirables.' },
  verify: { title: 'Confirmez votre courriel', text: 'Entrez le mot de passe que vous avez choisi. Il prouve que le compte est à vous, et pas seulement l’adresse.', submit: 'Confirmer et se connecter' },
  forgot: { title: 'Mot de passe oublié?', text: 'Entrez votre adresse et nous vous enverrons un lien pour en choisir un nouveau.', submit: 'Envoyer le lien', sentTitle: 'Consultez vos courriels', sent: 'Si un compte existe à cette adresse, un lien est en route. Il est valable une heure.', back: 'Retour à la connexion' },
  reset: { title: 'Choisissez un mot de passe', text: 'Tous les appareils connectés en ce moment seront déconnectés.', submit: 'Enregistrer' },
  link: { title: 'Ce lien est incomplet', text: 'Rouvrez le lien reçu par courriel ou demandez-en un nouveau.', again: 'Demander un nouveau lien' },
  account: {
    loading: 'Chargement', retry: 'Réessayer',
    details: 'Vos coordonnées', saveDetails: 'Enregistrer', saved: 'Vos coordonnées sont enregistrées.', languages: { en: 'Anglais', fr: 'Français' },
    password: 'Mot de passe', savePassword: 'Changer le mot de passe', passwordSaved: 'Votre mot de passe est modifié. Les autres appareils ont été déconnectés.',
    devices: 'Appareils connectés', devicesText: 'Mettez fin à toute session que vous ne reconnaissez pas, puis changez votre mot de passe.', thisDevice: 'Cet appareil', unknownDevice: 'Appareil inconnu', lastSeen: 'Dernière utilisation', end: 'Mettre fin', endLabel: (device) => `Mettre fin à la session : ${device}`,
  },
  errors: {
    NO_EMAIL: 'Cette démonstration n’envoie aucun courriel : cette action n’y fonctionne donc pas. Utilisez l’un des comptes de démonstration.',
    WRONG_CREDENTIALS: 'L’adresse courriel ou le mot de passe est incorrect.', EMAIL_NOT_VERIFIED: 'Confirmez d’abord votre adresse courriel avec le lien de notre dernier message.', ACCOUNT_CLOSED: 'Ce compte a été désactivé. Veuillez communiquer avec nous.',
    LINK_INVALID: 'Ce lien est expiré ou a déjà servi. Demandez-en un nouveau.', WRONG_PASSWORD: 'Ce n’est pas le mot de passe choisi pour ce compte.', VALIDATION_FAILED: 'Veuillez corriger les champs indiqués.',
    UNREACHABLE: 'Notre serveur ne répond pas pour le moment. Réessayez dans un instant.', OTHER: 'Un problème est survenu de notre côté. Rien n’a été enregistré. Veuillez réessayer.',
    SLOT_TAKEN: 'Ce moment n’est plus libre. Choisissez-en un autre.', REQUEST_DECIDED: 'Cette demande a déjà reçu une décision.', CONVERSATION_CLOSED: 'Cette conversation est fermée.', APPOINTMENT_FIXED: 'Ce rendez-vous ne peut plus être modifié ici. Appelez-nous.', FILE_TYPE_REFUSED: 'Ce type de fichier n’est pas accepté.', FILE_TOO_LARGE: 'Ce fichier dépasse 20 Mo.', TOO_MANY_FILES: 'Vous pouvez ajouter au plus 20 fichiers ici.', NOT_RATEABLE_YET: 'Un projet peut être évalué dès que les travaux ont commencé.', NOT_FOUND: 'Nous ne trouvons pas ce dossier dans votre compte.',
    TOO_MANY_ATTEMPTS: (m) => `Trop de tentatives. Réessayez dans ${m} ${m < 2 ? 'minute' : 'minutes'}.`,
  },
  fields: { in_the_past: 'Cette date est déjà passée.', missing: 'Veuillez remplir ce champ.', email: 'Entrez une adresse comme nom@exemple.com.', phone: 'Utilisez seulement des chiffres, des espaces et les signes + ( ) -.', password_too_short: 'Utilisez au moins 12 caractères.', password_too_long: 'Utilisez au plus 128 caractères.', password_too_common: 'Ce mot de passe est trop facile à deviner.', password_contains_email: 'N’y mettez pas votre adresse courriel.', wrong_password: 'Ce mot de passe est incorrect.', invalid: 'Cette valeur n’est pas acceptée.' },
};
