import type { Messages } from './index.ts';

export const fr: Messages = {
  // Common / actions
  'common.cancel': 'Annuler',
  'common.ok': 'OK',
  'common.add': 'Ajouter',
  'common.create': 'Créer',
  'common.remove': 'Supprimer',
  'common.delete': 'Supprimer',
  'common.restore': 'Restaurer',
  'common.dismiss': 'Ignorer',
  'common.quit': 'Quitter',
  'common.open': 'Ouvrir',
  'common.syncNow': 'Synchroniser maintenant',
  'common.unknownError': 'Erreur inconnue',

  // Time
  'time.justNow': 'à l’instant',
  'time.lastChecked': 'Dernière vérification {time}',

  // Folder / sync status
  'status.checking': 'Recherche de modifications…',
  'status.checkingDetail': 'Analyse des fichiers locaux et distants…',
  'status.syncing': 'Synchronisation…',
  'status.syncingItems': 'Synchronisation de {count} éléments…',
  'status.offline': 'Impossible de se connecter au serveur. Nouvelle tentative…',
  'status.errorFallback': 'Une erreur est survenue.',
  'status.paused': 'La synchronisation est en pause.',
  'status.awaiting': 'En attente de vérification…',
  'status.synced': 'Les fichiers sont synchronisés.',

  // Transfer operations
  'op.upload.one': "Envoi de '{name}'…",
  'op.upload.many': 'Envoi de {count} fichiers…',
  'op.download.one': "Téléchargement de '{name}'…",
  'op.download.many': 'Téléchargement de {count} fichiers…',
  'op.deleteLocal.one': "Suppression de '{name}'…",
  'op.deleteLocal.many': 'Suppression de {count} éléments…',
  'op.deleteRemote.one': "Suppression de '{name}' du serveur…",
  'op.deleteRemote.many': 'Suppression de {count} éléments du serveur…',
  'op.mkdirLocal.one': "Création de '{name}'…",
  'op.mkdirLocal.many': 'Création de {count} dossiers…',
  'op.mkdirRemote.one': "Création de '{name}' sur le serveur…",
  'op.mkdirRemote.many': 'Création de {count} dossiers sur le serveur…',
  'op.verify.one': "Comparaison de '{name}'…",
  'op.verify.many': 'Comparaison de {count} fichiers…',

  // Progress
  'progress.bytes': '{done} sur {total}',
  'progress.bytesWithSpeed': '{done} sur {total} · {speed}/s',
  'progress.count.one': '{done} sur {total} élément',
  'progress.count.many': '{done} sur {total} éléments',

  // Overall / tray status
  'overall.none': 'Aucun dossier n’est synchronisé.',
  'overall.syncingOne': "Synchronisation de '{name}'…",
  'overall.syncingMany': 'Synchronisation de {count} dossiers…',
  'overall.paused': 'La synchronisation est en pause.',
  'overall.offlineOne': "Impossible de se connecter à '{remote}'.",
  'overall.offlineMany': 'Impossible de se connecter à {count} serveurs.',
  'overall.awaiting': 'En attente des vérifications de synchronisation…',
  'overall.done': 'Tous les fichiers sont synchronisés.',
  'tray.tooltip': 'Alto — {message}',
  'tray.pauseAll': 'Tout mettre en pause',
  'tray.resumeAll': 'Tout reprendre',

  // Attention / conflicts / issues
  'attention.one': '1 élément nécessite votre attention.',
  'attention.many': '{count} éléments nécessitent votre attention.',
  'conflict.typeMismatch': "'{name}' est un fichier d’un côté et un dossier de l’autre.",
  'conflict.bothCreated': "Des éléments différents nommés '{name}' ont été ajoutés ici et sur le serveur.",
  'conflict.bothModified': "'{name}' a été modifié ici et sur le serveur depuis la dernière synchronisation.",
  'issue.massDeletion.local.title': '{count} fichiers ont été supprimés sur le serveur',
  'issue.massDeletion.local.subtitle': 'Confirmez avant qu’ils ne soient aussi supprimés sur cet ordinateur.',
  'issue.massDeletion.remote.title': '{count} fichiers ont été supprimés sur cet ordinateur',
  'issue.massDeletion.remote.subtitle': 'Confirmez avant qu’ils ne soient aussi supprimés sur le serveur.',

  'notice.massDeletion.local':
    '{count} fichiers ont été supprimés sur le serveur. Confirmez avant qu’ils ne soient aussi supprimés dans {where}.',
  'notice.massDeletion.remote':
    '{count} fichiers ont été supprimés dans {where}. Confirmez avant qu’ils ne soient aussi supprimés sur le serveur.',
  'notice.conflict.one': "'{name}' a été modifié ici et sur le serveur.",
  'notice.conflict.many': '{count} fichiers ont été modifiés ici et sur le serveur.',
  'notice.title.deletions': 'Confirmer les suppressions',
  'notice.title.conflict': 'Conflit de synchronisation dans {where}',
  'notice.title.conflicts': 'Conflits de synchronisation dans {where}',

  // Validation
  'validation.remoteName.required': 'Un nom est requis.',
  'validation.remoteName.exists': 'Ce nom existe déjà.',
  'validation.remoteName.invalid':
    "Nom invalide. Les noms doivent :\n- Contenir uniquement des chiffres, des lettres, '_', '-', '.' et des espaces\n- Ne pas commencer par '-' ni par un espace\n- Ne pas se terminer par un espace",
  'validation.serverUrl.required': 'L’URL du serveur est requise.',
  'validation.serverUrl.invalid': 'URL du serveur invalide ({reason}).',
  'validation.serverUrl.invalidFallback': 'URL invalide',
  'validation.serverUrl.unknownScheme': 'URL du serveur invalide (schéma inconnu {scheme}).',
  'validation.serverUrl.noDomain': 'URL du serveur invalide (aucun domaine indiqué).',
  'validation.serverUrl.hasPassword': 'URL du serveur invalide (un mot de passe a été indiqué).',
  'validation.serverUrl.davSuffix': "N’indiquez pas '{suffix}' dans l’URL.",
  'validation.totp.digitsOnly': 'Le code 2FA saisi est invalide (il ne doit contenir que des chiffres).',
  'validation.totp.length': 'Le code 2FA saisi est invalide (il doit contenir 6 chiffres).',
  'validation.jottacloudToken.invalid':
    'Ceci n’est pas un jeton de connexion personnel. Copiez le jeton complet et réessayez.',
  'validation.select.required': 'Choisissez l’une des options.',
  'validation.field.required': 'Ce champ est requis.',
  'validation.oauth.missingSecret': 'Saisissez un Client Secret pour utiliser un client personnalisé.',
  'validation.oauth.missingId': 'Saisissez un Client ID pour utiliser un client personnalisé.',
  'validation.exclusion.empty': 'Le motif ne peut pas être vide.',
  'validation.exclusion.lineBreaks': 'Le motif ne peut pas contenir de sauts de ligne.',
  'validation.exclusion.leadingSpace': 'Le motif ne peut pas commencer par un espace.',
  'validation.exclusion.unclosedBracket': "Le motif contient un '[' non fermé.",

  // Main process
  'main.backgroundNotice':
    'Alto continue de synchroniser en arrière-plan. Utilisez Quitter dans le menu pour l’arrêter.',
  'main.selectFolderTitle': 'Choisir un dossier',
  'main.rcloneNotRunning': 'Alto n’est pas en cours d’exécution',
  'main.rcloneTooOld': 'rclone {version} est trop ancien pour Alto. Veuillez installer rclone 1.70 ou plus récent.',
  'main.rcloneExited':
    'rclone s’est arrêté de façon inattendue (code de sortie {code}). Redémarrez Alto pour continuer la synchronisation.',

  // Shell / App.tsx
  'menu.preferences': 'Préférences',
  'menu.about': 'À propos d’Alto',
  'menu.quit': 'Quitter',
  'menu.mainTooltip': 'Menu principal',
  'menu.accountTooltip': 'Menu du compte',
  'menu.folderTooltip': 'Menu du dossier',
  'sidebar.addAccount': 'Ajouter un compte',
  'sidebar.toggleTooltip': 'Afficher ou masquer la barre latérale',

  'remote.addFolder': 'Ajouter un dossier…',
  'remote.removeAccount': 'Supprimer le compte…',
  'remote.removeConfirm.heading': "Supprimer '{name}' ?",
  'remote.removeConfirm.body':
    'Ses dossiers cesseront d’être synchronisés. Aucun fichier n’est supprimé sur cet ordinateur ni sur le serveur.',
  'remote.removedToast': "'{name}' supprimé",

  'folder.openFolder': 'Ouvrir le dossier',
  'folder.resumeSyncing': 'Reprendre la synchronisation',
  'folder.pauseSyncing': 'Mettre la synchronisation en pause',
  'folder.stopSyncingMenu': 'Arrêter la synchronisation…',
  'folder.stopSyncingButton': 'Arrêter la synchronisation',
  'folder.stopConfirm.heading': "Arrêter de synchroniser '{name}' ?",
  'folder.stopConfirm.body':
    "'{local}' et '{remote}' ne seront plus synchronisés. Aucun fichier n’est supprimé et vous pouvez rajouter le dossier à tout moment.",

  'errorBoundary.body':
    'Une erreur inconnue s’est produite lors de l’exécution. Il s’agit d’un problème interne à Alto qui doit être signalé.\n\nLa trace ci-dessous peut aider au débogage — notez qu’elle peut contenir des informations telles que des jetons ou clés de connexion, évitez donc de la publier publiquement :',

  // FolderList
  'folderList.emptyTitle': 'Aucun dossier synchronisé',
  'folderList.emptyDescription': 'Choisissez un dossier sur cet ordinateur à synchroniser avec {remote}.',
  'folderList.addFolder': 'Ajouter un dossier',
  'folderList.usageUsedTotal': '{used} sur {total} utilisés',
  'folderList.usageUsed': '{used} utilisés',
  'folderList.title': 'Dossiers',

  // FolderPage
  'folderPage.exclusions.title': 'Exclusions de fichiers/dossiers',
  'folderPage.exclusions.description':
    'Les fichiers et dossiers correspondants ne sont pas synchronisés. Les motifs utilisent la syntaxe .gitignore (comme *.tmp ou build/) et sont partagés avec tous les appareils synchronisant ce dossier.',
  'folderPage.exclusions.addTooltip': 'Ajouter une exclusion',
  'folderPage.exclusions.pattern': 'Motif',
  'folderPage.exclusions.saveError': 'Impossible d’enregistrer les exclusions : {error}',
  'folderPage.issues.title': 'Problèmes',
  'folderPage.issues.description': 'Ces éléments nécessitent votre attention avant de pouvoir être synchronisés.',
  'folderPage.details.title': 'Détails',
  'folderPage.details.localFolder': 'Dossier local',
  'folderPage.details.remoteFolder': 'Dossier distant',
  'folderPage.footerNote':
    'Les fichiers locaux supprimés sont déplacés vers la corbeille. Les fichiers modifiés des deux côtés ne sont jamais écrasés sans demander.',

  // AddFolderDialog
  'addFolder.title': 'Ajouter un dossier',
  'addFolder.localTitle': 'Dossier local',
  'addFolder.localDescription': 'Le dossier sur cet ordinateur à garder synchronisé.',
  'addFolder.folderLabel': 'Dossier',
  'addFolder.chooseFolderTooltip': 'Choisir un dossier',
  'addFolder.remoteTitle': 'Dossier distant',
  'addFolder.remoteDescription': 'Le dossier sur {remote} avec lequel le synchroniser.',
  'addFolder.newFolderTooltip': 'Nouveau dossier',
  'addFolder.newFolderHeading': 'Nouveau dossier',
  'addFolder.newFolderBody': "Dans '/{dir}' sur {remote}.",
  'addFolder.newFolderName': 'Nom du dossier',
  'addFolder.newFolderSlashError': 'Les noms de dossier ne peuvent pas contenir « / ».',
  'addFolder.newFolderExistsError': 'Un dossier portant ce nom existe déjà.',
  'addFolder.syncingToast': "Synchronisation de '{name}'",
  'addFolder.loadingFolders': 'Chargement des dossiers…',

  // IssueDialog
  'issue.item.missing': 'Manquant',
  'issue.item.folder': 'Dossier',
  'issue.item.file': '{size}, modifié le {when}',
  'issue.conflict.gone':
    'Ni l’élément local ni l’élément distant n’existent plus. Cette erreur va maintenant être supprimée.',
  'issue.conflict.localOnly':
    'Seul l’élément local existe désormais ; il sera donc synchronisé vers le serveur.',
  'issue.conflict.remoteOnly':
    'Seul l’élément distant existe désormais ; il sera donc synchronisé vers cet ordinateur.',
  'issue.error.heading': 'Ignorer l’erreur ?',
  'issue.error.body': '{message}\n\nElle s’affichera à nouveau si elle se reproduit lors de la prochaine synchronisation.',
  'issue.massDeletion.localHeading': 'Supprimer {count} fichiers sur cet ordinateur ?',
  'issue.massDeletion.remoteHeading': 'Supprimer {count} fichiers sur le serveur ?',
  'issue.massDeletion.localBody':
    '{count} sur {total} fichiers synchronisés ont été supprimés sur le serveur. Voulez-vous les supprimer ici aussi ou les restaurer sur le serveur ?',
  'issue.massDeletion.remoteBody':
    '{count} sur {total} fichiers synchronisés ont été supprimés sur cet ordinateur. Voulez-vous les supprimer sur le serveur aussi ou les restaurer ici ?',
  'issue.massDeletion.deletingToast': 'Suppression des fichiers…',
  'issue.massDeletion.restoringToast': 'Restauration des fichiers…',
  'issue.conflict.heading': 'Choisir la version à conserver',
  'issue.conflict.keepRemote': 'Conserver la version distante',
  'issue.conflict.keepLocal': 'Conserver la version locale',
  'issue.conflict.keepBoth': 'Conserver les deux',
  'issue.conflict.localLabel': 'Local : {description}',
  'issue.conflict.remoteLabel': 'Distant : {description}',
  'issue.conflict.keepBothHint':
    '« Conserver les deux » renomme le fichier local afin que les deux versions soient conservées des deux côtés.',
  'issue.conflict.savedCopyToast': "Votre version a été enregistrée sous '{name}'",
  'issue.conflict.keptLocalToast': "Version locale de '{path}' conservée",
  'issue.conflict.keptRemoteToast': "Version distante de '{path}' conservée",

  // LoginDialog
  'login.serverTypeTitle': 'Type de serveur',
  'login.serverTypeDescription': 'Choisissez où sont stockés les fichiers que vous souhaitez synchroniser.',
  'login.auth.oauth': 'Se connecter avec le navigateur',
  'login.auth.credentials': 'Se connecter avec un mot de passe',
  'login.googleSignIn': 'Se connecter avec Google',
  'login.nameLabel': 'Nom',
  'login.browserSubtitle': 'Alto va ouvrir votre navigateur pour vous connecter à {provider}.',
  'login.credentialsSubtitle': 'Saisissez les informations de votre compte {provider}.',
  'login.advanced': 'Avancé',
  'login.loggingIn': 'Connexion…',
  'login.logIn': 'Se connecter',
  'login.authenticatingTitle': 'Authentification sur {provider}…',
  'login.verifyingDescription': 'Vérification de la connexion…',
  'login.browserWaitingDescription':
    'Suivez le lien ouvert dans votre navigateur, puis revenez une fois terminé.',
  'login.openLinkAgain': 'Rouvrir le lien',
  'login.welcomeTitle': 'Bienvenue dans Alto',
  'login.welcomeSubtitle': 'Configurons votre espace.',
  'login.addAccountTitle': 'Ajouter un compte',
  'login.oauth.customClientTitle': 'Client personnalisé',
  'login.oauth.customClientDescription': 'Utilisez votre propre client OAuth au lieu de celui d’Alto.',
  'login.oauth.customClientLink': 'Apprendre à en créer un',
  'login.jottacloud.tokenTitle': 'Jeton de connexion',
  'login.jottacloud.tokenDescription':
    'Connectez-vous avec un jeton de connexion personnel depuis les paramètres de sécurité de votre compte au lieu du navigateur. Cela vous permet de rester connecté aux applications Jottacloud sur cet ordinateur.',
  'login.jottacloud.tokenLink': 'Générer un jeton',

  // Provider fields
  'provider.field.url': 'URL du serveur',
  'provider.field.username': 'Nom d’utilisateur',
  'provider.field.password': 'Mot de passe',
  'provider.field.totp': 'Code 2FA',
  'provider.field.clientId': 'Client ID',
  'provider.field.clientSecret': 'Client Secret',
  'provider.field.service': 'Service',
  'provider.field.loginToken': 'Jeton de connexion personnel',

  // About & Preferences
  'about.comments': 'Gardez vos fichiers synchronisés avec le nuage.',
  'about.appIconsBy': 'Icônes de l’application par',
  'about.providerLogos': 'Logos des fournisseurs',
  'preferences.title': 'Préférences',
  'preferences.general': 'Général',
  'preferences.runInBackground': 'Exécuter en arrière-plan',
  'preferences.runInBackgroundSubtitle':
    'Démarrer Alto à l’ouverture de session et continuer à synchroniser sans fenêtre',
  'preferences.language': 'Langue',
  'preferences.languageSystem': 'Langue du système',
  'preferences.folderConcurrency': 'Dossiers simultanés',
  'preferences.folderConcurrencySubtitle': 'Nombre de dossiers pouvant se synchroniser en même temps',
  'preferences.transferConcurrency': 'Transferts parallèles',
  'preferences.transferConcurrencySubtitle': 'Fichiers envoyés ou téléchargés en même temps par dossier',
  'preferences.version': 'Version',
  'preferences.program': 'Programme',
  'preferences.configuration': 'Configuration',

  // Core action & login errors (alto.ts)
  'error.login.title': 'Impossible de se connecter',
  'error.login.tls':
    'Impossible d’établir une connexion sécurisée au serveur. Vérifiez que son certificat est valide et réessayez.',
  'error.login.connect': 'Impossible de se connecter au serveur. Vérifiez votre connexion internet et réessayez.',
  'error.login.notFound':
    'Le serveur a été joint, mais ses fichiers sont introuvables à cet endroit. Vérifiez l’URL du serveur et réessayez.',
  'error.login.2fa': 'Un code 2FA est requis pour se connecter à ce compte. Saisissez-en un et réessayez.',
  'error.login.auth': 'Impossible de s’authentifier auprès du serveur. Vérifiez vos identifiants et réessayez.',
  'error.login.jottacloudToken':
    'Le jeton de connexion personnel n’a pas été accepté. Les jetons ne fonctionnent qu’une fois : générez-en un nouveau et réessayez.',
  'error.login.busy': 'Une autre connexion est déjà en cours.',
  'error.login.cancelled': 'Connexion annulée.',
  'error.login.oauthFailed': 'Un problème est survenu lors de l’authentification sur {provider}',
  'error.folder.nameRequired': 'Saisissez un nom pour le dossier',
  'error.folder.createFailed': "Impossible de créer '/{folder}'",
  'error.folder.localRelativeTitle': 'Saisissez le chemin complet du dossier local',
  'error.folder.localRelativeBody': 'Le chemin doit commencer par « / » ou « ~ ».',
  'error.folder.remoteMissing': "Le distant '{remote}' est absent de la configuration de rclone.",
  'error.folder.localMissing': 'Le dossier local n’existe pas',
  'error.folder.localNotDir': 'Le chemin local est un fichier, pas un dossier',
  'error.folder.localRoot': 'Le dossier racine ne peut pas être synchronisé.',
  'error.folder.localHomeTitle': 'Votre dossier personnel ne peut pas être synchronisé directement.',
  'error.folder.localHomeBody': 'Choisissez plutôt un sous-dossier à l’intérieur, comme Documents.',
  'error.folder.localProtectedTitle': 'Ce dossier contient les données internes d’Alto et ne peut pas être synchronisé.',
  'error.folder.localProtectedBody':
    'Choisissez un autre dossier afin qu’Alto ne synchronise pas sa propre configuration ou son cache.',
  'error.folder.duplicate': 'Ces dossiers sont déjà synchronisés',
  'error.folder.localOverlap': "'{path}' chevauche un dossier qui est déjà synchronisé.",
  'error.folder.remoteOverlap': "'/{path}' chevauche un dossier distant qui est déjà synchronisé.",
  'error.folder.overlapBody': 'Les dossiers synchronisés ne peuvent pas être imbriqués.',
  'error.folder.remoteNotDir': 'Le chemin distant est un fichier, pas un dossier',
  'error.folder.remoteCheck': 'Impossible de vérifier le dossier distant',
  'error.folder.unknown': "Dossier inconnu '{id}'",
  'error.conflict.resolveFailed': "Impossible de résoudre le conflit pour '{path}'.",
};
