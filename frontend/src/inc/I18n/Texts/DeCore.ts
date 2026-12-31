/**
 * German texts: shell, login, navigation, home, inbox, dashboard, language menu, status values, server field errors.
 */
export const DE_CORE: Readonly<Record<string, string>> = {
    'Language': 'Sprache',

    // login
    'Login': 'Anmeldung',
    'Sign in to start your session': 'Melden Sie sich an, um Ihre Sitzung zu starten',
    'User name': 'Benutzername',
    'Password': 'Passwort',
    'Sign In': 'Anmelden',
    'Please enter user name and password.': 'Bitte Benutzername und Passwort eingeben.',

    // menu (sidebar titles go through bambooo LangText) and navbar
    'Dashboard': 'Dashboard',
    'Home': 'Startseite',
    'Inbox': 'Posteingang',
    'Workflows': 'Workflows',
    'Processes': 'Prozesse',
    'Credentials': 'Zugangsdaten',
    'Peers': 'Peers',
    'Plugins': 'Plugins',
    'Users': 'Benutzer',
    'Change password': 'Passwort ändern',
    'Logout': 'Abmelden',
    'Log out of FlowTree Node?': 'Von FlowTree Node abmelden?',

    // task bell
    'Tasks': 'Aufgaben',
    'Newest tasks': 'Neueste Aufgaben',
    'No open tasks': 'Keine offenen Aufgaben',
    'Open inbox': 'Posteingang öffnen',
    'Tasks: %d mine, %d in the queue': 'Aufgaben: %d meine, %d in der Warteschlange',
    'Tasks: %d mine, %d in the queue, %d overdue': 'Aufgaben: %d meine, %d in der Warteschlange, %d überfällig',
    'due %s': 'fällig %s',

    // inbox
    'Mine': 'Meine',
    'Queue': 'Warteschlange',
    'All': 'Alle',
    'Finished': 'Erledigt',
    'No tasks': 'Keine Aufgaben',
    'No finished tasks.': 'Keine erledigten Aufgaben.',
    'Nothing to do. Tasks assigned to you or claimed by you show up here.': 'Nichts zu tun. Aufgaben, die Ihnen zugewiesen sind oder die Sie übernommen haben, erscheinen hier.',
    'The queue is empty. Tasks of your groups and role that nobody claimed show up here.': 'Die Warteschlange ist leer. Aufgaben Ihrer Gruppen und Rolle, die niemand übernommen hat, erscheinen hier.',
    'No open tasks on this node.': 'Keine offenen Aufgaben auf diesem Knoten.',
    '%d of %d shown': '%d von %d angezeigt',
    'done by %s': 'erledigt von %s',
    'claimed by %s': 'übernommen von %s',
    'you': 'Ihnen',

    // home
    'My tasks': 'Meine Aufgaben',
    'Overdue': 'Überfällig',
    'My running processes': 'Meine laufenden Prozesse',
    'Nothing to do': 'Nichts zu tun',
    'New tasks for you or your groups show up here.': 'Neue Aufgaben für Sie oder Ihre Gruppen erscheinen hier.',
    'Start a workflow': 'Workflow starten',
    'No workflow to start': 'Kein Workflow zum Starten',
    'Workflows show up here when you have a start permission for them.': 'Workflows erscheinen hier, wenn Sie sie starten dürfen.',
    'Start': 'Starten',
    '%s: started': '%s: gestartet',
    'My processes': 'Meine Prozesse',
    'Ended': 'Beendet',
    'No processes': 'Keine Prozesse',
    'No ended processes.': 'Keine beendeten Prozesse.',
    'Processes you start show up here.': 'Prozesse, die Sie starten, erscheinen hier.',
    'started by %s': 'gestartet von %s',
    'started %s': 'gestartet %s',
    '%d open tasks': '%d offene Aufgaben',

    // dashboard layout
    'Edit layout': 'Layout bearbeiten',
    'Reset layout': 'Layout zurücksetzen',

    // operator dashboard
    '%d days': '%d Tage',
    'Active processes': 'Aktive Prozesse',
    '%d running, %d waiting': '%d laufend, %d wartend',
    'Processes started': 'Gestartete Prozesse',
    'Processes failed': 'Fehlgeschlagene Prozesse',
    'vs. previous %d days': 'ggü. den %d Tagen davor',
    'Open user tasks': 'Offene Benutzeraufgaben',
    '%d claimed, %d overdue': '%d übernommen, %d überfällig',
    'Average task time': 'Mittlere Bearbeitungszeit',
    '%d tasks done': '%d Aufgaben erledigt',
    'Processes per status': 'Prozesse nach Status',
    'Runs per day': 'Läufe pro Tag',
    'Started': 'Gestartet',
    'Failed': 'Fehlgeschlagen',
    'Node': 'Knoten',
    'Node id': 'Knoten-ID',
    'Version': 'Version',
    'Uptime': 'Laufzeit',
    'Entry types': 'Elementtypen',
    'Execution queue': 'Ausführungswarteschlange',
    'Ready': 'Bereit',
    'Delayed': 'Verzögert',
    'Pending (leased)': 'In Arbeit (geleast)',
    'Dead': 'Tot',

    // status values translated at runtime: process (flowtree ProcessStatus), task (TaskStatus), priority
    'new': 'neu',
    'running': 'läuft',
    'waiting': 'wartet',
    'ended': 'beendet',
    'failed': 'fehlgeschlagen',
    'aborted': 'abgebrochen',
    'open': 'offen',
    'claimed': 'übernommen',
    'done': 'erledigt',
    'expired': 'abgelaufen',
    'cancelled': 'storniert',
    'low': 'niedrig',
    'normal': 'normal',
    'high': 'hoch',

    // field errors of the server (flowtree FormValidator) not in bambooo
    'Expected a date': 'Ein Datum erwartet',
    'Expected a text': 'Ein Text erwartet',
    'Expected yes or no': 'Ja oder Nein erwartet',
    'Not one of the choices': 'Keine der Auswahlmöglichkeiten'
};