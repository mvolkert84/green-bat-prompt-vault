// Editorial notes for shipped prompts. A text fingerprint prevents stale notes after an edit or sync.
const catalog = new Map([
  ["vertigo-1","drdeu1","Warm island pop · Offbeat guitar and dub","Offbeat guitar","Dub echoes"],
  ["vertigo-2","c1hlm8","Sunny dance bounce · Rolling bass and congas","Dance bounce","Congas"],
  ["vertigo-3","welsnp","Bittersweet slow burn · Muted guitar and dub","Late-night","Muted guitar"],
  ["vertigo-4","gvmb1p","Mellow house pulse · Reggae chops and airy synths","Four-on-the-floor","Airy synths"],
  ["vertigo-5","1d6fjv3","Reggaeton bounce · Dembow and hand drums","Reggaeton bounce","Hand drums"],
  ["vertigo-6","1312wha","Silky ’90s R&B · Island swing and Rhodes","Smooth soul","Soft swing"],
  ["vertigo-7","ah3plw","Relaxed one-drop · Deep bass and spring reverb","One-drop","Analog dub"],
  ["vertigo-8","vkiu2y","Airy island garage · Shuffled drums and rolling sub","UK garage","Airy electronic"],
  ["vertigo-9","m0b4pn","Intimate acoustic pop · Fingerpicking and brushwork","Acoustic","Intimate"],
  ["vertigo-10","15aizk5","Bouncy rocksteady · Offbeat guitar and warm organ","Rocksteady bounce","Warm organ"],
  ["vertigo-11","1cfrkmz","Island bounce · Dembow and offbeat guitar","Dembow","Offbeat guitar"],
  ["vertigo-12","1tr8qem","Sunny dancehall · Muted guitar and keyboard stabs","Dancehall","Rolling percussion"],
  ["vertigo-13","93argo","Island funk · Clavinet and soulful ’90s harmonies","Funk guitar","Rhodes"],
  ["vertigo-14","expxoh","Tropical house · Bright piano and plucked synths","Four-on-the-floor","Reggae guitar"],
  ["vertigo-15","1rknzfe","Melodic house · Rolling bass and shimmering arpeggios","House kick","Dub echoes"],
  ["vertigo-16","91ll58","Fast UK garage · Shuffled drums and reggae chops","Two-step","Sub-bass"],
  ["after-dark-1","4txb9f","Smoky jazz-trap · Hard 808s and a metal hook","Tenor sax","Trap-metal"],
  ["after-dark-2","fq7pfw","Hypnotic slow burn · Lazy sax and brushed drums","Hypnotic","Brushed drums"],
  ["after-dark-3","1bfwts5","Heavy sax lead · Low riffs and a huge chorus","Sax lead","Heavy impact"],
  ["after-dark-4","i2zwd9","Sparse noir rap · Dusty drums and Rhodes","Noir rap","Dusty drums"],
  ["after-dark-5","1l8neb5","Big-band energy · Brass stabs and heavy 808s","Brass-forward","High energy"],
  ["after-dark-6","1t2cln6","Seductive neo-soul · Silky keys and smoky sax","Seductive","Silky keys"],
  ["after-dark-7","gl6nkq","Angular jazz-metal · Odd meter and seven-strings","Odd meters","Djent textures"],
  ["after-dark-8","u1t5vq","Mechanical glitch · Cold synths and human sax","Mechanical","Glitch textures"],
  ["after-dark-9","1byszoo","Slow blues swagger · Dirty Hammond and trap drums","Blues bends","Slow swagger"],
  ["after-dark-10","15ky58v","Sinister disco-funk · Slap bass and wah","Wah guitar","Dark disco"],
  ["loose-change-1","1a3iojo","Punchy studio funk-rock · Wah and brass hooks","Clipped wah","Horn hooks"],
  ["loose-change-2","cqqndr","Gritty vintage soul-rock · Dry drums and Hammond","Retro pocket","Hammond"],
  ["loose-change-3","1hv8rzj","Fast studio funk · Slap bass and riff-trading horns","Up-tempo","Slap bass"],
  ["loose-change-4","h3up28","Smoky late-night funk · Rhodes and muted guitar","Late-night","Rhodes"],
  ["loose-change-5","1sjnyrs","Brass-led funk · Crunchy guitar and slap bass","Horn-forward","Crunchy guitars"],
  ["loose-change-6","1c6rz9e","Futuristic funk · Talkbox, synths and wah","Futuristic","Analog synths"],
  ["loose-change-7","2i0715","’90s hip-hop swing · Boom-bap, wah and brass","Hip-hop swing","Boom-bap"],
  ["loose-change-8","1ac8hkl","Dirty blues-funk · Big riffs and overdrive","Blues grit","Overdrive"],
  ["loose-change-9","ptzsdv","Silky jazz-funk · Fluid bass, Rhodes and horns","Jazz harmony","Silky keys"],
  ["loose-change-10","1ri7bqt","Dancefloor funk · Straight kick and clavinet","Four-on-the-floor","Dance-ready"],
  ["loose-change-17","10rxtrt","High-energy funk-rock · Fast wah and slap bass","High energy","Guitar crunch"],
  ["loose-change-18","1c27hog","Spacious psych-funk · Swirling wah and horns","Spacious","Psychedelic"],
  ["loose-change-19","nxqpy7","Laid-back studio funk · Muted wah and sparse kick","Laid-back","Muted wah"],
  ["loose-change-20","15tba42","Late-night urban funk · Swinging hats and light kick","Late-night","Light kick"],
  ["loose-change-21","80s2b7","Tight urban funk-rock · Boom-bap and punchy guitar","Boom-bap swing","Tight pocket"],
  ["loose-change-22","ui14l","Street-funk swagger · Slap bass and half-time hits","Swagger","Half-time accents"],
  ["loose-change-11","d7xsrq","Playful Christmas funk · Clavinet and sleigh bells","Holiday soul","Slap bass"],
  ["loose-change-12","pcxo3i","Festive ’80s boogie · Talkbox and rubbery bass","Synth-boogie","Talkbox"],
  ["loose-change-13","13nkmm1","Laid-back Christmas G-funk · Warm Rhodes and wah","G-funk","Loose pocket"],
  ["loose-change-14","1hbyfss","Holiday disco · Bright strings and a steady kick","Disco strings","Four-on-the-floor"],
  ["loose-change-15","hwt53o","Cozy Christmas neo-soul · Lush Rhodes and soft guitar","Warm soul","Soft pocket"],
  ["loose-change-16","1uykfme","Festive second-line · Brass and New Orleans drums","Second-line","Brass-forward"],
  ["ever-after-1","1dvlnmw","Hypnotic industrial metal · Soaring gothic hooks","Gothic","Industrial groove"],
  ["ever-after-2","18ediqd","Funky horror-metal · Vintage samples and pounding drums","Horror groove","Pounding drums"],
  ["ever-after-3","926fnu","Seductive darkwave · Slow synths and smoky vocals","Hypnotic","Darkwave shimmer"],
  ["ever-after-4","1ah5kns","Driving gothic electro · Hard dance kick","Dark electro","Driving pulse"],
  ["ever-after-5","1a94w3l","Heavy industrial metal · Grinding riffs and bold vocals","Heavy","Mechanical grit"],
  ["ever-after-6","3zwn2s","Haunting cathedral metal · Organ and distant choir","Haunting choir","Cathedral organ"],
  ["ever-after-7","qecq3w","Dark dance-metal · Disco drums and sleazy riffs","Dance-metal","Rubbery bass"],
  ["ever-after-8","lwy5aq","Hook-forward gothic pop-metal · Driving alt-rock bass","Hook-forward","Dark alt-rock"],
  ["ever-after-9","s72kel","Horror-score metal · Warped tape and ghostly synths","Horror cinema","Warped tape"],
  ["ever-after-10","1jcpdfn","Brooding nu-metal · Low riffs and programmed drums","Hypnotic","Programmed drums"],
  ["ever-after-11","vfhtz9","Vulnerable gothic ballad · Clean guitar and piano","Slow build","Melancholy"],
  ["ever-after-12","136bc1i","Icy post-punk metal · Chorus guitar and driving drums","Post-punk","Icy synths"],
  ["pillars-2026-11-1","1plif69","Classic street hip-hop · Dusty breaks and soulful R&B","Dusty snares","Soulful hooks"],
  ["pillars-2026-11-2","nutach","Nocturnal East Coast rap · Haunting piano and deep bass","Dark street rap","Haunting piano"],
  ["pillars-2026-11-3","15f8rd7","Bouncy street funk · Brass chops and punchline rap","Funk pocket","Punchline rap"],
  ["pillars-2026-11-4","11u68do","Smoky boom-bap and R&B · Hazy synths and guitar","Boom-bap","Smoky R&B"],
  ["pillars-2026-11-5","nhwi7q","Urban rap-house · Driving dance groove and R&B hooks","House pulse","Electronic drops"],
  ["pillars-2026-11-6","1kg2sld","Psychedelic bass rap · Half-time verses and EDM drops","Half-time","Bass music"],
  ["pillars-2026-11-7","1cgvx9j","Cosmic trap · Classical piano and spacious 808s","Psychedelic","Classical piano"],
  ["pillars-2026-11-8","4j6m2r","Old-school street rap · Breakbeats and selective trap","Breakbeat","808 accents"],
  ["pillars-2026-11-9","sfui4z","Cinematic street anthem · Grand piano and orchestral brass","Anthem","Grand piano"],
  ["pillars-2026-11-10","1socqo5","Fast funk-rap · Rhythmic bass and sharp brass","High energy","Funk breaks"],
  ["pillars-2026-11-11","ncfrjc","West Coast G-funk · Cruising bass and silky R&B","G-funk","Rhodes"],
  ["pillars-2026-11-12","3ptnk6","Late-night West Coast soul · Talkbox and bluesy guitar","Smooth R&B","Talkbox"],
  ["state-of-tension-1","1ayiqra","Street rap-metal · East Coast bounce and low riffs","Street rap","Heavy riffing"],
  ["state-of-tension-2","11kbg89","High-impact rap-metal · Rapid bars and offbeat riffs","High impact","Down-tuned riffs"],
  ["state-of-tension-3","sh0316","Ominous half-time · Sparse piano before heavy guitars","Ominous","Half-time"],
  ["state-of-tension-4","157upo6","Dusty New York boom-bap · Scratches and chopped riffs","90s street rap","Turntable accents"],
  ["state-of-tension-5","1qpk","Blues-rap swagger · Dirty slide and dry drums","Blues swagger","Head-nod drums"],
  ["state-of-tension-6","12ihbml","Industrial rap-rock · Pulsing synths and thick guitar","Industrial drive","Pulsing synths"],
  ["state-of-tension-7","1w5d23l","Stop-start nu-metal · Rap verses and rough hooks","Stop-start riffs","Rap-to-melody"],
  ["enter-the-end-1","19oh2xv","Percussive metalcore · Low riffs and double kick","Double kick","Percussive groove"],
  ["enter-the-end-2","p9826w","Vicious metalcore · Fast double kick and screams","High intensity","Fast double kick"],
  ["enter-the-end-3","akiwp","Claustrophobic slow build · Low guitar and pulsing toms","Slow build","Tom-driven"],
  ["enter-the-end-4","e32cqv","Dark disco-metalcore · Straight kick and funk bass","Four-on-the-floor","Dark disco"],
  ["enter-the-end-5","1qpwzri","Mechanical industrial metal · Grinding riffs and whispers","Industrial","Distorted textures"],
  ["enter-the-end-6","11mvx7y","Swinging metalcore · Rolling toms and Latin percussion","Rolling toms","Rhythmic drive"],
  ["enter-the-end-7","11s9klm","Swamp-blues metalcore · Low, swaggering riffs","Swamp blues","Heavy groove"],
  ["enter-the-end-8","ize4oj","Technical prog-metalcore · Shifting meters and low riffs","Progressive","Polyrhythmic"],
  ["enter-the-end-9","7n8c5r","Soulful metalcore · R&B keys and explosive drums","Soulful","Atmospheric keys"],
  ["enter-the-end-10","1vkn9xn","Cinematic metalcore · Ominous strings and choir","Cinematic","Orchestral"],
  ["enter-the-end-11","svwez3","Urgent thrashcore · Galloping riffs and double kick","High velocity","Thrash gallop"],
  ["4th-movement-2026-11-1","168afwi","Soulful chamber hip-hop · Quartet and ’90s boom-bap","Chamber strings","Soulful"],
  ["4th-movement-2026-11-2","fdot6e","Intimate ’90s slow jam · Expressive cello and Rhodes","90s slow jam","Expressive cello"],
  ["4th-movement-2026-11-3","1jtw2y7","Melodic trap quartet · Clipped violins and clean 808s","Staccato strings","Melodic trap"],
  ["4th-movement-2026-11-4","iwi4i5","Golden-era boom-bap · Plucked strings and casual rap","Vinyl warmth","Boom-bap"],
  ["4th-movement-2026-11-5","1tscvyi","Electronic quartet · Violin-led drops and rising builds","Electronic builds","Violin leads"],
  ["4th-movement-2026-11-6","1jo5f7","Playful new jack swing · Plucked strings and drum machine","New jack swing","Pizzicato"],
  ["4th-movement-2026-11-7","1dz6ida","Cinematic storytelling · Rich strings and light drums","Cinematic","Storytelling"],
  ["4th-movement-2026-11-8","1d992i6","Jazz-rap quartet · Brushed drums and upright bass","Brushed drums","Rhodes"],
  ["4th-movement-2026-11-9","b6vf0m","Quick quartet · UK garage swing and breakbeats","UK garage","Quick strings"],
  ["4th-movement-2026-11-10","d9t31s","Intimate storytelling rap · Soft boom-bap and strings","Intimate","Storytelling"],
  ["4th-movement-2026-11-11","1u9zokv","Airy future-bass R&B · Chamber strings and melodic rap","Future bass","Airy R&B"],
  ["4th-movement-2026-11-12","10if7l6","Funky ’90s pocket · Pizzicato and rhythmic cello","Funk pocket","Pizzicato"],
  ["4th-movement-holiday-2026-11-1","1gpvphi","Warm Christmas boom-bap · Plucked strings and bells","90s holiday","Vinyl warmth"],
  ["4th-movement-holiday-2026-11-2","1sf2ez0","Romantic holiday slow jam · Cello and soft Rhodes","90s slow jam","Intimate"],
  ["4th-movement-holiday-2026-11-3","1uw6dtz","Wintry melodic trap · Frosty violin and crisp drums","Wintry","Melodic trap"],
  ["4th-movement-holiday-2026-11-4","1dn20qg","Bouncy holiday new jack swing · Pizzicato and bells","New jack swing","Bouncy"],
  ["4th-movement-holiday-2026-11-5","o6462w","Atmospheric holiday EDM · Shimmering synths and strings","Atmospheric","Melodic EDM"],
  ["4th-movement-holiday-2026-11-6","6fzqg1","Heartfelt Christmas boom-bap · Gospel and warm strings","Gospel soul","Upright bass"],
  ["oblivion-1","fckygk","Celestial prog · Soaring leads and shifting meters","Celestial","Shifting meters"],
  ["oblivion-2","xr9vj0","Ambient instrumental · Delay guitar and synth drones","Ambient","Instrumental"],
  ["oblivion-3","jk51ws","Technical prog · Angular guitar and polyrhythms","Technical","Polyrhythmic"],
  ["oblivion-4","1lesypu","Melancholy slow build · Clean guitar and haunting piano","Slow build","Melancholy"],
  ["oblivion-5","qxe9bn","Heavy space-prog · Crushing riffs and thunderous drums","Heavy prog","Shifting pulse"],
  ["oblivion-6","9xa4pr","Bass-led prog · Interlocking guitars in odd time","Bass-forward","Odd time"],
  ["oblivion-7","p25gxj","Majestic symphonic prog · Sweeping strings and piano","Symphonic","Majestic"],
  ["oblivion-8","58ghi6","Analog odd-meter prog · Pulsing synths and delay guitar","Analog synths","Odd meter"],
  ["oblivion-9","dg5mvc","Bright, energetic prog · Interlocking riffs and keys","Energetic","Bright prog"],
  ["oblivion-10","1w51tth","Intimate minimal prog · Fingerpicking and sparse drums","Minimal","Intimate"],
  ["oblivion-11","jv9goj","Hypnotic psych-prog · Swirling synths and delay guitar","Psychedelic","Evolving motifs"],
  ["oblivion-12","17fs0ao","Expansive prog suite · Delicate piano to heavy riffs","Multi-movement","Wide dynamics"],
  ["alan-walker-band-1","wtshy5","Whiskey blues-trap · Warm organ and Southern bounce","Blues grit","Southern bounce"],
  ["alan-walker-band-2","13cznzt","Swampy blues-trap · Slide, rolling 808s and soulful hooks","Blues trap","Slide guitar"],
  ["alan-walker-band-3","jfvy81","Hard-driving blues-rock · Texas guitar and big drums","Hard-driving","Blues leads"],
  ["alan-walker-band-4","1w2q28f","Intimate lamplight blues · Fingerpicking and sparse drums","Intimate","Sparse 808s"],
  ["alan-walker-band-5","dov1d7","Raw Delta blues-trap · Resonator and ghostly harmonica","Delta blues","Foot stomp"],
  ["alan-walker-band-6","10zdmt2","Southern gospel blues · Warm organ and clapping backbeat","Southern gospel","Warm organ"],
  ["alan-walker-band-7","19jo96r","Greasy blues shuffle · Boogie piano and ticking hats","Blues shuffle","Boogie piano"],
  ["alan-walker-band-8","1bae9y9","Noir blues-trap · Haunted organ and tremolo guitar","Noir","Tremolo guitar"],
  ["alan-walker-band-9","arhvck","Late-night ’90s soul-blues · Velvet Rhodes and soft hats","90s soul","Soft percussion"],
  ["alan-walker-band-10","1r96ebv","Gritty half-time blues-rock · Fuzz, heavy toms and 808s","Fuzz guitar","Half-time"],
  ["alan-walker-band-11","nb94z1","Tender acoustic blues-trap · Fingerpicking and dobro","Acoustic","Dobro slide"],
  ["alan-walker-band-12","7mb7h0","Anthemic blues-trap · Sharp guitar hooks and driving 808s","High energy","Guitar solo"],
].map(([id,revision,summary,...tags])=>[id,{revision,summary,tags}]));

