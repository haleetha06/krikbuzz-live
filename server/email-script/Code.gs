// Runs in Google Apps Script, not on our server. It sends the app's emails from the Gmail account
// that owns the script. README.md says how to set it up. The secret is a script property there.
function doPost(e) {
  const { secret, to, subject, text } = JSON.parse(e.postData.contents);
  const expected = PropertiesService.getScriptProperties().getProperty('SECRET');
  const ok = Boolean(expected) && secret === expected;
  if (ok) MailApp.sendEmail({ to, subject, body: text, name: 'Krikbuzz Live' });
  return ContentService.createTextOutput(ok ? 'sent' : 'refused');
}
