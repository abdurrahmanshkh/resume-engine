// Action verbs: base form -> past tense. Resume style: present-tense roles use the base form, past roles use past tense.
export const PAST = {
  use: 'used', handle: 'handled', track: 'tracked', collect: 'collected', refine: 'refined', explore: 'explored', perform: 'performed', participate: 'participated', assist: 'assisted', code: 'coded', operate: 'operated', coach: 'coached', advise: 'advised', teach: 'taught', redesign: 'redesigned', rebuild: 'rebuilt', rewrite: 'rewrote', estimate: 'estimated', measure: 'measured', raise: 'raised', cut: 'cut', boost: 'boosted', save: 'saved', grow: 'grew', negotiate: 'negotiated', moderate: 'moderated', onboard: 'onboarded', schedule: 'scheduled', translate: 'translated', visualize: 'visualized', cleanse: 'cleansed', clean: 'cleaned', index: 'indexed', parse: 'parsed', crawl: 'crawled', scrape: 'scraped', fetch: 'fetched', render: 'rendered', encrypt: 'encrypted', authenticate: 'authenticated', accelerate: 'accelerated', achieve: 'achieved', adapt: 'adapted', administer: 'administered', analyze: 'analyzed', architect: 'architected',
  automate: 'automated', build: 'built', collaborate: 'collaborated', complete: 'completed', configure: 'configured', conduct: 'conducted',
  consolidate: 'consolidated', contribute: 'contributed', coordinate: 'coordinated', create: 'created', customize: 'customized',
  debug: 'debugged', define: 'defined', deliver: 'delivered', deploy: 'deployed', design: 'designed', detect: 'detected', develop: 'developed',
  devise: 'devised', diagnose: 'diagnosed', document: 'documented', drive: 'drove', enable: 'enabled', engineer: 'engineered', enhance: 'enhanced',
  establish: 'established', evaluate: 'evaluated', execute: 'executed', expand: 'expanded', facilitate: 'facilitated', formulate: 'formulated',
  generate: 'generated', guide: 'guided', identify: 'identified', implement: 'implemented', improve: 'improved', increase: 'increased',
  initiate: 'initiated', integrate: 'integrated', investigate: 'investigated', launch: 'launched', lead: 'led', maintain: 'maintained',
  manage: 'managed', mentor: 'mentored', migrate: 'migrated', model: 'modeled', modernize: 'modernized', monitor: 'monitored',
  optimize: 'optimized', orchestrate: 'orchestrated', organize: 'organized', oversee: 'oversaw', partner: 'partnered', pioneer: 'pioneered',
  plan: 'planned', present: 'presented', produce: 'produced', program: 'programmed', prototype: 'prototyped', provide: 'provided', publish: 'published',
  reduce: 'reduced', refactor: 'refactored', release: 'released', research: 'researched', resolve: 'resolved', restructure: 'restructured',
  review: 'reviewed', scale: 'scaled', secure: 'secured', ship: 'shipped', simplify: 'simplified', solve: 'solved', spearhead: 'spearheaded',
  standardize: 'standardized', streamline: 'streamlined', strengthen: 'strengthened', structure: 'structured', support: 'supported',
  test: 'tested', train: 'trained', transform: 'transformed', troubleshoot: 'troubleshot', upgrade: 'upgraded', validate: 'validated',
  write: 'wrote', apply: 'applied', curate: 'curated', convert: 'converted', extract: 'extracted',
  leverage: 'leveraged', craft: 'crafted', own: 'owned', run: 'ran', set: 'set', source: 'sourced', host: 'hosted', publicize: 'publicized',
  draft: 'drafted', assemble: 'assembled', compile: 'compiled', digitize: 'digitized', digitalize: 'digitalized',
  replace: 'replaced', serve: 'served', verify: 'verified', win: 'won', rank: 'ranked', earn: 'earned', select: 'selected',
};
export const BASE_FROM_PAST = Object.fromEntries(Object.entries(PAST).map(([b, p]) => [p, b]));
export const ACTION_VERBS = new Set(Object.keys(PAST));
export const ACTION_VERBS_PAST = new Set(Object.values(PAST));

// Weak openers / phrases and what to replace them with (applied only when the rest of the sentence still parses)
export const WEAK_OPENERS = [
  [/^(?:was|were)\s+responsible\s+for\s+/i, 'Managed '], [/^responsible\s+for\s+/i, 'Managed '], [/^in\s+charge\s+of\s+/i, 'Managed '],
  [/^(?:worked|working)\s+on\s+/i, 'Developed '], [/^work(?:s)?\s+on\s+/i, 'Develop '], [/^helped\s+(?:to\s+)?/i, 'Supported '],
  [/^assisted\s+(?:in|with)\s+/i, 'Supported '], [/^participated\s+in\s+/i, 'Contributed to '], [/^involved\s+in\s+/i, 'Contributed to '],
  [/^tasked\s+with\s+/i, 'Delivered '], [/^duties\s+included\s+/i, 'Handled '], [/^(?:made|making)\s+/i, 'Created '],
  [/^did\s+/i, 'Completed '], [/^used\s+/i, 'Leveraged '],
];
export const BUZZWORDS = [
  'team player', 'hard-working', 'hardworking', 'hard working', 'go-getter', 'self-starter', 'detail-oriented', 'results-driven', 'results-oriented',
  'think outside the box', 'synergy', 'passionate', 'dynamic', 'highly motivated', 'quick learner', 'fast learner', 'excellent communication skills',
  'proven track record', 'strong work ethic',
];
export const FILLERS = [
  [/\b(?:successfully|effectively|efficiently|actively|various|numerous|several different|really|very|basically|significantly)\s+/gi, ''],
  [/\bin order to\b/gi, 'to'], [/\butili[sz]ing\b/gi, 'using'], [/\butili[sz]e[ds]?\b/gi, 'use'], [/\ba (?:wide )?(?:variety|range) of\b/gi, 'multiple'],
  [/\ba number of\b/gi, 'several'], [/\bas well as\b/gi, 'and'], [/\bwith the help of\b/gi, 'using'], [/\bin a timely manner\b/gi, 'on time'],
  [/\bon a daily basis\b/gi, 'daily'], [/\bthe (?:entire|whole)\b/gi, 'the'], [/\bwhich (?:was|is|were) used to\b/gi, 'to'],
  [/\bso that\b/gi, 'to'], [/\bresponsible for\b/gi, 'owning'],
];
export const IRREGULAR_PRESENT_S = /^(\w+?)(?:ies|es|s)$/;
