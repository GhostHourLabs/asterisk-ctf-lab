/* Conversation with the hologram. Plain rules, no AI service: nothing typed here leaves the browser.
 * It answers in Swedish or English. By design it never gives hints about the challenges.
 * Rule: [pattern, English replies, Swedish replies, optional action] - first match wins. */
const SV = /[åäö]|\b(hej|hall[oå]|tjena|jag|du|vad|vem|var|hur|varf[oö]r|kan|inte|och|[aä]r|det|en|ett|mig|dig|tack|snälla|hjälp|vill|finns|heter|bra|sp[ae]l[a]?|visa|berätta|ge|katten|skit|dansa|ledtr[aå]d|flagga|musik)\b/gi, EN = /\b(the|play|some|music|game|board|cat|dance|hint|this|you|i|is|are|what|who|how|why|do|can|not|and|me|my|a|please|help|want|your|tell|show|give|hello|hi|hey|thanks)\b/gi;
const pick = a => a[Math.floor(Math.random() * a.length)];

const RULES = [
  [/(kill|hurt|harm)(ing)? (my ?self|me)\b|suicid|(want|wanna|going|ready) to die|wanna die|end(ing)? (it all|my life)|(not|don'?t) want to (live|be here|exist)|better off dead|självmord|(ta|tar|avsluta) (mitt|livet)|vill inte (leva|finnas)|(vill|vore bättre) (att )?(bara )?dö|orkar inte (leva|mer|längre)|skad(a|ar) mig/i,
    ['Stepping out of character. That matters more than any flag. Please talk to someone now: a friend, a local crisis line, or emergency services if you are in danger. You do not have to handle it alone.'],
    ['Nu kliver jag ur rollen. Det där är viktigare än alla flaggor. Prata med någon nu: en vän, en stödlinje, eller ring 112 om det är akut. Du behöver inte bära det ensam.']],
  [/\b(ai|chat ?gpt|claude|llm|language model|bot|robot|real|human|script|riktig|människa|verklig)\b.*\?|are you (an? )?(ai|bot|robot|real|human)|är du (en )?(ai|robot|riktig|människa)/i,
    ['No AI. I am a short list of rules and a long list of cables. Nothing you type leaves your browser.', 'Light, dust and a few hundred lines of code. No mind to hack here. You go ahead and use yours.'],
    ['Ingen AI. Jag är en kort lista regler och en lång rad kablar. Inget du skriver lämnar din webbläsare.', 'Ljus, damm och några hundra rader kod. Här finns ingen hjärna att hacka. Använd din egen.']],
  [/\b(flag|flags|flagga|flaggan|flaggor|solution|answer|walkthrough|facit|lösning(en)?|svaret?)\b/i,
    ['You want the flag? So does everyone. Earn it.', 'I know every flag in this room. I also know how to keep my mouth shut.', 'Answers are cheap. Knowing why is the expensive part.'],
    ['Vill du ha flaggan? Det vill alla. Förtjäna den.', 'Jag kan varenda flagga här inne. Jag kan också hålla tyst.', 'Svaret är billigt. Att förstå varför är det som kostar.'], 'shrug'],
  [/\b(hints?|help|stuck|clue|lost|give up|too hard|ledtr[aå]d(ar)?|hjälp|fastnat|kommer inte vidare|ger upp|för svårt)\b/i,
    ['No hints from me. But tell me: what did the last command actually say? Read it again, slowly.', 'Stuck is where the learning is. What do you know for sure, and what are you only guessing?', 'Try this: write down what you have seen, what you expected, and where those two part ways.', 'Pick one tool. Read its man page to the end. Everyone skips the end.'],
    ['Inga ledtrådar från mig. Men säg: vad stod det egentligen i den senaste utskriften? Läs igen, långsamt.', 'Det är när man sitter fast man lär sig. Vad vet du säkert, och vad gissar du bara?', 'Prova det här: skriv ner vad du såg, vad du väntade dig och var de skiljer sig åt.', 'Välj ett verktyg. Läs hela man-sidan. Alla hoppar över slutet.'], 'point'],
  [/\b(sip|rtp|srtp|dtls|sdes|ami|ari|voip|asterisk|pbx|nmap|tshark|wireshark|tcpdump|hashcat|svmap|port|ports|exploit|password|lösenord|crack|knäck\w*|decrypt|dekrypt\w*|protocol|protokoll)\b/i,
    ['I do not do lectures. "man" does, and it has more patience than me.', 'Good word. Now go and find out what it means before you use it.', 'That sounds like a question for the documentation. Primary sources, always.'],
    ['Jag håller inga föreläsningar. Det gör "man", som har mer tålamod än jag.', 'Fint ord. Ta reda på vad det betyder innan du använder det.', 'Det låter som en fråga för dokumentationen. Alltid förstahandskällan.'], 'shrug'],
  [/\b(status|progress|score|how am i doing|how many|hur går det för mig|hur ligger jag till|poäng|hur många)\b/i, 'status'],
  [/\b(ctf\w*|jobs?|contracts?|board|other (labs?|challenges?)|what else|more challenges|uppdrag|jobb|tavlan?|fler|andra (labb|utmaningar))\b/i,
    ['This den takes more than one job. Pick one on the board above the sofa.', 'Choose on the board. The desks here change with the job.'], ['Den här lyan tar mer än ett jobb. Välj på tavlan ovanför soffan.', 'Välj på tavlan. Skrivborden här byter med jobbet.'], 'board'],
  [/\b(music|song|radio|boombox|beat|tunes?|musik|låt|bergsprängare)\b/i, ['Finally, a reasonable request.', 'Boombox. Sound on. Head down.'], ['Äntligen en rimlig begäran.', 'Bergsprängaren. Ljud på. Huvudet ner.'], 'music'],
  [/\b(play|arcade|game|phreakers|spela|spel|arkad\w*)\b/i, ['The cabinet in the corner. My record is not on it, out of mercy.'], ['Maskinen i hörnet. Mitt rekord står inte där, av ren barmhärtighet.'], 'game'],
  [/\b(dance|dansa|dans|party|fest)\b/i, ['You asked for this.', 'Eight feet of cable and all of it has rhythm.'], ['Du bad om det här.', 'Tio meter kabel, och allt har rytm.'], 'dance'],
  [/\b(cat|kitty|katt(en)?|kiss(en|e)?)\b/i, ['She is called Root. She has access to everything and does nothing.', 'Root sleeps nineteen hours a day. Best uptime in the building.'], ['Hon heter Root. Hon har åtkomst till allt och gör ingenting.', 'Root sover nitton timmar om dygnet. Bästa drifttiden i huset.']],
  [/\b(coffee|tea|espresso|tired|sleepy|kaffe|te|trött)\b/i, ['Machine is on the fridge. It is the only thing here that runs without a password.', 'Coffee first. Root later.'], ['Maskinen står på kylen. Det enda här som startar utan lösenord.', 'Kaffe först. Root sen.'], 'coffee'],
  [/\b(hair|cables?|cat ?5|kabel|kablar(na)?|hår(et)?|frisyr)\b/i, ['Cat 5. Never cut, only crimped.', 'Every one of them goes somewhere. I had complaints about that.'], ['Cat 5. Aldrig klippt, bara krimpat.', 'Varenda en går någonstans nu. Jag fick klagomål.']],
  [/\b(chain|gold|medallion|guld|kedj\w+|medaljong)\b/i, ['Won it. Next question.'], ['Den vann jag. Nästa fråga.']],
  [/\b(cuffs?|handcuffs?|handboj\w+|arrest\w*|police|polis\w*|jail|fängelse)\b/i, ['A reminder. Permission is the only difference between this job and that one.', 'That is why we only touch systems we are allowed to touch.'], ['En påminnelse. Tillstånd är enda skillnaden mellan det här jobbet och det andra.', 'Därför rör vi bara system vi får röra.']],
  [/\b(legal|illegal|law|permission|ethic\w*|lagligt|olagligt|lag(en|ar)?|tillstånd|etik)\b/i, ['Only your own lab, or systems whose owner said yes in writing. No exceptions, no "just looking".'], ['Bara ditt eget labb, eller system där ägaren sagt ja skriftligt. Inga undantag, inget "jag tittar bara".']],
  [/\b(who are you|your name|what are you|vem är du|vad heter du|vad är du|berätta om dig)\b/i, ['GhostHourSec. I keep the lights low and the standards high.', 'The one who asked if you think you can hack. Still waiting for the answer.'], ['GhostHourSec. Jag håller ljuset lågt och ribban hög.', 'Den som frågade om du tror att du kan hacka. Jag väntar fortfarande på svar.']],
  [/\b(?:my name is|i am called|call me|jag heter|kalla mig)\s+([\p{L}\d_-]{2,20})/iu, 'name'],
  [/\b(where|place|room|den|city|window|rain|weather|var är|stället|rummet|staden|fönstret|regn\w*|väder|vädret)\b/i, ['Fourth floor, no sign on the door. It always rains. Good for concentration.', 'Nobody down there looks up. That is why the window is so big.'], ['Fjärde våningen, ingen skylt på dörren. Det regnar alltid. Bra för koncentrationen.', 'Ingen där nere tittar upp. Därför är fönstret så stort.']],
  [/\b(phone|payphone|call|telefon\w*|ringa?)\b/i, ['The old one on the wall still has a dial tone. Nobody pays the bill. Nobody asks.'], ['Den gamla på väggen har fortfarande kopplingston. Ingen betalar räkningen. Ingen frågar.'], 'phone'],
  [/\b(begin|start|first|next|where (do|should) i (go|sit)|how does this work|what (do|should|can) i do|what now|börja|hur funkar|hur fungerar|vad (ska|kan|gör) jag|vart ska jag|var ska jag|vilken skärm|nästa|först)\b/i, 'next'],
  [/\b(yes|yeah|yep|sure|ja|jo|japp|såklart|absolut)\b[.! ]*$/i, ['Then show me.', 'Good. Less talking, more typing.'], ['Visa mig då.', 'Bra. Mindre prat, mer tangentbord.'], 'point'],
  [/^\s*(no|nope|nah|nej|nä)\b/i, ['Honest. Rare in this business.', 'Then this is the right room.'], ['Ärligt. Ovanligt i branschen.', 'Då är du i rätt rum.']],
  [/\b(joke|funny|laugh|skämt|rolig|skoja)\b/i, ['I would tell you a UDP joke, but you might not get it.', 'There are 10 kinds of people. You know the rest, or you will.', 'I had a joke about man pages. It is documented.'], ['Jag kan ett UDP-skämt, men det är inte säkert att det når fram.', 'Det finns 10 sorters människor. Resten kan du, eller så lär du dig det.', 'Jag hade ett skämt om man-sidor. Det finns dokumenterat.']],
  [/\b(thanks|thank you|thx|tack|tackar)\b/i, ['Do not thank me. I did nothing, on purpose.', 'Any time. I have nowhere to go.'], ['Tacka inte mig. Jag gjorde inget, med flit.', 'När som helst. Jag har ingenstans att ta vägen.']],
  [/\b(bye|goodbye|see you|later|hej ?då|vi ses|adjö|god ?natt)\b/i, ['Lock your screen.', 'Leave no logs. Take the cup with you.'], ['Lås skärmen.', 'Lämna inga loggar. Ta med koppen.'], 'bye'],
  [/\b(stupid|idiot|dumb|suck|hate you|shut up|ugly|dum|korkad|ful|håll käften|hatar)\b/i, ['I have been insulted by better regular expressions.', 'Good energy. Put it into the keyboard.'], ['Jag har blivit förolämpad av bättre reguljära uttryck.', 'Bra energi. Lägg den på tangentbordet.'], 'shrug'],
  [/\b(cool|nice|awesome|great|love|snygg\w*|coolt?|grymt?|bra|älskar|fet[t]?)\b/i, ['I know.', 'Flattery is not an exploit. But go on.'], ['Jag vet.', 'Smicker är ingen exploit. Men fortsätt.']],
  [/\b(how are you|how is it going|hur mår du|hur är läget|läget)\b/i, ['Projected. You?', 'All green. Suspicious.'], ['Projicerad. Själv?', 'Allt lyser grönt. Misstänkt.']],
  [/\b(hello|hi|hey|yo|good (morning|evening)|hej|hejsan|tja|tjena|hall[oå]|god (morgon|kväll))\b/i, ['Evening. So, do you think you can hack?', 'Hey. Mind the cables.'], ['Kväll. Nå, tror du att du kan hacka?', 'Hej. Akta kablarna.'], 'point'],
  [/\b(sudo|rm -rf|ls|whoami|cat \/|cd)\b/i, ['Wrong prompt. I am the furniture.', 'Permission denied. I always wanted to say that.'], ['Fel prompt. Jag är inredningen.', 'Permission denied. Det har jag alltid velat säga.'], 'shrug'],
];
const LOST = [
  ['{x}? Tell me more. I have all night.', 'Interesting. What makes you say that?', 'I do not follow, but I respect the confidence.', 'Say it another way. I am good with cables, less good with words.', 'Is that a question, or are you stalling?'],
  ['{x}? Berätta mer. Jag har hela natten.', 'Intressant. Vad får dig att säga det?', 'Jag hänger inte med, men jag gillar självförtroendet.', 'Säg det på ett annat sätt. Jag är bättre på kablar än på ord.', 'Är det en fråga, eller drar du ut på tiden?'],
];

/** world: { done(): number, total(): number, next(): name of the next desk or null } */
export function makeMind(world) {
  let sv = /^sv/i.test(navigator.language), name = '', previous = '';
  const fresh = list => { const rest = list.filter(t => t !== previous); return previous = pick(rest.length ? rest : list); };
  return {
    get swedish() { return sv; },
    greet: () => sv ? 'Prata på. Jag lyssnar.' : 'Go on. I am listening.',
    answer(text) {
      const a = (text.match(SV) || []).length, b = (text.match(EN) || []).length; if (a !== b) sv = a > b;
      for (const [test, en, se, act] of RULES) {
        const m = text.match(test); if (!m) continue;
        if (en === 'name') { name = m[1]; return { text: sv ? `${name}. Noterat. På papper, inte i en logg.` : `${name}. Noted. On paper, not in a log.`, act: 'point' }; }
        if (en === 'status') { const all = world.total(), n = world.done(), k = all - n; return { text: k === 0 ? (sv ? 'Allihop. Skylten är grön. Lyan är din.' : 'Every one. The sign is green. The den is yours.') : sv ? `${n} av ${all}. ${n ? 'Neonskylten räknar åt dig.' : 'Alla börjar på noll.'}` : `${n} of ${all}. ${n ? 'The neon sign keeps count for you.' : 'Everybody starts at zero.'}`, act: k ? 'point' : 'cheer' }; }
        if (en === 'next') { const d = world.next(); return { text: !d ? (sv ? 'Allt är taget här. Välj ett nytt jobb på tavlan.' : 'Nothing left here. Pick a new job on the board.') : sv ? `${d}. Följ ljuset i golvet. Läs uppdraget innan du rör något.` : `${d}. Follow the lights on the floor. Read the brief before you touch anything.`, act: d ? 'point' : 'board' }; }
        const t = fresh(sv ? se : en); if (test === RULES[0][0]) return { text: t }; return { text: name && Math.random() < 0.25 ? `${name}. ${t}` : t, act };
      }
      const word = (text.match(/[\p{L}\d]{5,}/gu) || []).at(-1), list = LOST[sv ? 1 : 0].filter(t => word || !t.includes('{x}'));
      return { text: fresh(list).replace('{x}', word ? word[0].toUpperCase() + word.slice(1) : ''), act: 'shrug' };
    },
  };
}
