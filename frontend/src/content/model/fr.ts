import type { ModelText } from './en.ts';

export const fr: ModelText = {
  loading: 'Chargement de la maquette', failed: 'Le fichier de la maquette n’a pas pu être chargé. La liste des parties fonctionne toujours.', retry: 'Réessayer', noWebgl: 'Ce navigateur ne peut pas afficher la 3D. La liste des parties contient les mêmes informations.',
  title: 'Maquette 3D', views: 'Vue', view: { overview: 'Ensemble', plan: 'Plan', front: 'Avant', right: 'Droite', back: 'Arrière', left: 'Gauche' }, frame: 'Zoomer sur la sélection',
  colour: 'Couleurs', status: 'État', materials: 'Matériaux', separate: 'Séparer les niveaux',
  cut: 'Coupe', cuts: { none: 'Aucune', level: 'Horizontale', across: 'De gauche à droite', along: 'D’avant en arrière' }, cutAt: 'Position de la coupe',
  levels: 'Niveaux', whole: 'Maison entière', only: 'Ce niveau seulement', upTo: (name) => `Jusqu’à : ${name.toLowerCase()}`, roof: 'Toit', level: (n) => (n < 0 ? 'Sous-sol' : n === 0 ? 'Rez-de-chaussée' : `Niveau ${n}`),
  help: 'Glissez pour tourner, faites défiler pour zoomer, glissez avec le bouton droit pour déplacer.',
  helpTouch: 'Glissez pour tourner, pincez pour zoomer, déplacez avec deux doigts.',
  state: { NOT_LINKED: 'Non planifié', NOT_STARTED: 'Pas commencé', IN_PROGRESS: 'En cours', DELAYED: 'En retard', BLOCKED: 'Bloqué', COMPLETED: 'Terminé' },
  filter: 'Voir seulement', filterText: 'Les autres parties s’estompent.', all: 'Tout montrer',
  parts: 'Parties', search: 'Chercher une partie', none: 'Aucune partie ne porte ce nom.', several: 'Sélection multiple', count: (n) => `${n} ${n < 2 ? 'partie' : 'parties'}`, selectAll: (n) => (n === 1 ? 'La sélectionner' : `Sélectionner les ${n}`), clear: 'Effacer la sélection',
  category: 'Type', at: 'Niveau', key: 'Clé dans la maquette', done: 'Fait', noTask: 'Aucune tâche n’est liée à cette partie.', nothing: 'Sélectionnez une partie dans la maquette ou dans la liste.',
  sample: 'Maquette de démonstration. Ce n’est pas une vraie maison.',
};
