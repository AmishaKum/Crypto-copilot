// Rule-based scam checker. Works without AI; the AI (if configured) only adds a plain-language explanation.
// Nothing the user submits is stored.

const KNOWN_DOMAINS = ["binance.com", "coindcx.com", "wazirx.com", "coinbase.com", "kraken.com", "zebpay.com", "mudrex.com",
  "coinswitch.co", "metamask.io", "trustwallet.com", "ledger.com", "trezor.io", "blockchain.com", "coingecko.com", "mempool.space"];
const RISKY_TLDS = ["xyz", "top", "click", "icu", "buzz", "live", "site", "online", "rest", "cyou", "vip", "work", "loan", "gq", "tk", "ml", "cf"];
const SHORTENERS = ["bit.ly", "tinyurl.com", "t.co", "cutt.ly", "is.gd", "rb.gy", "shorturl.at", "goo.gl", "ow.ly"];

/** Each rule: id, weight (risk points), pattern, title and why it matters. */
export const RULES = [
  { id: "guaranteed", weight: 35, re: /\b(guarantee[ds]?|guaranteed|risk[- ]?free|no risk|100% (safe|profit|returns?))\b/i,
    title: "Guaranteed or risk-free returns", why: "No real investment can guarantee profit. This is the most common sign of a scam." },
  { id: "high_returns", weight: 35, re: /\b\d{1,3}(\.\d+)?\s?%\s*(daily|per day|a day|weekly|per week|every day|per hour|monthly profit)|\b(double|triple|2x|3x|10x)\s+(your|ur)\s+(money|crypto|btc|bitcoin|investment|eth)/i,
    title: "Unrealistic returns", why: "Promises like 'x% daily' or 'double your money' are mathematically unsustainable and typical of Ponzi schemes." },
  { id: "giveaway", weight: 35, re: /\b(giveaway|give away|airdrop).{0,80}\b(send|deposit|transfer)\b|\bsend\b.{0,60}\b(receive|get)\b.{0,30}\b(back|double|2x)\b/i,
    title: "'Send crypto to receive more' giveaway", why: "Real giveaways never ask you to send money first. Anything you send is gone." },
  { id: "secrets", weight: 50, re: /\b(seed|recovery|secret|mnemonic|backup)\s*(phrase|words|key)|\b12[- ]word|\b24[- ]word|\bprivate key\b|\bwallet\s*(password|pin)\b|\botp\b/i,
    title: "Asks for your seed phrase, private key, password or OTP", why: "Legitimate companies, support staff and apps NEVER ask for these. Whoever has them can take everything." },
  { id: "remote", weight: 30, re: /\b(anydesk|teamviewer|rustdesk|quick ?support|screen ?share|remote access)\b/i,
    title: "Remote-access app requested", why: "Scammers use remote-access apps to take over your phone or computer and drain accounts." },
  { id: "urgency", weight: 15, re: /\b(urgent|immediately|act now|limited (time|slots?|offer)|only \d+ (hours?|minutes?|slots?|spots?) left|expires? (today|soon|in)|last chance|hurry)\b/i,
    title: "Pressure to act fast", why: "Urgency stops you from thinking or checking. Real opportunities don't disappear in minutes." },
  { id: "unlock_fee", weight: 35, re: /\b(pay|deposit|send)\b.{0,40}\b(fee|tax|charge|gas)\b.{0,40}\b(withdraw|unlock|release|activate|verify)|\b(withdrawal|unlock|activation|verification) (fee|tax)\b/i,
    title: "Pay a fee to withdraw or unlock funds", why: "Being asked to pay before you can withdraw 'profits' is a classic fake-platform scam (pig butchering)." },
  { id: "group", weight: 15, re: /\b(telegram|whatsapp|discord|signal)\b.{0,60}\b(group|channel|vip|signals?|mentor|expert|trading)\b|\bvip (signals?|group)\b/i,
    title: "Investment group or 'expert' on chat apps", why: "Pump-and-dump groups and fake mentors often operate through Telegram or WhatsApp." },
  { id: "impersonation", weight: 20, re: /\b(elon|musk|tesla|ceo of (binance|coindcx|wazirx)|cz\b|vitalik|mukesh ambani|ratan tata|rbi|sebi|income tax department)\b/i,
    title: "Uses a famous person or authority", why: "Scammers impersonate celebrities, CEOs and government bodies to look trustworthy." },
  { id: "support", weight: 20, re: /\b(customer|technical|wallet|account) (support|care|helpdesk)\b.{0,80}\b(verify|validate|sync|restore|suspend|locked|blocked)\b|\b(account|wallet) (will be )?(suspended|locked|blocked|deactivated)\b/i,
    title: "Fake support or 'your account will be suspended'", why: "Fake support messages try to scare you into 'verifying' your wallet on a phishing site." },
  { id: "romance", weight: 15, re: /\b(dear|darling|sweetheart|my love|honey)\b.{0,120}\b(invest|platform|trading|profit|crypto)\b/i,
    title: "Relationship mixed with investing", why: "Romance scams build trust first, then push a 'great investment platform'." },
  { id: "recovery", weight: 25, re: /\b(recover|retrieve|get back)\b.{0,40}\b(lost|stolen|scammed)\b.{0,40}\b(funds?|crypto|money|bitcoin)\b/i,
    title: "'Recovery service' for lost crypto", why: "Most crypto recovery services are scams that target people who were already scammed." },
];