function fingerprint(text) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return (hash >>> 0).toString(36);
}

// Only infer from affirmative cues. A prompt can ask Suno to avoid a style.
function positiveClauses(text) {
  return text.split(/[.!?;\n]+/).map(sentence => sentence
    .split(/\b(?:no|never|not|without|avoid|exclude|omit|instead of|rather than)\b/i, 1)[0]
    .trim()).join(' ');
}

const instrumentCues = [
  ['Muted guitar', /\b(?:muted|palm.muted) (?:electric |rhythm )?guitar\b/i],
  ['Wah guitar', /\b(?:wah(?:-[a-z]+)?(?: guitar| chords)?|wah-wah)\b/i],
  ['Slide guitar', /\b(?:bottleneck slide|dobro|slide guitar)\b/i],
  ['Acoustic guitar', /\b(?:fingerpicked(?: acoustic)? guitar|acoustic guitar)\b/i],
  ['Rhodes', /\b(?:Rhodes|electric piano)\b/i],
  ['Hammond organ', /\bHammond(?: organ| B3)?\b/i],
  ['Slap bass', /\bslap(?:ping)? (?:electric )?bass\b/i],
  ['Saxophone', /\b(?:saxophone|(?:tenor |alto |baritone )?sax)\b/i],
  ['Brass', /\b(?:brass|horn section|horns|trumpet|trombone)\b/i],
  ['String quartet', /\b(?:string quartet|chamber strings)\b/i],
  ['Choir', /\b(?:choir|choral textures|choral harmonies)\b/i],
  ['Analog synths', /\banalog synth(?:esizer)?s?\b/i],
  ['Piano', /\b(?:piano|boogie piano)\b/i],
  ['Brushwork', /\b(?:brushed drums|brushed percussion|brushed snare)\b/i],
  ['Fuzz guitar', /\b(?:fuzz guitar|fuzz riffs)\b/i],
  ['Sleigh bells', /\bsleigh bells\b/i]
];

