import type { Messages } from './index.ts';

export const ptBR: Messages = {
  // Common / actions
  'common.cancel': 'Cancelar',
  'common.ok': 'OK',
  'common.add': 'Adicionar',
  'common.create': 'Criar',
  'common.remove': 'Remover',
  'common.delete': 'Excluir',
  'common.restore': 'Restaurar',
  'common.dismiss': 'Dispensar',
  'common.quit': 'Sair',
  'common.open': 'Abrir',
  'common.syncNow': 'Sincronizar agora',
  'common.unknownError': 'Erro desconhecido',

  // Time
  'time.justNow': 'agora mesmo',
  'time.lastChecked': 'Última verificação {time}',

  // Folder / sync status
  'status.checking': 'Verificando alterações…',
  'status.checkingDetail': 'Analisando arquivos locais e remotos…',
  'status.syncing': 'Sincronizando…',
  'status.syncingItems': 'Sincronizando {count} itens…',
  'status.offline': 'Não foi possível conectar ao servidor. Tentando novamente…',
  'status.errorFallback': 'Ocorreu um erro.',
  'status.paused': 'A sincronização está pausada.',
  'status.awaiting': 'Aguardando verificação de sincronização…',
  'status.synced': 'Os arquivos estão sincronizados.',

  // Transfer operations
  'op.upload.one': "Enviando '{name}'…",
  'op.upload.many': 'Enviando {count} arquivos…',
  'op.download.one': "Baixando '{name}'…",
  'op.download.many': 'Baixando {count} arquivos…',
  'op.deleteLocal.one': "Removendo '{name}'…",
  'op.deleteLocal.many': 'Removendo {count} itens…',
  'op.deleteRemote.one': "Removendo '{name}' do servidor…",
  'op.deleteRemote.many': 'Removendo {count} itens do servidor…',
  'op.mkdirLocal.one': "Criando '{name}'…",
  'op.mkdirLocal.many': 'Criando {count} pastas…',
  'op.mkdirRemote.one': "Criando '{name}' no servidor…",
  'op.mkdirRemote.many': 'Criando {count} pastas no servidor…',
  'op.verify.one': "Comparando '{name}'…",
  'op.verify.many': 'Comparando {count} arquivos…',

  // Progress
  'progress.bytes': '{done} de {total}',
  'progress.bytesWithSpeed': '{done} de {total} · {speed}/s',
  'progress.count.one': '{done} de {total} item',
  'progress.count.many': '{done} de {total} itens',

  // Overall / tray status
  'overall.none': 'Nenhuma pasta está sendo sincronizada.',
  'overall.syncingOne': "Sincronizando '{name}'…",
  'overall.syncingMany': 'Sincronizando {count} pastas…',
  'overall.paused': 'A sincronização está pausada.',
  'overall.offlineOne': "Não foi possível conectar a '{remote}'.",
  'overall.offlineMany': 'Não foi possível conectar a {count} servidores.',
  'overall.awaiting': 'Aguardando verificações de sincronização…',
  'overall.done': 'Todos os arquivos estão sincronizados.',
  'tray.tooltip': 'Alto — {message}',
  'tray.pauseAll': 'Pausar tudo',
  'tray.resumeAll': 'Retomar tudo',

  // Attention / conflicts / issues
  'attention.one': '1 item precisa da sua atenção.',
  'attention.many': '{count} itens precisam da sua atenção.',
  'conflict.typeMismatch': "'{name}' é um arquivo de um lado e uma pasta do outro.",
  'conflict.bothCreated': "Itens diferentes chamados '{name}' foram adicionados aqui e no servidor.",
  'conflict.bothModified': "'{name}' foi alterado tanto aqui quanto no servidor desde a última sincronização.",
  'issue.massDeletion.local.title': '{count} arquivos foram excluídos no servidor',
  'issue.massDeletion.local.subtitle': 'Confirme antes que também sejam excluídos neste computador.',
  'issue.massDeletion.remote.title': '{count} arquivos foram excluídos neste computador',
  'issue.massDeletion.remote.subtitle': 'Confirme antes que também sejam excluídos no servidor.',

  'notice.massDeletion.local':
    '{count} arquivos foram excluídos no servidor. Confirme antes que também sejam excluídos em {where}.',
  'notice.massDeletion.remote':
    '{count} arquivos foram excluídos em {where}. Confirme antes que também sejam excluídos no servidor.',
  'notice.conflict.one': "'{name}' foi alterado tanto aqui quanto no servidor.",
  'notice.conflict.many': '{count} arquivos foram alterados tanto aqui quanto no servidor.',
  'notice.title.deletions': 'Confirmar exclusões',
  'notice.title.conflict': 'Conflito de sincronização em {where}',
  'notice.title.conflicts': 'Conflitos de sincronização em {where}',

  // Validation
  'validation.remoteName.required': 'Um nome é obrigatório.',
  'validation.remoteName.exists': 'Esse nome já existe.',
  'validation.remoteName.invalid':
    "Nome inválido. Os nomes devem:\n- Conter apenas números, letras, '_', '-', '.' e espaços\n- Não começar com '-' ou espaço\n- Não terminar com espaço",
  'validation.serverUrl.required': 'A URL do servidor é obrigatória.',
  'validation.serverUrl.invalid': 'URL do servidor inválida ({reason}).',
  'validation.serverUrl.invalidFallback': 'URL inválida',
  'validation.serverUrl.unknownScheme': 'URL do servidor inválida (esquema desconhecido {scheme}).',
  'validation.serverUrl.noDomain': 'URL do servidor inválida (nenhum domínio especificado).',
  'validation.serverUrl.hasPassword': 'URL do servidor inválida (uma senha foi informada).',
  'validation.serverUrl.davSuffix': "Não inclua '{suffix}' como parte da URL.",
  'validation.totp.digitsOnly': 'O código 2FA informado é inválido (deve conter apenas dígitos).',
  'validation.totp.length': 'O código 2FA informado é inválido (deve ter 6 dígitos).',
  'validation.jottacloudToken.invalid':
    'Este não é um token de login pessoal. Copie o token inteiro e tente novamente.',
  'validation.select.required': 'Escolha uma das opções.',
  'validation.field.required': 'Este campo é obrigatório.',
  'validation.oauth.missingSecret': 'Informe um Client Secret para usar um cliente personalizado.',
  'validation.oauth.missingId': 'Informe um Client ID para usar um cliente personalizado.',
  'validation.exclusion.empty': 'O padrão não pode ficar vazio.',
  'validation.exclusion.lineBreaks': 'O padrão não pode conter quebras de linha.',
  'validation.exclusion.leadingSpace': 'O padrão não pode começar com espaço.',
  'validation.exclusion.unclosedBracket': "O padrão tem um '[' sem fechamento.",

  // Main process
  'main.backgroundNotice': 'O Alto continua sincronizando em segundo plano. Use Sair no menu para encerrá-lo.',
  'main.selectFolderTitle': 'Escolher uma pasta',
  'main.rcloneNotRunning': 'O Alto não está em execução',
  'main.rcloneTooOld': 'O rclone {version} é muito antigo para o Alto. Instale o rclone 1.70 ou mais recente.',
  'main.rcloneExited':
    'O rclone parou inesperadamente (código de saída {code}). Reinicie o Alto para continuar sincronizando.',

  // Shell / App.tsx
  'menu.preferences': 'Preferências',
  'menu.about': 'Sobre o Alto',
  'menu.quit': 'Sair',
  'menu.mainTooltip': 'Menu principal',
  'menu.accountTooltip': 'Menu da conta',
  'menu.folderTooltip': 'Menu da pasta',
  'sidebar.addAccount': 'Adicionar conta',
  'sidebar.toggleTooltip': 'Alternar barra lateral',

  'remote.addFolder': 'Adicionar pasta…',
  'remote.removeAccount': 'Remover conta…',
  'remote.removeConfirm.heading': "Remover '{name}'?",
  'remote.removeConfirm.body':
    'As pastas desta conta deixarão de ser sincronizadas. Nenhum arquivo será excluído neste computador ou no servidor.',
  'remote.removedToast': "'{name}' removida",

  'folder.openFolder': 'Abrir pasta',
  'folder.resumeSyncing': 'Retomar sincronização',
  'folder.pauseSyncing': 'Pausar sincronização',
  'folder.stopSyncingMenu': 'Parar sincronização…',
  'folder.stopSyncingButton': 'Parar sincronização',
  'folder.stopConfirm.heading': "Parar de sincronizar '{name}'?",
  'folder.stopConfirm.body':
    "'{local}' e '{remote}' não serão mais mantidas em sincronia. Nenhum arquivo será excluído e você pode adicionar a pasta novamente a qualquer momento.",

  'errorBoundary.body':
    'Ocorreu um erro desconhecido durante a execução. Este é um problema interno do Alto e deve ser reportado.\n\nO rastreamento abaixo pode ajudar a depurar o problema — observe que ele pode conter informações como tokens ou chaves de login, portanto evite publicá-lo:',

  // FolderList
  'folderList.emptyTitle': 'Nenhuma pasta sincronizada',
  'folderList.emptyDescription': 'Escolha uma pasta neste computador para manter sincronizada com {remote}.',
  'folderList.addFolder': 'Adicionar pasta',
  'folderList.usageUsedTotal': '{used} de {total} usados',
  'folderList.usageUsed': '{used} usados',
  'folderList.title': 'Pastas',

  // FolderPage
  'folderPage.exclusions.title': 'Exclusões de arquivos/pastas',
  'folderPage.exclusions.description':
    'Arquivos e pastas correspondentes não são sincronizados. Os padrões usam a sintaxe do .gitignore (como *.tmp ou build/) e são compartilhados com todos os dispositivos que sincronizam esta pasta.',
  'folderPage.exclusions.addTooltip': 'Adicionar exclusão',
  'folderPage.exclusions.pattern': 'Padrão',
  'folderPage.exclusions.saveError': 'Não foi possível salvar as exclusões: {error}',
  'folderPage.issues.title': 'Problemas',
  'folderPage.issues.description': 'Estes itens precisam da sua atenção antes de serem sincronizados.',
  'folderPage.details.title': 'Detalhes',
  'folderPage.details.localFolder': 'Pasta local',
  'folderPage.details.remoteFolder': 'Pasta remota',
  'folderPage.footerNote':
    'Arquivos locais excluídos são movidos para a lixeira. Arquivos alterados em ambos os lados nunca são sobrescritos sem perguntar.',

  // AddFolderDialog
  'addFolder.title': 'Adicionar pasta',
  'addFolder.localTitle': 'Pasta local',
  'addFolder.localDescription': 'A pasta neste computador para manter sincronizada.',
  'addFolder.folderLabel': 'Pasta',
  'addFolder.chooseFolderTooltip': 'Escolher uma pasta',
  'addFolder.remoteTitle': 'Pasta remota',
  'addFolder.remoteDescription': 'A pasta em {remote} com a qual manter sincronizada.',
  'addFolder.newFolderTooltip': 'Nova pasta',
  'addFolder.newFolderHeading': 'Nova pasta',
  'addFolder.newFolderBody': "Em '/{dir}' em {remote}.",
  'addFolder.newFolderName': 'Nome da pasta',
  'addFolder.newFolderSlashError': 'Os nomes de pasta não podem conter “/”.',
  'addFolder.newFolderExistsError': 'Já existe uma pasta com esse nome.',
  'addFolder.syncingToast': "Sincronizando '{name}'",
  'addFolder.loadingFolders': 'Carregando pastas…',

  // IssueDialog
  'issue.item.missing': 'Ausente',
  'issue.item.folder': 'Pasta',
  'issue.item.file': '{size}, modificado em {when}',
  'issue.conflict.gone':
    'Nem o item local nem o item remoto existem mais. Este erro será removido agora.',
  'issue.conflict.localOnly': 'Apenas o item local existe agora, então ele será sincronizado com o servidor.',
  'issue.conflict.remoteOnly':
    'Apenas o item remoto existe agora, então ele será sincronizado com este computador.',
  'issue.error.heading': 'Dispensar erro?',
  'issue.error.body': '{message}\n\nEle será exibido novamente se ocorrer na próxima sincronização.',
  'issue.massDeletion.localHeading': 'Excluir {count} arquivos neste computador?',
  'issue.massDeletion.remoteHeading': 'Excluir {count} arquivos no servidor?',
  'issue.massDeletion.localBody':
    '{count} de {total} arquivos sincronizados foram excluídos no servidor. Deseja excluí-los aqui também ou restaurá-los no servidor?',
  'issue.massDeletion.remoteBody':
    '{count} de {total} arquivos sincronizados foram excluídos neste computador. Deseja excluí-los no servidor também ou restaurá-los aqui?',
  'issue.massDeletion.deletingToast': 'Excluindo arquivos…',
  'issue.massDeletion.restoringToast': 'Restaurando arquivos…',
  'issue.conflict.heading': 'Escolha qual versão manter',
  'issue.conflict.keepRemote': 'Manter remota',
  'issue.conflict.keepLocal': 'Manter local',
  'issue.conflict.keepBoth': 'Manter ambas',
  'issue.conflict.localLabel': 'Local: {description}',
  'issue.conflict.remoteLabel': 'Remoto: {description}',
  'issue.conflict.keepBothHint':
    '“Manter ambas” renomeia o arquivo local, para que as duas versões sejam mantidas nos dois lados.',
  'issue.conflict.savedCopyToast': "Sua versão foi salva como '{name}'",
  'issue.conflict.keptLocalToast': "Versão local de '{path}' mantida",
  'issue.conflict.keptRemoteToast': "Versão remota de '{path}' mantida",

  // LoginDialog
  'login.serverTypeTitle': 'Tipo de servidor',
  'login.serverTypeDescription': 'Escolha onde estão armazenados os arquivos que você deseja sincronizar.',
  'login.auth.oauth': 'Entrar pelo navegador',
  'login.auth.credentials': 'Entrar com senha',
  'login.googleSignIn': 'Entrar com o Google',
  'login.nameLabel': 'Nome',
  'login.browserSubtitle': 'O Alto abrirá seu navegador para que você possa entrar em {provider}.',
  'login.credentialsSubtitle': 'Informe os dados da sua conta {provider}.',
  'login.advanced': 'Avançado',
  'login.loggingIn': 'Entrando…',
  'login.logIn': 'Entrar',
  'login.authenticatingTitle': 'Autenticando em {provider}…',
  'login.verifyingDescription': 'Verificando a conexão…',
  'login.browserWaitingDescription':
    'Siga o link aberto no seu navegador e volte aqui quando terminar.',
  'login.openLinkAgain': 'Abrir link novamente',
  'login.welcomeTitle': 'Bem-vindo ao Alto',
  'login.welcomeSubtitle': 'Vamos configurar tudo.',
  'login.addAccountTitle': 'Adicionar conta',
  'login.oauth.customClientTitle': 'Cliente personalizado',
  'login.oauth.customClientDescription': 'Use seu próprio cliente OAuth em vez do cliente do Alto.',
  'login.oauth.customClientLink': 'Saiba como criar um',
  'login.jottacloud.tokenTitle': 'Token de login',
  'login.jottacloud.tokenDescription':
    'Entre com um token de login pessoal das configurações de segurança da sua conta em vez do navegador. Isso permite que você continue conectado aos aplicativos da Jottacloud neste computador.',
  'login.jottacloud.tokenLink': 'Gerar um token',

  // Provider fields
  'provider.field.url': 'URL do servidor',
  'provider.field.username': 'Usuário',
  'provider.field.password': 'Senha',
  'provider.field.totp': 'Código 2FA',
  'provider.field.clientId': 'Client ID',
  'provider.field.clientSecret': 'Client Secret',
  'provider.field.service': 'Serviço',
  'provider.field.loginToken': 'Token de login pessoal',

  // About & Preferences
  'about.comments': 'Mantenha seus arquivos sincronizados com a nuvem.',
  'about.appIconsBy': 'Ícones do aplicativo por',
  'about.providerLogos': 'Logotipos dos provedores',
  'preferences.title': 'Preferências',
  'preferences.general': 'Geral',
  'preferences.runInBackground': 'Executar em segundo plano',
  'preferences.runInBackgroundSubtitle': 'Iniciar o Alto ao fazer login e continuar sincronizando sem janela aberta',
  'preferences.language': 'Idioma',
  'preferences.languageSystem': 'Padrão do sistema',
  'preferences.folderConcurrency': 'Pastas simultâneas',
  'preferences.folderConcurrencySubtitle': 'Quantas pastas podem sincronizar ao mesmo tempo',
  'preferences.transferConcurrency': 'Transferências paralelas',
  'preferences.transferConcurrencySubtitle': 'Arquivos enviados ou baixados ao mesmo tempo por pasta',
  'preferences.version': 'Versão',
  'preferences.program': 'Programa',
  'preferences.configuration': 'Configuração',

  // Core action & login errors (alto.ts)
  'error.login.title': 'Não foi possível entrar',
  'error.login.tls':
    'Não foi possível estabelecer uma conexão segura com o servidor. Verifique se o certificado é válido e tente novamente.',
  'error.login.connect': 'Não foi possível conectar ao servidor. Verifique sua conexão com a internet e tente novamente.',
  'error.login.notFound':
    'O servidor foi encontrado, mas seus arquivos não estão lá. Verifique a URL do servidor e tente novamente.',
  'error.login.2fa': 'Um código 2FA é obrigatório para entrar nesta conta. Informe um e tente novamente.',
  'error.login.auth': 'Não foi possível autenticar no servidor. Verifique suas credenciais e tente novamente.',
  'error.login.jottacloudToken':
    'O token de login pessoal não foi aceito. Os tokens funcionam apenas uma vez, então gere um novo e tente novamente.',
  'error.login.busy': 'Outro login já está em andamento.',
  'error.login.cancelled': 'Login cancelado.',
  'error.login.oauthFailed': 'Houve um problema ao autenticar em {provider}',
  'error.folder.nameRequired': 'Informe um nome para a pasta',
  'error.folder.createFailed': "Não foi possível criar '/{folder}'",
  'error.folder.localRelativeTitle': 'Informe o caminho completo da pasta local',
  'error.folder.localRelativeBody': 'O caminho precisa começar com “/” ou “~”.',
  'error.folder.remoteMissing': "A conta '{remote}' está ausente na configuração do rclone.",
  'error.folder.localMissing': 'A pasta local não existe',
  'error.folder.localNotDir': 'O caminho local é um arquivo, não uma pasta',
  'error.folder.localRoot': 'A pasta raiz não pode ser sincronizada.',
  'error.folder.localHomeTitle': 'Sua pasta pessoal não pode ser sincronizada diretamente.',
  'error.folder.localHomeBody': 'Escolha uma subpasta dentro dela, como Documentos.',
  'error.folder.localProtectedTitle': 'Esta pasta contém os dados internos do Alto e não pode ser sincronizada.',
  'error.folder.localProtectedBody':
    'Escolha uma pasta diferente para que o Alto não sincronize sua própria configuração ou cache.',
  'error.folder.duplicate': 'Essas pastas já estão sendo sincronizadas',
  'error.folder.localOverlap': "'{path}' se sobrepõe a '{existing}', que já está sendo sincronizada.",
  'error.folder.remoteOverlap': "'/{path}' se sobrepõe a '{existing}', que já está sendo sincronizada.",
  'error.folder.overlapBody': 'Pastas sincronizadas não podem ficar uma dentro da outra.',
  'error.folder.remoteNotDir': 'O caminho remoto é um arquivo, não uma pasta',
  'error.folder.remoteCheck': 'Não foi possível verificar a pasta remota',
  'error.folder.unknown': "Pasta desconhecida '{id}'",
  'error.conflict.resolveFailed': "Não foi possível resolver o conflito de '{path}'.",
};
