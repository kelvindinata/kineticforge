// Run from the repository root after staging. Inspects only the Git index.
// Never print matching lines or values (including in hosted CI logs).
import { spawnSync } from 'node:child_process';

const forbidden = /^(?:\.env(?:$|[.-].*)|\.npmrc|\.netrc|\.pypirc|\.clasprc\.json|id_(?:rsa|ed25519|ecdsa)|.*\.(?:pem|pfx|p12|key|jks|keystore)|(?:.*service[-_]?account.*|.*firebase-adminsdk.*|credentials|client_secret.*)\.json)$/i;
const patterns = [
  '-----BEGIN ([A-Z0-9]+ )*PRIVATE KEY-----',
  '(github_pat_[[:alnum:]_]{50,}|gh[pousr]_[[:alnum:]_]{30,}|AKIA[A-Z0-9]{16}|GOCSPX-[[:alnum:]_-]{18,})',
  '(sk-(proj-)?[[:alnum:]_-]{25,}|sk_live_[[:alnum:]]{20,}|xox[baprs]-[[:alnum:]-]{20,}|sb_secret_[[:alnum:]_-]{15,})',
  '(MJK_API_TOKEN|MJK_TEAM_PROXY_TOKEN|MJK_SESSION_SECRET|GEMINI_API_KEY|OPENAI_API_KEY|CLIENT_SECRET)["\x27]?[[:space:]]*[:=][[:space:]]*["\x27]?[[:alnum:]_+/=.-]{20,}',
  'mjk_sec_[[:xdigit:]]{20}',
  '(postgres(ql)?|mongodb(\\+srv)?|mysql|redis)://[^/[:space:]:@]+:[^/[:space:]@]+@',
];
function git(args, noMatchOK = false) {
  const result = spawnSync('git', args, {encoding:'utf8', maxBuffer:32*1024*1024});
  if (result.status !== 0 && !(noMatchOK && result.status === 1)) {
    throw new Error('Security check could not read the Git index. Run from the repository root.');
  }
  return result.stdout.split('\0').filter(Boolean);
}
const files = git(['ls-files', '--cached', '-z']);
const blocked = files.filter(file => {
  const name = file.split('/').pop();
  return name !== '.env.example' && forbidden.test(name);
});
const matches = git(['grep','--cached','-I','-l','-z','-E',...patterns.flatMap(p=>['-e',p]),'--'], true);
const hits = new Set([...blocked,...matches]);
if (hits.size) {
  console.error('Review sensitive filenames or possible credentials. Values are redacted.');
  for (const file of hits) console.error('Check ' + JSON.stringify(file));
  process.exitCode = 1;
} else {
  console.log('Checked ' + files.length + ' tracked paths and high-confidence credential patterns.');
}