const rhythmCues = [
  ['Boom-bap', 'a boom-bap pocket', /\bboom[ -]bap\b/i],
  ['One-drop', 'a one-drop groove', /\bone[ -]drop\b/i],
  ['Four-on-the-floor', 'a four-on-the-floor beat', /\bfour(?:-| )on(?:-| )the(?:-| )floor\b/i],
  ['Half-time', 'a half-time groove', /\bhalf[ -]time\b/i],
  ['Double kick', 'a double-kick drive', /\bdouble[ -]kick\b/i],
  ['Odd meters', 'shifting meters', /\b(?:odd[ -]meter(?:s)?|odd[ -]time|shifting (?:meters|time signatures)|polyrhythm(?:ic|s))\b/i],
  ['Shuffle', 'a shuffle groove', /\b(?:drum shuffle|shuffle beat|shuffle groove|blues shuffle)\b/i],
  ['Dembow', 'a dembow pulse', /\bdembow\b/i],
  ['Trap drums', 'trap percussion', /\btrap (?:drums|percussion|hi[ -]hats|hats)\b/i],
  ['Garage swing', 'a garage swing', /\b(?:UK garage|two[ -]step (?:beat|rhythm))\b/i]
];

const feelCues = [
  ['Laid-back', /\b(?:laid[ -]back|relaxed|mellow|understated)\b/i],
  ['High energy', /\b(?:high[ -]energy|high[ -]voltage|high[ -]octane|up[ -]tempo|uptempo|energetic)\b/i],
  ['Late-night', /\b(?:late[ -]night|nocturnal|midnight)\b/i],
  ['Psychedelic', /\bpsychedelic\b/i],
  ['Cinematic', /\bcinematic\b/i],
  ['Intimate', /\bintimate\b/i],
  ['Atmospheric', /\batmospheric\b/i],
  ['Gritty', /\b(?:gritty|dirty|grimy)\b/i]
];

