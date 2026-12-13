import type { Messages } from './index.ts';

export const es: Messages = {
  // Common / actions
  'common.cancel': 'Cancelar',
  'common.ok': 'Aceptar',
  'common.add': 'Añadir',
  'common.create': 'Crear',
  'common.remove': 'Quitar',
  'common.delete': 'Eliminar',
  'common.restore': 'Restaurar',
  'common.dismiss': 'Descartar',
  'common.quit': 'Salir',
  'common.open': 'Abrir',
  'common.syncNow': 'Sincronizar ahora',
  'common.unknownError': 'Error desconocido',

  // Time
  'time.justNow': 'ahora mismo',
  'time.lastChecked': 'Última comprobación {time}',

  // Folder / sync status
  'status.checking': 'Buscando cambios…',
  'status.checkingDetail': 'Analizando archivos locales y remotos…',
  'status.syncing': 'Sincronizando…',
  'status.syncingItems': 'Sincronizando {count} elementos…',
  'status.offline': 'No se pudo conectar al servidor. Reintentando…',
  'status.errorFallback': 'Se produjo un error.',
  'status.paused': 'La sincronización está en pausa.',
  'status.awaiting': 'Esperando comprobación de sincronización…',
  'status.synced': 'Los archivos están sincronizados.',

  // Transfer operations
  'op.upload.one': "Subiendo '{name}'…",
  'op.upload.many': 'Subiendo {count} archivos…',
  'op.download.one': "Descargando '{name}'…",
  'op.download.many': 'Descargando {count} archivos…',
  'op.deleteLocal.one': "Eliminando '{name}'…",
  'op.deleteLocal.many': 'Eliminando {count} elementos…',
  'op.deleteRemote.one': "Eliminando '{name}' del servidor…",
  'op.deleteRemote.many': 'Eliminando {count} elementos del servidor…',
  'op.mkdirLocal.one': "Creando '{name}'…",
  'op.mkdirLocal.many': 'Creando {count} carpetas…',
  'op.mkdirRemote.one': "Creando '{name}' en el servidor…",
  'op.mkdirRemote.many': 'Creando {count} carpetas en el servidor…',
  'op.verify.one': "Comparando '{name}'…",
  'op.verify.many': 'Comparando {count} archivos…',

  // Progress
  'progress.bytes': '{done} de {total}',
  'progress.bytesWithSpeed': '{done} de {total} · {speed}/s',
  'progress.count.one': '{done} de {total} elemento',
  'progress.count.many': '{done} de {total} elementos',

  // Overall / tray status
  'overall.none': 'No se está sincronizando ninguna carpeta.',
  'overall.syncingOne': "Sincronizando '{name}'…",
  'overall.syncingMany': 'Sincronizando {count} carpetas…',
  'overall.paused': 'La sincronización está en pausa.',
  'overall.offlineOne': "No se pudo conectar a '{remote}'.",
  'overall.offlineMany': 'No se pudo conectar a {count} servidores.',
  'overall.awaiting': 'Esperando comprobaciones de sincronización…',
  'overall.done': 'Todos los archivos están sincronizados.',
  'tray.tooltip': 'Alto — {message}',
  'tray.pauseAll': 'Pausar todo',
  'tray.resumeAll': 'Reanudar todo',

  // Attention / conflicts / issues
  'attention.one': '1 elemento requiere tu atención.',
  'attention.many': '{count} elementos requieren tu atención.',
  'conflict.typeMismatch': "'{name}' es un archivo en un lado y una carpeta en el otro.",
  'conflict.bothCreated': "Se añadieron elementos distintos llamados '{name}' aquí y en el servidor.",
  'conflict.bothModified': "'{name}' se modificó tanto aquí como en el servidor desde la última sincronización.",
  'issue.massDeletion.local.title': 'Se eliminaron {count} archivos en el servidor',
  'issue.massDeletion.local.subtitle': 'Confirma antes de que también se eliminen en este equipo.',
  'issue.massDeletion.remote.title': 'Se eliminaron {count} archivos en este equipo',
  'issue.massDeletion.remote.subtitle': 'Confirma antes de que también se eliminen en el servidor.',

  'notice.massDeletion.local':
    'Se eliminaron {count} archivos en el servidor. Confirma antes de que también se eliminen en {where}.',
  'notice.massDeletion.remote':
    'Se eliminaron {count} archivos en {where}. Confirma antes de que también se eliminen en el servidor.',
  'notice.conflict.one': "'{name}' se modificó tanto aquí como en el servidor.",
  'notice.conflict.many': '{count} archivos se modificaron tanto aquí como en el servidor.',
  'notice.title.deletions': 'Confirmar eliminaciones',
  'notice.title.conflict': 'Conflicto de sincronización en {where}',
  'notice.title.conflicts': 'Conflictos de sincronización en {where}',

  // Validation
  'validation.remoteName.required': 'Se requiere un nombre.',
  'validation.remoteName.exists': 'El nombre ya existe.',
  'validation.remoteName.invalid':
    "Nombre no válido. Los nombres deben:\n- Contener solo números, letras, '_', '-', '.' y espacios\n- No empezar por '-' ni por un espacio\n- No terminar en un espacio",
  'validation.serverUrl.required': 'Se requiere la URL del servidor.',
  'validation.serverUrl.invalid': 'URL del servidor no válida ({reason}).',
  'validation.serverUrl.invalidFallback': 'URL no válida',
  'validation.serverUrl.unknownScheme': 'URL del servidor no válida (esquema desconocido {scheme}).',
  'validation.serverUrl.noDomain': 'URL del servidor no válida (no se especificó ningún dominio).',
  'validation.serverUrl.hasPassword': 'URL del servidor no válida (se especificó una contraseña).',
  'validation.serverUrl.davSuffix': "No incluyas '{suffix}' como parte de la URL.",
  'validation.totp.digitsOnly': 'El código 2FA introducido no es válido (solo debe contener dígitos).',
  'validation.totp.length': 'El código 2FA introducido no es válido (debe tener 6 dígitos).',
  'validation.jottacloudToken.invalid':
    'Este no es un token de inicio de sesión personal. Copia el token completo e inténtalo de nuevo.',
  'validation.select.required': 'Elige una de las opciones.',
  'validation.field.required': 'Este campo es obligatorio.',
  'validation.oauth.missingSecret': 'Introduce un Client Secret para usar un cliente personalizado.',
  'validation.oauth.missingId': 'Introduce un Client ID para usar un cliente personalizado.',
  'validation.exclusion.empty': 'El patrón no puede estar vacío.',
  'validation.exclusion.lineBreaks': 'El patrón no puede contener saltos de línea.',
  'validation.exclusion.leadingSpace': 'El patrón no puede empezar por un espacio.',
  'validation.exclusion.unclosedBracket': "El patrón tiene un '[' sin cerrar.",

  // Main process
  'main.backgroundNotice': 'Alto sigue sincronizando en segundo plano. Usa Salir en el menú para detenerlo.',
  'main.selectFolderTitle': 'Elegir una carpeta',
  'main.rcloneNotRunning': 'Alto no se está ejecutando',
  'main.rcloneTooOld': 'rclone {version} es demasiado antiguo para Alto. Instala rclone 1.70 o posterior.',
  'main.rcloneExited':
    'rclone se detuvo inesperadamente (código de salida {code}). Reinicia Alto para seguir sincronizando.',

  // Shell / App.tsx
  'menu.preferences': 'Preferencias',
  'menu.about': 'Acerca de Alto',
  'menu.quit': 'Salir',
  'menu.mainTooltip': 'Menú principal',
  'menu.accountTooltip': 'Menú de la cuenta',
  'menu.folderTooltip': 'Menú de la carpeta',
  'sidebar.addAccount': 'Añadir cuenta',
  'sidebar.toggleTooltip': 'Mostrar u ocultar barra lateral',

  'remote.addFolder': 'Añadir carpeta…',
  'remote.removeAccount': 'Quitar cuenta…',
  'remote.removeConfirm.heading': "¿Quitar '{name}'?",
  'remote.removeConfirm.body':
    'Sus carpetas dejarán de sincronizarse. No se elimina ningún archivo en este equipo ni en el servidor.',
  'remote.removedToast': "Se quitó '{name}'",

  'folder.openFolder': 'Abrir carpeta',
  'folder.resumeSyncing': 'Reanudar sincronización',
  'folder.pauseSyncing': 'Pausar sincronización',
  'folder.stopSyncingMenu': 'Detener sincronización…',
  'folder.stopSyncingButton': 'Detener sincronización',
  'folder.stopConfirm.heading': "¿Detener la sincronización de '{name}'?",
  'folder.stopConfirm.body':
    "'{local}' y '{remote}' dejarán de mantenerse sincronizadas. No se eliminará ningún archivo y puedes volver a añadir la carpeta en cualquier momento.",

  'errorBoundary.body':
    'Se produjo un error desconocido durante la ejecución. Este es un problema interno de Alto y debería notificarse.\n\nEl siguiente seguimiento puede ayudar a depurar el problema; ten en cuenta que puede contener información como tokens o claves de inicio de sesión, así que evita publicarlo:',

  // FolderList
  'folderList.emptyTitle': 'No hay carpetas sincronizadas',
  'folderList.emptyDescription': 'Elige una carpeta de este equipo para mantenerla sincronizada con {remote}.',
  'folderList.addFolder': 'Añadir carpeta',
  'folderList.usageUsedTotal': '{used} de {total} usados',
  'folderList.usageUsed': '{used} usados',
  'folderList.title': 'Carpetas',

  // FolderPage
  'folderPage.exclusions.title': 'Exclusiones de archivos/carpetas',
  'folderPage.exclusions.description':
    'Los archivos y carpetas coincidentes no se sincronizan. Los patrones usan la sintaxis de .gitignore (como *.tmp o build/) y se comparten con todos los dispositivos que sincronizan esta carpeta.',
  'folderPage.exclusions.addTooltip': 'Añadir exclusión',
  'folderPage.exclusions.pattern': 'Patrón',
  'folderPage.exclusions.saveError': 'No se pudieron guardar las exclusiones: {error}',
  'folderPage.issues.title': 'Problemas',
  'folderPage.issues.description': 'Estos elementos requieren tu atención antes de poder sincronizarse.',
  'folderPage.details.title': 'Detalles',
  'folderPage.details.localFolder': 'Carpeta local',
  'folderPage.details.remoteFolder': 'Carpeta remota',
  'folderPage.footerNote':
    'Los archivos locales eliminados se mueven a la papelera. Los archivos modificados en ambos lados nunca se sobrescriben sin preguntar.',

  // AddFolderDialog
  'addFolder.title': 'Añadir carpeta',
  'addFolder.localTitle': 'Carpeta local',
  'addFolder.localDescription': 'La carpeta en este equipo que se mantendrá sincronizada.',
  'addFolder.folderLabel': 'Carpeta',
  'addFolder.chooseFolderTooltip': 'Elegir una carpeta',
  'addFolder.remoteTitle': 'Carpeta remota',
  'addFolder.remoteDescription': 'La carpeta en {remote} con la que mantenerla sincronizada.',
  'addFolder.newFolderTooltip': 'Nueva carpeta',
  'addFolder.newFolderHeading': 'Nueva carpeta',
  'addFolder.newFolderBody': "En '/{dir}' en {remote}.",
  'addFolder.newFolderName': 'Nombre de la carpeta',
  'addFolder.newFolderSlashError': 'Los nombres de carpeta no pueden contener “/”.',
  'addFolder.newFolderExistsError': 'Ya existe una carpeta con ese nombre.',
  'addFolder.syncingToast': "Sincronizando '{name}'",
  'addFolder.loadingFolders': 'Cargando carpetas…',

  // IssueDialog
  'issue.item.missing': 'Faltante',
  'issue.item.folder': 'Carpeta',
  'issue.item.file': '{size}, modificado el {when}',
  'issue.conflict.gone':
    'Ni el elemento local ni el remoto existen ya. Este error se eliminará ahora.',
  'issue.conflict.localOnly': 'Ahora solo existe el elemento local, por lo que se sincronizará con el servidor.',
  'issue.conflict.remoteOnly': 'Ahora solo existe el elemento remoto, por lo que se sincronizará con este equipo.',
  'issue.error.heading': '¿Descartar error?',
  'issue.error.body': '{message}\n\nVolverá a mostrarse si ocurre en la próxima sincronización.',
  'issue.massDeletion.localHeading': '¿Eliminar {count} archivos en este equipo?',
  'issue.massDeletion.remoteHeading': '¿Eliminar {count} archivos en el servidor?',
  'issue.massDeletion.localBody':
    'Se eliminaron {count} de {total} archivos sincronizados en el servidor. ¿Deseas eliminarlos aquí también o restaurarlos en el servidor?',
  'issue.massDeletion.remoteBody':
    'Se eliminaron {count} de {total} archivos sincronizados en este equipo. ¿Deseas eliminarlos en el servidor también o restaurarlos aquí?',
  'issue.massDeletion.deletingToast': 'Eliminando archivos…',
  'issue.massDeletion.restoringToast': 'Restaurando archivos…',
  'issue.conflict.heading': 'Elige qué versión conservar',
  'issue.conflict.keepRemote': 'Conservar remota',
  'issue.conflict.keepLocal': 'Conservar local',
  'issue.conflict.keepBoth': 'Conservar ambas',
  'issue.conflict.localLabel': 'Local: {description}',
  'issue.conflict.remoteLabel': 'Remoto: {description}',
  'issue.conflict.keepBothHint':
    '“Conservar ambas” renombra el archivo local para que ambas versiones se conserven en ambos lados.',
  'issue.conflict.savedCopyToast': "Se guardó tu versión como '{name}'",
  'issue.conflict.keptLocalToast': "Se conservó la versión local de '{path}'",
  'issue.conflict.keptRemoteToast': "Se conservó la versión remota de '{path}'",

  // LoginDialog
  'login.serverTypeTitle': 'Tipo de servidor',
  'login.serverTypeDescription': 'Elige dónde están almacenados los archivos que quieres sincronizar.',
  'login.auth.oauth': 'Iniciar sesión con el navegador',
  'login.auth.credentials': 'Iniciar sesión con contraseña',
  'login.googleSignIn': 'Iniciar sesión con Google',
  'login.nameLabel': 'Nombre',
  'login.browserSubtitle': 'Alto abrirá tu navegador para que inicies sesión en {provider}.',
  'login.credentialsSubtitle': 'Introduce los datos de tu cuenta de {provider}.',
  'login.advanced': 'Avanzado',
  'login.loggingIn': 'Iniciando sesión…',
  'login.logIn': 'Iniciar sesión',
  'login.authenticatingTitle': 'Autenticando en {provider}…',
  'login.verifyingDescription': 'Comprobando la conexión…',
  'login.browserWaitingDescription':
    'Sigue el enlace que se abrió en tu navegador y vuelve cuando hayas terminado.',
  'login.openLinkAgain': 'Abrir enlace de nuevo',
  'login.welcomeTitle': 'Bienvenido a Alto',
  'login.welcomeSubtitle': 'Vamos a configurarlo.',
  'login.addAccountTitle': 'Añadir cuenta',
  'login.oauth.customClientTitle': 'Cliente personalizado',
  'login.oauth.customClientDescription': 'Usa tu propio cliente OAuth en lugar del de Alto.',
  'login.oauth.customClientLink': 'Aprende cómo crear uno',
  'login.jottacloud.tokenTitle': 'Token de inicio de sesión',
  'login.jottacloud.tokenDescription':
    'Inicia sesión con un token personal desde la configuración de seguridad de tu cuenta en lugar de usar el navegador. Así podrás seguir conectado en las aplicaciones propias de Jottacloud en este equipo.',
  'login.jottacloud.tokenLink': 'Generar un token',

  // Provider fields
  'provider.field.url': 'URL del servidor',
  'provider.field.username': 'Usuario',
  'provider.field.password': 'Contraseña',
  'provider.field.totp': 'Código 2FA',
  'provider.field.clientId': 'Client ID',
  'provider.field.clientSecret': 'Client Secret',
  'provider.field.service': 'Servicio',
  'provider.field.loginToken': 'Token de inicio de sesión personal',

  // About & Preferences
  'about.comments': 'Mantén tus archivos sincronizados con la nube.',
  'about.appIconsBy': 'Iconos de la aplicación por',
  'about.providerLogos': 'Logotipos de proveedores',
  'preferences.title': 'Preferencias',
  'preferences.general': 'General',
  'preferences.runInBackground': 'Ejecutar en segundo plano',
  'preferences.runInBackgroundSubtitle': 'Iniciar Alto al iniciar sesión y seguir sincronizando sin ventana',
  'preferences.language': 'Idioma',
  'preferences.languageSystem': 'Predeterminado del sistema',
  'preferences.folderConcurrency': 'Carpetas simultáneas',
  'preferences.folderConcurrencySubtitle': 'Cuántas carpetas pueden sincronizarse al mismo tiempo',
  'preferences.transferConcurrency': 'Transferencias paralelas',
  'preferences.transferConcurrencySubtitle': 'Archivos subidos o descargados al mismo tiempo por carpeta',
  'preferences.version': 'Versión',
  'preferences.program': 'Programa',
  'preferences.configuration': 'Configuración',

  // Core action & login errors (alto.ts)
  'error.login.title': 'No se pudo iniciar sesión',
  'error.login.tls':
    'No se pudo establecer una conexión segura con el servidor. Comprueba que su certificado sea válido e inténtalo de nuevo.',
  'error.login.connect': 'No se pudo conectar al servidor. Comprueba tu conexión a internet e inténtalo de nuevo.',
  'error.login.notFound':
    'Se alcanzó el servidor, pero no se encontraron sus archivos allí. Comprueba la URL del servidor e inténtalo de nuevo.',
  'error.login.2fa': 'Se requiere un código 2FA para iniciar sesión en esta cuenta. Introdúcelo e inténtalo de nuevo.',
  'error.login.auth': 'No se pudo autenticar en el servidor. Comprueba tus credenciales e inténtalo de nuevo.',
  'error.login.jottacloudToken':
    'No se aceptó el token de inicio de sesión personal. Los tokens solo funcionan una vez; genera uno nuevo e inténtalo de nuevo.',
  'error.login.busy': 'Ya hay otro inicio de sesión en curso.',
  'error.login.cancelled': 'Inicio de sesión cancelado.',
  'error.login.oauthFailed': 'Hubo un problema al autenticar en {provider}',
  'error.folder.nameRequired': 'Introduce un nombre para la carpeta',
  'error.folder.createFailed': "No se pudo crear '/{folder}'",
  'error.folder.localRelativeTitle': 'Introduce la ruta completa de la carpeta local',
  'error.folder.localRelativeBody': 'La ruta debe empezar por “/” o “~”.',
  'error.folder.remoteMissing': "Falta el remoto '{remote}' en la configuración de rclone.",
  'error.folder.localMissing': 'La carpeta local no existe',
  'error.folder.localNotDir': 'La ruta local es un archivo, no una carpeta',
  'error.folder.localRoot': 'La carpeta raíz no se puede sincronizar.',
  'error.folder.localHomeTitle': 'Tu carpeta personal no se puede sincronizar directamente.',
  'error.folder.localHomeBody': 'Elige una subcarpeta dentro de ella, como Documentos.',
  'error.folder.localProtectedTitle': 'Esta carpeta contiene los datos internos de Alto y no se puede sincronizar.',
  'error.folder.localProtectedBody':
    'Elige una carpeta diferente para que Alto no sincronice su propia configuración o caché.',
  'error.folder.duplicate': 'Estas carpetas ya se están sincronizando',
  'error.folder.localOverlap': "'{path}' se superpone con una carpeta que ya se está sincronizando.",
  'error.folder.remoteOverlap': "'/{path}' se superpone con una carpeta remota que ya se está sincronizando.",
  'error.folder.overlapBody': 'Las carpetas sincronizadas no pueden estar una dentro de la otra.',
  'error.folder.remoteNotDir': 'La ruta remota es un archivo, no una carpeta',
  'error.folder.remoteCheck': 'No se pudo comprobar la carpeta remota',
  'error.folder.unknown': "Carpeta desconocida '{id}'",
  'error.conflict.resolveFailed': "No se pudo resolver el conflicto de '{path}'.",
};