const levenshtein = (a, b) => {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++)
    for (let j = 1; j <= b.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
};

export function extractUrls(text) {
  const found = text.match(/\b((https?:\/\/)?([a-z0-9-]+\.)+[a-z]{2,}(\/[^\s]*)?)/gi) || [];
  return [...new Set(found)].slice(0, 10).map((raw) => {
    try {
      const u = new URL(/^https?:\/\//i.test(raw) ? raw : `https://${raw}`);
      return { raw, host: u.hostname.toLowerCase(), https: /^https:\/\//i.test(raw) || !/^http:\/\//i.test(raw) };
    } catch {
      return null;
    }
  }).filter(Boolean);
}

/** Flags for one hostname: lookalikes of real exchanges, risky TLDs, shorteners, punycode, raw IPs. */
export function checkHost(host) {
  const flags = [];
  const base = host.replace(/^www\./, "");
  const official = KNOWN_DOMAINS.find((d) => base === d || base.endsWith(`.${d}`));
  if (official) return { official, flags };
  if (/^xn--|\.xn--/.test(base)) flags.push({ id: "punycode", weight: 30, title: `Disguised characters in "${host}"`, why: "Punycode domains can imitate real sites using look-alike letters." });
  if (/^\d{1,3}(\.\d{1,3}){3}$/.test(base)) flags.push({ id: "ip_url", weight: 25, title: "Link to a raw IP address", why: "Real companies use proper domain names, not numeric IP addresses." });
  if (SHORTENERS.includes(base)) flags.push({ id: "shortener", weight: 10, title: `Shortened link (${base})`, why: "Short links hide where they really go. Don't open them for financial matters." });
  const tld = base.split(".").pop();
  if (RISKY_TLDS.includes(tld)) flags.push({ id: "risky_tld", weight: 15, title: `Unusual domain ending ".${tld}"`, why: "Cheap domain endings are often used for short-lived scam websites." });
  const label = base.split(".").slice(-2, -1)[0] || base;
  for (const d of KNOWN_DOMAINS) {
    const brand = d.split(".")[0];
    const looksLike = label !== brand && (levenshtein(label, brand) <= 2 && brand.length >= 5 || (label.includes(brand) && label !== brand));
    if (looksLike) {
      flags.push({ id: "lookalike", weight: 40, title: `"${host}" imitates ${d}`, why: `This is not the official ${d} website. Look-alike domains are used for phishing.` });
      break;
    }
  }
  return { official: null, flags };
}

/** Analyse a pasted message/link/address. Returns score 0-100, verdict and the reasons. */
export function analyzeScam(input) {
  const text = String(input).slice(0, 3000);
  const flags = RULES.filter((r) => r.re.test(text)).map(({ id, weight, title, why }) => ({ id, weight, title, why }));
  const urls = extractUrls(text);
  const links = urls.map((u) => {
    const { official, flags: hostFlags } = checkHost(u.host);
    if (!u.https && !official) hostFlags.push({ id: "no_https", weight: 10, title: `"${u.host}" uses an insecure http:// link`, why: "Financial sites always use https." });
    flags.push(...hostFlags);
    return { host: u.host, official, flagged: hostFlags.length > 0 };
  });
  const addresses = [
    ...(text.match(/\b(bc1[a-z0-9]{25,62}|[13][a-km-zA-HJ-NP-Z1-9]{25,34})\b/g) || []).map((a) => ({ type: "Bitcoin", address: a })),
    ...(text.match(/\b0x[a-fA-F0-9]{40}\b/g) || []).map((a) => ({ type: "Ethereum/BNB", address: a })),
  ].slice(0, 5);
  if (addresses.length && flags.length) {
    flags.push({ id: "pay_address", weight: 15, title: "Asks you to send crypto to an address", why: "Crypto payments can't be reversed. Never send to an address from an unsolicited message." });
  }
  const score = Math.min(100, flags.reduce((s, f) => s + f.weight, 0));
  const verdict = score >= 50 ? "high" : score >= 20 ? "medium" : "low";
  const summary = {
    high: "This shows several strong signs of a scam. Do not send money, share codes or click links.",
    medium: "This has warning signs. Verify independently through the official website or app before doing anything.",
    low: "No common scam patterns were found, but that doesn't prove it's safe. Stay careful with money requests.",
  }[verdict];
  return { score, verdict, summary, flags: flags.sort((a, b) => b.weight - a.weight), links, addresses, checkedAt: new Date().toISOString() };
}

export const SCAM_HELP = [
  { label: "Report cyber fraud (India)", url: "https://cybercrime.gov.in" },
  { label: "Cyber fraud helpline: call 1930", url: "tel:1930" },
];