function firstCue(rules, text) {
  let found, earliest = Infinity;
  for (const rule of rules) {
    const match = rule.at(-1).exec(text);
    if (match && match.index < earliest) { found = rule; earliest = match.index; }
  }
  return found;
}

function tempoLabel(text) {
  const m = text.match(/\b(?:(around|about|approx(?:imately)?|roughly)\s+)?(\d{2,3})(?:\s*(?:-|–|—|to)\s*(\d{2,3}))?\s*BPM\b/i);
  if (!m || Number(m[2]) < 20 || Number(m[2]) > 400 ||
      (m[3] && (Number(m[3]) < Number(m[2]) || Number(m[3]) > 400))) return '';
  return (m[1] ? '~' : '') + m[2] + (m[3] ? '–' + m[3] : '') + ' BPM';
}

export function describePrompt(prompt) {
  const original = String(prompt?.text ?? '');
  const known = catalog.get(prompt?.id);
  const text = positiveClauses(original);
  const tempo = tempoLabel(text);
  if (known?.revision === fingerprint(original)) {
    return {summary: known.summary, tags: [...known.tags, ...(tempo ? [tempo] : [])]};
  }
  // For personal or newly synced styles, show only cues the prompt actually gives.
  const instrument = firstCue(instrumentCues, text);
  const groove = firstCue(rhythmCues, text);
  const feel = firstCue(feelCues, text);
  const summary = instrument && groove ? `${instrument[0]} over ${groove[1]}.` : '';
  const tags = [feel?.[0], groove?.[0], instrument?.[0]].filter(Boolean).slice(0, tempo ? 2 : 3);
  if (tempo) tags.push(tempo);
  return {summary, tags};
}
